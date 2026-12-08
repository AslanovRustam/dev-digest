import { and, asc, count, desc, eq, getTableColumns, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { EvalCaseRow, EvalSetRunRow } from '../../db/rows.js';
import type { EvalCaseLastResult, EvalCaseOutcome } from '@devdigest/shared';
import type { CaseColumns } from './helpers.js';

/**
 * Eval pipeline data-access. Owns `eval_cases`, `eval_runs` (single-case runs) and
 * `eval_set_runs`; reads `agents`, `findings` and `reviews`.
 *
 * A case keeps `owner_kind='agent'` with `owner_id` = the agent id and NO foreign key,
 * so every case query joins `agents` by workspace: a deleted agent's cases vanish.
 * Workspace-scoped throughout; returns rows, never DTOs.
 */

type CaseListColumns = Omit<EvalCaseRow, 'inputDiff'>;
const { inputDiff: _inputDiff, ...CASE_LIST_COLUMNS } = getTableColumns(t.evalCases);

/** A set run without its heavy columns — what every list selects. */
export type EvalSetRunSummaryRow = Omit<EvalSetRunRow, 'systemPrompt' | 'results'>;
const { systemPrompt: _systemPrompt, results: _results, ...SET_RUN_SUMMARY_COLUMNS } = getTableColumns(
  t.evalSetRuns,
);

/** Outcome of a write that can hit a unique index. */
export type CaseWriteResult =
  | { ok: true; row: EvalCaseRow }
  | { ok: false; reason: 'name_taken' | 'finding_taken' | 'not_found' };

export type SetRunStartResult = { ok: true; row: EvalSetRunRow } | { ok: false; reason: 'already_running' };

/** postgres.js puts the violated index on `constraint_name`; drizzle may wrap it in `cause`. */
function uniqueViolation(err: unknown): string | null {
  for (let e = err as { code?: string; constraint_name?: string; cause?: unknown } | undefined; e; ) {
    if (e.code === '23505') return e.constraint_name ?? '';
    e = e.cause as typeof e;
  }
  return null;
}

/** True when the error (or its `cause`) is a foreign-key violation (`23503`). */
function foreignKeyViolation(err: unknown): boolean {
  for (let e = err as { code?: string; cause?: unknown } | undefined; e; ) {
    if (e.code === '23503') return true;
    e = e.cause as typeof e;
  }
  return false;
}

export class EvalsRepository {
  constructor(private db: Db) {}

  /** `eval_cases` rows that belong to an agent of this workspace. */
  private agentCases(workspaceId: string) {
    return and(
      eq(t.evalCases.workspaceId, workspaceId),
      eq(t.evalCases.ownerKind, 'agent'),
      inArray(
        t.evalCases.ownerId,
        this.db.select({ id: t.agents.id }).from(t.agents).where(eq(t.agents.workspaceId, workspaceId)),
      ),
    );
  }

  // ---- cases --------------------------------------------------------------

  /** An agent's cases, newest first. The diff is not selected. */
  async listCases(workspaceId: string, agentId: string): Promise<CaseListColumns[]> {
    return this.db
      .select(CASE_LIST_COLUMNS)
      .from(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.ownerId, agentId)))
      .orderBy(desc(t.evalCases.createdAt), asc(t.evalCases.name));
  }

  /** An agent's cases with their diffs — the input of a set run. Oldest first, a stable order. */
  async casesForRun(workspaceId: string, agentId: string): Promise<EvalCaseRow[]> {
    return this.db
      .select()
      .from(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.ownerId, agentId)))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.name));
  }

  async caseNames(workspaceId: string, agentId: string): Promise<string[]> {
    const rows = await this.db
      .select({ name: t.evalCases.name })
      .from(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.ownerId, agentId)));
    return rows.map((r) => r.name);
  }

  async getCase(workspaceId: string, caseId: string): Promise<EvalCaseRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.id, caseId)));
    return row;
  }

  async caseBySourceFinding(workspaceId: string, findingId: string): Promise<EvalCaseRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.sourceFindingId, findingId)));
    return row;
  }

  /** Cases per agent of the workspace (agents with none are absent). */
  async caseCountsByAgent(workspaceId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ agentId: t.evalCases.ownerId, n: count() })
      .from(t.evalCases)
      .where(this.agentCases(workspaceId))
      .groupBy(t.evalCases.ownerId);
    return new Map(rows.map((r) => [r.agentId, r.n]));
  }

  /**
   * Insert a case. The caller has checked the agent belongs to the workspace.
   * A taken name or an already-used source finding comes back as a typed result.
   */
  async insertCase(
    workspaceId: string,
    agentId: string,
    cols: CaseColumns,
    sourceFindingId?: string,
  ): Promise<CaseWriteResult> {
    try {
      const [row] = await this.db
        .insert(t.evalCases)
        .values({
          workspaceId,
          ownerKind: 'agent',
          ownerId: agentId,
          ...cols,
          ...(sourceFindingId ? { sourceFindingId } : {}),
        })
        .returning();
      return { ok: true, row: row! };
    } catch (err) {
      const constraint = uniqueViolation(err);
      if (constraint === null) throw err;
      return { ok: false, reason: constraint.includes('source_finding') ? 'finding_taken' : 'name_taken' };
    }
  }

  /** Replace a case's content; `revision` goes up by one and the now-stale `last_result` is cleared. */
  async updateCase(workspaceId: string, caseId: string, cols: CaseColumns): Promise<CaseWriteResult> {
    // Only a change of what the agent sees or what it is scored against makes a new revision
    // and drops the last result; a rename keeps both. SET reads the row's old values.
    const changed = sql`(${t.evalCases.inputDiff} IS DISTINCT FROM ${cols.inputDiff}
      OR ${t.evalCases.inputMeta} IS DISTINCT FROM ${JSON.stringify(cols.inputMeta)}::jsonb
      OR ${t.evalCases.expectedOutput} IS DISTINCT FROM ${JSON.stringify(cols.expectedOutput)}::jsonb)`;
    try {
      const [row] = await this.db
        .update(t.evalCases)
        .set({
          ...cols,
          revision: sql`CASE WHEN ${changed} THEN ${t.evalCases.revision} + 1 ELSE ${t.evalCases.revision} END`,
          lastResult: sql`CASE WHEN ${changed} THEN NULL ELSE ${t.evalCases.lastResult} END`,
          updatedAt: new Date(),
        })
        .where(and(this.agentCases(workspaceId), eq(t.evalCases.id, caseId)))
        .returning();
      return row ? { ok: true, row } : { ok: false, reason: 'not_found' };
    } catch (err) {
      if (uniqueViolation(err) === null) throw err;
      return { ok: false, reason: 'name_taken' };
    }
  }

  /** Delete a case. Set runs keep their own copy of the outcome, so none is touched. */
  async deleteCase(workspaceId: string, caseId: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.id, caseId)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  /** Cases of a review's findings: which finding already became which case. */
  async linksForReview(
    workspaceId: string,
    reviewId: string,
  ): Promise<{ findingId: string; caseId: string; agentId: string }[]> {
    const rows = await this.db
      .select({ findingId: t.findings.id, caseId: t.evalCases.id, agentId: t.evalCases.ownerId })
      .from(t.evalCases)
      .innerJoin(t.findings, eq(t.findings.id, t.evalCases.sourceFindingId))
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .where(and(this.agentCases(workspaceId), eq(t.reviews.id, reviewId), eq(t.reviews.workspaceId, workspaceId)));
    return rows;
  }

  /**
   * Remember a case's latest result (single or set run). Written only while the case is
   * still at `revision` — the one the run used — so a result of an edited case is dropped.
   * Does not touch `revision`.
   */
  async setLastResult(
    workspaceId: string,
    caseId: string,
    revision: number,
    lastResult: EvalCaseLastResult,
  ): Promise<void> {
    await this.db
      .update(t.evalCases)
      .set({ lastResult })
      .where(and(this.agentCases(workspaceId), eq(t.evalCases.id, caseId), eq(t.evalCases.revision, revision)));
  }

  /**
   * One single-case run. The caller has loaded the case through `getCase`, which scopes it.
   * False when the case was deleted meanwhile (foreign-key violation): nothing is recorded.
   */
  async insertSingleRun(values: typeof t.evalRuns.$inferInsert): Promise<boolean> {
    try {
      await this.db.insert(t.evalRuns).values(values);
      return true;
    } catch (err) {
      if (!foreignKeyViolation(err)) throw err;
      return false;
    }
  }

  // ---- set runs -----------------------------------------------------------

  /** Start a set run; a second `running` run of the same agent is refused by the partial unique index. */
  async insertSetRun(values: typeof t.evalSetRuns.$inferInsert): Promise<SetRunStartResult> {
    try {
      const [row] = await this.db.insert(t.evalSetRuns).values(values).returning();
      return { ok: true, row: row! };
    } catch (err) {
      if (uniqueViolation(err) === null) throw err;
      return { ok: false, reason: 'already_running' };
    }
  }

  /** Progress after each case: the outcomes so far and how many are done. */
  async updateSetRunProgress(runId: string, casesDone: number, results: EvalCaseOutcome[]): Promise<void> {
    await this.db
      .update(t.evalSetRuns)
      .set({ casesDone, results })
      .where(and(eq(t.evalSetRuns.id, runId), eq(t.evalSetRuns.status, 'running')));
  }

  /** Close a `running` set run. False when it was no longer running (already reaped). */
  async completeSetRun(
    runId: string,
    values: Pick<
      typeof t.evalSetRuns.$inferInsert,
      'status' | 'casesDone' | 'results' | 'recall' | 'precision' | 'citationAccuracy' | 'costUsd' | 'passed'
    >,
  ): Promise<boolean> {
    const rows = await this.db
      .update(t.evalSetRuns)
      .set({ ...values, finishedAt: new Date() })
      .where(and(eq(t.evalSetRuns.id, runId), eq(t.evalSetRuns.status, 'running')))
      .returning({ id: t.evalSetRuns.id });
    return rows.length > 0;
  }

  /** One set run with its prompt snapshot and outcomes (the only read that selects them). */
  async getSetRun(workspaceId: string, runId: string): Promise<{ run: EvalSetRunRow; agentName: string } | undefined> {
    const [row] = await this.db
      .select({ run: t.evalSetRuns, agentName: t.agents.name })
      .from(t.evalSetRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalSetRuns.agentId))
      .where(and(eq(t.evalSetRuns.id, runId), eq(t.evalSetRuns.workspaceId, workspaceId)));
    return row;
  }

  /** An agent's last set runs, newest first. */
  async setRunHistory(workspaceId: string, agentId: string, limit: number): Promise<EvalSetRunSummaryRow[]> {
    return this.db
      .select(SET_RUN_SUMMARY_COLUMNS)
      .from(t.evalSetRuns)
      .where(and(eq(t.evalSetRuns.workspaceId, workspaceId), eq(t.evalSetRuns.agentId, agentId)))
      .orderBy(desc(t.evalSetRuns.startedAt))
      .limit(limit);
  }

  /** The last `perAgent` set runs of every agent in one query, newest first. */
  async setRunsPerAgent(workspaceId: string, perAgent: number): Promise<EvalSetRunSummaryRow[]> {
    const ranked = this.db
      .select({
        ...SET_RUN_SUMMARY_COLUMNS,
        rank: sql<number>`row_number() over (partition by ${t.evalSetRuns.agentId} order by ${t.evalSetRuns.startedAt} desc)`.as(
          'rank',
        ),
      })
      .from(t.evalSetRuns)
      .where(eq(t.evalSetRuns.workspaceId, workspaceId))
      .as('ranked');
    const rows = await this.db
      .select()
      .from(ranked)
      .where(lte(ranked.rank, perAgent))
      .orderBy(desc(ranked.startedAt));
    return rows.map(({ rank: _rank, ...run }) => run);
  }

  /** True while a set run of the agent is `running` (a single-case run waits for it). */
  async hasRunningSetRun(workspaceId: string, agentId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: t.evalSetRuns.id })
      .from(t.evalSetRuns)
      .where(
        and(
          eq(t.evalSetRuns.workspaceId, workspaceId),
          eq(t.evalSetRuns.agentId, agentId),
          eq(t.evalSetRuns.status, 'running'),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  /** Boot reaper: a `running` set run left by a dead process becomes `failed`. */
  async reapStaleSetRuns(): Promise<number> {
    const rows = await this.db
      .update(t.evalSetRuns)
      .set({ status: 'failed', finishedAt: new Date() })
      .where(eq(t.evalSetRuns.status, 'running'))
      .returning({ id: t.evalSetRuns.id });
    return rows.length;
  }
}
