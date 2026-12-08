import type {
  EvalAgentHistory,
  EvalCaseBody,
  EvalCaseLink,
  EvalCaseListItem,
  EvalCaseRunResult,
  EvalCaseView,
  EvalExpectation,
  EvalPipelineDashboard,
  EvalRunAllResult,
  EvalRunAllSkipReason,
  EvalSetRun,
  EvalSetRunDetail,
  EvalSetRunStart,
  EvalSkillVersion,
  UnifiedDiff,
} from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import type { AgentRow, EvalCaseRow } from '../../db/rows.js';
import type { Container } from '../../platform/container.js';
import { AppError, ConfigError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { formatSkillBlock } from '../_shared/skill-block.js';
import { HISTORY_LIMIT, MAX_DIFF_BYTES } from './constants.js';
import {
  caseNameFromTitle,
  caseRowToListItem,
  caseRowToView,
  caseToColumns,
  diffByteSize,
  fileSection,
  findingExpectation,
  linesInDiff,
  parseExpectations,
  rawFromPrFiles,
  setRunRowToDetail,
  setRunRowToView,
} from './helpers.js';
import { EvalsRepository } from './repository.js';
import { EvalRunExecutor, type CaseRun, type EvalAgentSetup, type EvalLog, type ReadyCase } from './run-executor.js';
import { aggregate } from './scoring.js';

const DIFF_MOVED = 'The PR diff changed since this review — the finding no longer maps onto it';

/** The shared "one set run per agent" refusal (API: 409). */
const alreadyRunning = () => new AppError('eval_run_in_progress', 'An eval run is already in progress', 409);

/** An agent's frozen run configuration: what the engine gets, and what the history records. */
interface AgentSnapshot {
  setup: EvalAgentSetup;
  skillVersions: EvalSkillVersion[];
}

/** Why a start did not happen (the run-all summary and the single start map it differently). */
type StartResult =
  | { ok: true; start: EvalSetRunStart }
  | { ok: false; reason: EvalRunAllSkipReason; error: AppError };

export interface EvalRunOptions {
  /** Request-bound logger; the service never sees Fastify. */
  log?: EvalLog;
}

/**
 * Eval cases of an agent: CRUD, plus "turn a decided finding into a case".
 * A case is owned by an agent of the workspace; anything else is a 404.
 */
export class EvalsService {
  private repo: EvalsRepository;

  constructor(private container: Container) {
    this.repo = new EvalsRepository(container.db);
  }

  private async requireAgent(workspaceId: string, agentId: string) {
    const agent = await this.container.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  private assertDiffSize(diff: string): void {
    if (diffByteSize(diff) > MAX_DIFF_BYTES) {
      throw new ValidationError(`The diff is over the ${MAX_DIFF_BYTES / 1024} KB limit for an eval case`);
    }
  }

  async listCases(workspaceId: string, agentId: string): Promise<EvalCaseListItem[]> {
    await this.requireAgent(workspaceId, agentId);
    return (await this.repo.listCases(workspaceId, agentId)).map(caseRowToListItem);
  }

  async getCase(workspaceId: string, caseId: string): Promise<EvalCaseView> {
    const row = await this.repo.getCase(workspaceId, caseId);
    if (!row) throw new NotFoundError('Eval case not found');
    return caseRowToView(row);
  }

  async createCase(workspaceId: string, agentId: string, body: EvalCaseBody): Promise<EvalCaseView> {
    await this.requireAgent(workspaceId, agentId);
    this.assertDiffSize(body.input_diff);
    const res = await this.repo.insertCase(workspaceId, agentId, caseToColumns(body));
    if (!res.ok) throw new ValidationError('A case with this name already exists for this agent');
    return caseRowToView(res.row);
  }

  async updateCase(workspaceId: string, caseId: string, body: EvalCaseBody): Promise<EvalCaseView> {
    this.assertDiffSize(body.input_diff);
    const res = await this.repo.updateCase(workspaceId, caseId, caseToColumns(body));
    if (!res.ok) {
      if (res.reason === 'not_found') throw new NotFoundError('Eval case not found');
      throw new ValidationError('A case with this name already exists for this agent');
    }
    return caseRowToView(res.row);
  }

  /** Past set runs keep their own copy of each outcome, so deleting a case never touches them. */
  async deleteCase(workspaceId: string, caseId: string): Promise<void> {
    if (!(await this.repo.deleteCase(workspaceId, caseId))) throw new NotFoundError('Eval case not found');
  }

  /** Which findings of a review already became a case. */
  async linksForReview(workspaceId: string, reviewId: string): Promise<EvalCaseLink[]> {
    const review = await this.container.reviewRepo.getReview(reviewId);
    if (!review || review.workspaceId !== workspaceId) throw new NotFoundError('Review not found');
    const links = await this.repo.linksForReview(workspaceId, reviewId);
    return links.map((l) => ({ finding_id: l.findingId, case_id: l.caseId, agent_id: l.agentId }));
  }

  /**
   * One case from a finding the user decided on: accepted → "must find it",
   * dismissed → "must not flag it". The case carries only the finding's file of
   * the PR diff, the PR title and body, and one expectation.
   */
  async createFromFinding(workspaceId: string, findingId: string): Promise<EvalCaseView> {
    const reviews = this.container.reviewRepo;
    const ctx = await reviews.findingContext(findingId);
    if (!ctx || ctx.pull.workspaceId !== workspaceId) throw new NotFoundError('Finding not found');
    const { finding, review, pull } = ctx;

    const kind: EvalExpectation['kind'] | null = finding.acceptedAt
      ? 'must_find'
      : finding.dismissedAt
        ? 'must_not_flag'
        : null;
    if (!kind) throw new ValidationError('Accept or dismiss the finding first');
    const expectation = findingExpectation(kind, finding);
    if (!expectation) {
      throw new ValidationError('This finding cannot become an eval case: its severity, category or lines are not valid');
    }
    if (!review.agentId) throw new ValidationError('The review has no agent to attach the case to');
    const agent = await this.container.agentsRepo.getById(workspaceId, review.agentId);
    if (!agent) throw new ValidationError('The agent that produced this finding no longer exists');

    const existing = await this.repo.caseBySourceFinding(workspaceId, findingId);
    if (existing) throw this.alreadyACase(existing.id);

    const diff = await this.loadDiff(pull);
    const section = fileSection(diff.raw, finding.file);
    if (!section || !linesInDiff(diff.raw, finding.file, finding.startLine, finding.endLine)) {
      throw new ValidationError(DIFF_MOVED);
    }
    this.assertDiffSize(section);

    const names = await this.repo.caseNames(workspaceId, agent.id);
    const cols = caseToColumns({
      name: caseNameFromTitle(finding.title, names),
      input_diff: section,
      pr_title: pull.title,
      pr_body: pull.body,
      expectations: [expectation],
    });
    const res = await this.repo.insertCase(workspaceId, agent.id, cols, findingId);
    if (!res.ok) {
      // Lost a race: another request made the case first.
      if (res.reason === 'finding_taken') {
        const winner = await this.repo.caseBySourceFinding(workspaceId, findingId);
        throw this.alreadyACase(winner?.id ?? '');
      }
      throw new ValidationError('A case with this name already exists for this agent');
    }
    return caseRowToView(res.row);
  }

  private alreadyACase(caseId: string): AppError {
    return new AppError('eval_case_exists', 'This finding is already an eval case', 409, { case_id: caseId });
  }

  // ---- runs ---------------------------------------------------------------

  private ready(row: EvalCaseRow): ReadyCase {
    const view = caseRowToView(row);
    return {
      id: row.id,
      name: row.name,
      revision: row.revision,
      expectations: parseExpectations(row),
      prTitle: view.pr_title,
      prBody: view.pr_body,
      diff: parseUnifiedDiff(view.input_diff),
    };
  }

  /**
   * Resolve the agent's provider and enabled skills. A provider without credentials is a
   * 422 `provider_not_configured` that names it (the container throws a bare `ConfigError`).
   */
  private async snapshot(agent: AgentRow): Promise<AgentSnapshot> {
    let llm: Awaited<ReturnType<Container['llm']>>;
    try {
      llm = await this.container.llm(agent.provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError(
          'provider_not_configured',
          `The ${agent.provider} provider has no credentials — add its API key in Settings`,
          422,
          { provider: agent.provider },
        );
      }
      throw err;
    }
    const skills = await this.container.agentsRepo.enabledSkillsForAgent(agent.id);
    return {
      setup: {
        llm,
        systemPrompt: agent.systemPrompt,
        model: agent.model,
        skills: skills.map(formatSkillBlock),
      },
      skillVersions: skills.map((s) => ({ skill_id: s.id, name: s.name, version: s.version })),
    };
  }

  /**
   * Run ONE case against its agent, synchronously. Writes `eval_runs` and the case's
   * `last_result` only — never a set run (AC-17). 409 while the agent's set run runs.
   */
  async runCase(workspaceId: string, caseId: string, opts: EvalRunOptions = {}): Promise<EvalCaseRunResult> {
    const row = await this.repo.getCase(workspaceId, caseId);
    if (!row) throw new NotFoundError('Eval case not found');
    const agent = await this.requireAgent(workspaceId, row.ownerId);
    if (await this.repo.hasRunningSetRun(workspaceId, agent.id)) throw alreadyRunning();
    const { setup } = await this.snapshot(agent);

    const c = this.ready(row);
    const run = await new EvalRunExecutor(this.repo, opts.log).runCase(setup, c);
    await this.recordSingleRun(workspaceId, c, run);
    return {
      status: run.status,
      expected_count: run.expected_count,
      actual_count: run.actual_count,
      findings: run.findings,
      duration_ms: run.duration_ms,
      cost_usd: run.cost_usd,
      error: run.error,
    };
  }

  private async recordSingleRun(workspaceId: string, c: ReadyCase, run: CaseRun): Promise<void> {
    const m =
      run.score && run.status !== 'error'
        ? aggregate([{ ...run.score, status: run.status }])
        : { recall: null, precision: null, citation_accuracy: null };
    const recorded = await this.repo.insertSingleRun({
      caseId: c.id,
      actualOutput: { findings: run.findings, error: run.error },
      pass: run.status === 'error' ? null : run.status === 'pass',
      recall: m.recall,
      precision: m.precision,
      citationAccuracy: m.citation_accuracy,
      durationMs: run.duration_ms,
      costUsd: run.cost_usd,
    });
    // The case was deleted while it ran: nothing to record.
    if (!recorded) throw new NotFoundError('Eval case not found');
    await this.repo.setLastResult(workspaceId, c.id, c.revision, {
      status: run.status,
      expected_count: run.expected_count,
      actual_count: run.actual_count,
      ran_at: new Date().toISOString(),
      source: 'single',
    });
  }

  /**
   * Start a set run of one agent and return at once; the executor continues in the
   * background. The run snapshots the agent's version, prompt, model and skill versions.
   */
  private async begin(workspaceId: string, agent: AgentRow, opts: EvalRunOptions): Promise<StartResult> {
    const cases = await this.repo.casesForRun(workspaceId, agent.id);
    if (cases.length === 0) {
      return { ok: false, reason: 'no_cases', error: new ValidationError('No eval cases to run') };
    }
    let snap: AgentSnapshot;
    try {
      snap = await this.snapshot(agent);
    } catch (err) {
      if (err instanceof AppError && err.code === 'provider_not_configured') {
        return { ok: false, reason: 'no_credentials', error: err };
      }
      throw err;
    }
    const ready = cases.map((c) => this.ready(c));
    const res = await this.repo.insertSetRun({
      workspaceId,
      agentId: agent.id,
      agentVersion: agent.version,
      provider: agent.provider,
      model: agent.model,
      systemPrompt: agent.systemPrompt,
      skillVersions: snap.skillVersions,
      casesTotal: cases.length,
    });
    if (!res.ok) return { ok: false, reason: 'already_running', error: alreadyRunning() };

    // Fire-and-forget: `runSet` never throws.
    void new EvalRunExecutor(this.repo, opts.log).runSet(workspaceId, res.row.id, snap.setup, ready);
    return { ok: true, start: { id: res.row.id, status: 'running', cases_total: cases.length } };
  }

  async startSetRun(workspaceId: string, agentId: string, opts: EvalRunOptions = {}): Promise<EvalSetRunStart> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const res = await this.begin(workspaceId, agent, opts);
    if (!res.ok) throw res.error;
    return res.start;
  }

  /** "Run all agents": every enabled agent that can start does; the rest come back with a reason. */
  async runAll(workspaceId: string, opts: EvalRunOptions = {}): Promise<EvalRunAllResult> {
    const out: EvalRunAllResult = { started: [], skipped: [] };
    for (const agent of await this.container.agentsRepo.listEnabled(workspaceId)) {
      // One agent failing for an unforeseen reason must not abort the others.
      const res = await this.begin(workspaceId, agent, opts).catch((err: unknown): StartResult => {
        opts.log?.('error', 'eval run all: an agent could not start', {
          agentId: agent.id,
          error: err instanceof Error ? err.message : String(err),
        });
        const error =
          err instanceof AppError ? err : new AppError('eval_start_failed', 'The eval run could not start', 500);
        return { ok: false, reason: 'error', error };
      });
      if (res.ok) out.started.push(agent.id);
      else out.skipped.push({ agent_id: agent.id, agent_name: agent.name, reason: res.reason });
    }
    return out;
  }

  async agentHistory(workspaceId: string, agentId: string): Promise<EvalAgentHistory> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const [runs, counts] = await Promise.all([
      this.repo.setRunHistory(workspaceId, agent.id, HISTORY_LIMIT),
      this.repo.caseCountsByAgent(workspaceId),
    ]);
    return {
      agent_id: agent.id,
      agent_name: agent.name,
      cases_total: counts.get(agent.id) ?? 0,
      runs: runs.map((r) => setRunRowToView(r, agent.name)),
    };
  }

  async getSetRun(workspaceId: string, runId: string): Promise<EvalSetRunDetail> {
    const found = await this.repo.getSetRun(workspaceId, runId);
    if (!found) throw new NotFoundError('Eval run not found');
    return setRunRowToDetail(found.run, found.agentName);
  }

  /** Agents with at least one case, each with its last runs. Three queries, whatever the agent count. */
  async dashboard(workspaceId: string): Promise<EvalPipelineDashboard> {
    const [agents, counts, runs] = await Promise.all([
      this.container.agentsRepo.list(workspaceId),
      this.repo.caseCountsByAgent(workspaceId),
      this.repo.setRunsPerAgent(workspaceId, HISTORY_LIMIT),
    ]);
    const names = new Map(agents.map((a) => [a.id, a.name]));
    const views: EvalSetRun[] = runs.map((r) => setRunRowToView(r, names.get(r.agentId) ?? ''));
    return {
      agents: agents
        .filter((a) => (counts.get(a.id) ?? 0) > 0)
        .map((a) => ({
          agent_id: a.id,
          agent_name: a.name,
          model: a.model,
          enabled: a.enabled,
          cases_total: counts.get(a.id) ?? 0,
          runs: views.filter((v) => v.agent_id === a.id),
        })),
      // `runs` is newest first, and the newest 20 overall are among the newest 20 of each agent.
      recent_runs: views.slice(0, HISTORY_LIMIT),
    };
  }

  /** Boot reaper: a set run left `running` by a dead process becomes `failed` (AC-50). */
  async reapStaleSetRuns(): Promise<number> {
    return this.repo.reapStaleSetRuns();
  }

  /** The PR's diff: a real `git diff base...head`, else rebuilt from the stored pr_files patches. */
  private async loadDiff(pull: {
    id: string;
    repoId: string;
    base: string;
    headSha: string;
  }): Promise<UnifiedDiff> {
    const reviews = this.container.reviewRepo;
    try {
      const repo = await reviews.getRepo(pull.repoId);
      if (repo) {
        const diff = await this.container.git.diff({ owner: repo.owner, name: repo.name }, pull.base, pull.headSha);
        if (diff.files.length > 0) return diff;
      }
    } catch {
      /* no clone yet — fall back to the stored patches */
    }
    return parseUnifiedDiff(rawFromPrFiles(await reviews.getPrFiles(pull.id)));
  }
}
