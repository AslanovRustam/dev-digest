import type { EvalCaseOutcome, EvalExpectation, Finding, LLMProvider, UnifiedDiff } from '@devdigest/shared';
import { reviewPullRequest } from '@devdigest/reviewer-core';
import { TimeoutError, withTimeout } from '../../platform/resilience.js';
import { CASE_TIMEOUT_MS, EVAL_MAX_RETRIES } from './constants.js';
import { evalTaskLine } from './helpers.js';
import type { EvalsRepository } from './repository.js';
import { aggregate, scoreCase, type CaseScore } from './scoring.js';

/** Structured log sink bound by the route (the service never sees Fastify). */
export type EvalLog = (kind: 'info' | 'error', msg: string, data?: Record<string, unknown>) => void;

/** What the engine gets from the agent: the prompt, model and linked skills — nothing else. */
export interface EvalAgentSetup {
  llm: LLMProvider;
  systemPrompt: string;
  model: string;
  /** Resolved skill blocks, in prompt order. */
  skills: string[];
}

/** A case with its frozen input, parsed and ready for the engine. */
export interface ReadyCase {
  id: string;
  name: string;
  revision: number;
  /** `null` when the stored expectations are unreadable — the case then errors instead of running. */
  expectations: EvalExpectation[] | null;
  prTitle: string | null;
  prBody: string | null;
  diff: UnifiedDiff;
}

/** One case run: the verdict, the surviving findings and the numbers scoring used. */
export interface CaseRun {
  status: 'pass' | 'fail' | 'error';
  expected_count: number;
  actual_count: number;
  findings: Finding[];
  duration_ms: number;
  cost_usd: number | null;
  error: string | null;
  score: CaseScore | null;
}

const UNREADABLE_EXPECTATIONS = 'The case expectations could not be read — edit and save the case again';

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Per-case row of a set run; an errored case carries zero counts (aggregation skips it). */
function toOutcome(c: ReadyCase, run: CaseRun): EvalCaseOutcome {
  const s = run.score;
  return {
    case_id: c.id,
    case_name: c.name,
    case_revision: c.revision,
    status: run.status,
    expected_count: run.expected_count,
    actual_count: run.actual_count,
    must_find_total: s?.must_find_total ?? (c.expectations ?? []).filter((e) => e.kind === 'must_find').length,
    must_find_hit: s?.must_find_hit ?? 0,
    kept: s?.kept ?? 0,
    noise: s?.noise ?? 0,
    dropped: s?.dropped ?? 0,
    error: run.error,
  };
}

/**
 * Total cost of a set run; `null` when any case errored or was unpriced — an unknown
 * cost is not $0, and an errored case may have spent tokens before it failed.
 */
function totalCost(outcomes: ReadonlyArray<EvalCaseOutcome>, costs: ReadonlyArray<number | null>): number | null {
  if (costs.length === 0 || outcomes.some((o) => o.status === 'error') || costs.some((c) => c === null)) return null;
  return costs.reduce<number>((n, c) => n + (c ?? 0), 0);
}

/**
 * Runs eval cases through the review engine. One case at a time, with the agent's
 * prompt, model and skills only — no repo map, callers, project documents, memory
 * or intent. Never throws: a failed case is an `error` outcome, a crashed set run is `failed`.
 */
export class EvalRunExecutor {
  constructor(
    private repo: EvalsRepository,
    private log: EvalLog = () => {},
  ) {}

  private errorRun(expected: number, started: number, message: string): CaseRun {
    return {
      status: 'error',
      expected_count: expected,
      actual_count: 0,
      findings: [],
      duration_ms: Date.now() - started,
      cost_usd: null,
      error: message,
      score: null,
    };
  }

  /**
   * One case, cut off after `CASE_TIMEOUT_MS`: the race rejects at the deadline and the
   * engine's own `checkCancelled` throws at its next step, so no further call is made.
   */
  async runCase(setup: EvalAgentSetup, c: ReadyCase): Promise<CaseRun> {
    const started = Date.now();
    if (!c.expectations) {
      // Never score against "nothing expected": an unreadable case is an error, not a pass.
      this.log('error', 'eval case has unreadable expectations', { caseId: c.id });
      return this.errorRun(0, started, UNREADABLE_EXPECTATIONS);
    }
    const expectations = c.expectations;
    const expected = expectations.length;
    const deadline = started + CASE_TIMEOUT_MS;
    try {
      const outcome = await withTimeout(
        reviewPullRequest({
          systemPrompt: setup.systemPrompt,
          model: setup.model,
          diff: c.diff,
          llm: setup.llm,
          strategy: 'single-pass',
          maxRetries: EVAL_MAX_RETRIES,
          ...(setup.skills.length > 0 ? { skills: setup.skills } : {}),
          ...(c.prBody ? { prDescription: c.prBody } : {}),
          task: evalTaskLine(c.prTitle),
          checkCancelled: () => {
            if (Date.now() >= deadline) throw new TimeoutError(CASE_TIMEOUT_MS);
          },
        }),
        CASE_TIMEOUT_MS,
      );
      const kept = outcome.review.findings;
      const score = scoreCase(expectations, kept, outcome.dropped.length);
      return {
        status: score.pass ? 'pass' : 'fail',
        expected_count: expected,
        actual_count: kept.length,
        findings: kept,
        duration_ms: Date.now() - started,
        cost_usd: outcome.costUsd,
        error: null,
        score,
      };
    } catch (err) {
      this.log('error', 'eval case failed', { caseId: c.id, error: errorMessage(err) });
      return this.errorRun(expected, started, errorMessage(err));
    }
  }

  /**
   * Background body of a set run (NOT awaited by the route). Progress is persisted after
   * every case; a case's `last_result` is refreshed too. Closes the run `completed`,
   * `completed_with_errors` or — when the loop itself crashes — `failed`.
   */
  async runSet(
    workspaceId: string,
    runId: string,
    setup: EvalAgentSetup,
    cases: ReadyCase[],
  ): Promise<void> {
    const outcomes: EvalCaseOutcome[] = [];
    const costs: (number | null)[] = [];
    try {
      for (const c of cases) {
        const run = await this.runCase(setup, c);
        outcomes.push(toOutcome(c, run));
        if (run.status !== 'error') costs.push(run.cost_usd);
        await this.repo.updateSetRunProgress(runId, outcomes.length, outcomes);
        await this.repo.setLastResult(workspaceId, c.id, c.revision, {
          status: run.status,
          expected_count: run.expected_count,
          actual_count: run.actual_count,
          ran_at: new Date().toISOString(),
          source: 'set',
        });
      }
      const metrics = aggregate(outcomes);
      await this.repo.completeSetRun(runId, {
        status: outcomes.some((o) => o.status === 'error') ? 'completed_with_errors' : 'completed',
        casesDone: outcomes.length,
        results: outcomes,
        recall: metrics.recall,
        precision: metrics.precision,
        citationAccuracy: metrics.citation_accuracy,
        costUsd: totalCost(outcomes, costs),
        passed: metrics.passed,
      });
    } catch (err) {
      this.log('error', 'eval set run crashed', { runId, error: errorMessage(err) });
      try {
        await this.repo.completeSetRun(runId, { status: 'failed', casesDone: outcomes.length, results: outcomes });
      } catch (closeErr) {
        this.log('error', 'eval set run could not be closed', { runId, error: errorMessage(closeErr) });
      }
    }
  }
}
