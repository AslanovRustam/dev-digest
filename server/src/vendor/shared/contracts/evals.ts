import { z } from 'zod';
import { Severity, FindingCategory, Finding } from './findings.js';

/**
 * Eval pipeline (L06) contracts — per-agent eval cases, single-case runs and
 * whole-set runs. Distinct from the older `EvalCase` / `EvalRun` in
 * `knowledge.ts` and the CI shapes in `eval-ci.ts`; a case here is always owned
 * by an agent (`owner_kind='agent'`).
 */

// ---- Cases ----

export const EvalExpectationKind = z.enum(['must_find', 'must_not_flag']);
export type EvalExpectationKind = z.infer<typeof EvalExpectationKind>;

/** One thing a case expects: a finding that must appear, or one that must stay away. */
export const EvalExpectation = z
  .object({
    kind: EvalExpectationKind,
    file: z.string().min(1),
    start_line: z.number().int().min(1).optional(),
    end_line: z.number().int().min(1).optional(),
    severity: Severity.optional(),
    category: FindingCategory.optional(),
    title: z.string().optional(),
  })
  .refine(
    (e) => e.start_line === undefined || e.end_line === undefined || e.end_line >= e.start_line,
    { message: 'end_line must be >= start_line', path: ['end_line'] },
  );
export type EvalExpectation = z.infer<typeof EvalExpectation>;

/** Request body to create or replace a case. */
export const EvalCaseBody = z.object({
  name: z.string().min(1).max(200),
  input_diff: z.string().min(1),
  pr_title: z.string().optional(),
  pr_body: z.string().optional(),
  expectations: z.array(EvalExpectation).min(1),
});
export type EvalCaseBody = z.infer<typeof EvalCaseBody>;

export const EvalCaseResultStatus = z.enum(['pass', 'fail', 'error']);
export type EvalCaseResultStatus = z.infer<typeof EvalCaseResultStatus>;

export const EvalCaseLastResult = z.object({
  status: EvalCaseResultStatus,
  expected_count: z.number().int(),
  actual_count: z.number().int(),
  ran_at: z.string(),
  source: z.enum(['single', 'set']),
});
export type EvalCaseLastResult = z.infer<typeof EvalCaseLastResult>;

/** A case's kind is derived from its expectations; `mixed` when it holds both. */
export const EvalCaseKind = z.enum(['must_find', 'must_not_flag', 'mixed']);
export type EvalCaseKind = z.infer<typeof EvalCaseKind>;

export const EvalCaseView = z.object({
  id: z.string(),
  agent_id: z.string(),
  name: z.string(),
  kind: EvalCaseKind,
  input_diff: z.string(),
  pr_title: z.string().nullable(),
  pr_body: z.string().nullable(),
  expectations: z.array(EvalExpectation),
  files: z.array(z.string()),
  source_finding_id: z.string().nullish(),
  revision: z.number().int(),
  last_result: EvalCaseLastResult.nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type EvalCaseView = z.infer<typeof EvalCaseView>;

/** List row — the diff and PR body stay out of the list payload. */
export const EvalCaseListItem = EvalCaseView.omit({ input_diff: true, pr_body: true });
export type EvalCaseListItem = z.infer<typeof EvalCaseListItem>;

/** A finding that already became a case (409 payload / link lookup). */
export const EvalCaseLink = z.object({
  finding_id: z.string(),
  case_id: z.string(),
  agent_id: z.string(),
});
export type EvalCaseLink = z.infer<typeof EvalCaseLink>;

/** Result of running one case against its agent. */
export const EvalCaseRunResult = z.object({
  status: EvalCaseResultStatus,
  expected_count: z.number().int(),
  actual_count: z.number().int(),
  findings: z.array(Finding),
  duration_ms: z.number().int(),
  cost_usd: z.number().nullish(),
  error: z.string().nullish(),
});
export type EvalCaseRunResult = z.infer<typeof EvalCaseRunResult>;

// ---- Set runs ----

export const EvalSetRunStatus = z.enum(['running', 'completed', 'completed_with_errors', 'failed']);
export type EvalSetRunStatus = z.infer<typeof EvalSetRunStatus>;

/** Per-case outcome inside a set run, with the counts the pooled metrics are built from. */
export const EvalCaseOutcome = z.object({
  case_id: z.string(),
  case_name: z.string(),
  case_revision: z.number().int(),
  status: EvalCaseResultStatus,
  expected_count: z.number().int(),
  actual_count: z.number().int(),
  must_find_total: z.number().int(),
  must_find_hit: z.number().int(),
  kept: z.number().int(),
  noise: z.number().int(),
  dropped: z.number().int(),
  error: z.string().nullish(),
});
export type EvalCaseOutcome = z.infer<typeof EvalCaseOutcome>;

export const EvalSkillVersion = z.object({
  skill_id: z.string(),
  name: z.string(),
  version: z.number().int(),
});
export type EvalSkillVersion = z.infer<typeof EvalSkillVersion>;

export const EvalSetRun = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  agent_version: z.number().int(),
  provider: z.string(),
  model: z.string(),
  skill_versions: z.array(EvalSkillVersion),
  status: EvalSetRunStatus,
  started_at: z.string(),
  finished_at: z.string().nullish(),
  duration_ms: z.number().int().nullish(),
  cases_done: z.number().int(),
  cases_total: z.number().int(),
  recall: z.number().nullish(),
  precision: z.number().nullish(),
  citation_accuracy: z.number().nullish(),
  passed: z.number().int().nullish(),
  cost_usd: z.number().nullish(),
});
export type EvalSetRun = z.infer<typeof EvalSetRun>;

export const EvalSetRunDetail = EvalSetRun.extend({
  system_prompt: z.string(),
  results: z.array(EvalCaseOutcome),
});
export type EvalSetRunDetail = z.infer<typeof EvalSetRunDetail>;

export const EvalSetRunStart = z.object({
  id: z.string(),
  status: EvalSetRunStatus,
  cases_total: z.number().int(),
});
export type EvalSetRunStart = z.infer<typeof EvalSetRunStart>;

export const EvalAgentHistory = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  cases_total: z.number().int(),
  runs: z.array(EvalSetRun),
});
export type EvalAgentHistory = z.infer<typeof EvalAgentHistory>;

export const EvalPipelineDashboard = z.object({
  agents: z.array(
    z.object({
      agent_id: z.string(),
      agent_name: z.string(),
      model: z.string(),
      enabled: z.boolean(),
      cases_total: z.number().int(),
      runs: z.array(EvalSetRun),
    }),
  ),
  recent_runs: z.array(EvalSetRun),
});
export type EvalPipelineDashboard = z.infer<typeof EvalPipelineDashboard>;

export const EvalRunAllSkipReason = z.enum(['already_running', 'no_cases', 'no_credentials', 'error']);
export type EvalRunAllSkipReason = z.infer<typeof EvalRunAllSkipReason>;

export const EvalRunAllResult = z.object({
  started: z.array(z.string()),
  skipped: z.array(
    z.object({
      agent_id: z.string(),
      agent_name: z.string(),
      reason: EvalRunAllSkipReason,
    }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;
