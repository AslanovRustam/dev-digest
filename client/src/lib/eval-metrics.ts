/**
 * Pure helpers over eval set runs (L06): metric formatting, latest-vs-previous
 * deltas, the regression rule and the compare view's case-set diff. Metrics are
 * ratios in 0..1 or null (zero denominator — never a fake 0).
 */
import type { EvalCaseOutcome, EvalSetRun } from "@devdigest/shared";

export type EvalMetricKey = "recall" | "precision" | "citation_accuracy";

/** The metrics a run reports, in display order. */
export const EVAL_METRIC_KEYS: readonly EvalMetricKey[] = ["recall", "precision", "citation_accuracy"];

/** A metric dropping this many points (or more) vs the previous run is a regression (AC-41). */
export const REGRESSION_POINTS = 1;

/** 0.824 → "82%"; null / non-finite → "—" (AC-32). */
export function formatMetric(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

/** A run that produced metrics: `completed` or `completed_with_errors`. */
export function isFinishedRun(run: Pick<EvalSetRun, "status">): boolean {
  return run.status === "completed" || run.status === "completed_with_errors";
}

/** Newest finished run and the one before it; running and failed runs are skipped. */
export function latestAndPrevious<R extends Pick<EvalSetRun, "status" | "started_at">>(
  runs: readonly R[],
): { latest: R | null; previous: R | null } {
  const finished = runs
    .filter(isFinishedRun)
    .slice()
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  return { latest: finished[0] ?? null, previous: finished[1] ?? null };
}

/** Unrounded change in points; null when either side has no value. */
function rawPoints(
  latest: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
  previous: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
  key: EvalMetricKey,
): number | null {
  const a = latest?.[key];
  const b = previous?.[key];
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  return (a - b) * 100;
}

/** Whole-point change of one metric, latest vs previous; null when either is "—" (AC-32, AC-34). */
export function pointsDelta(
  latest: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
  previous: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
  key: EvalMetricKey,
): number | null {
  const raw = rawPoints(latest, previous, key);
  if (raw === null) return null;
  const rounded = Math.round(raw);
  return rounded === 0 ? 0 : rounded; // no "-0"
}

export interface Regression {
  metric: EvalMetricKey;
  /** Positive number of points the metric fell. */
  points: number;
}

/** The metric that fell the most, when at least one fell by ≥ 1 point; otherwise null (AC-41). */
export function regression(
  latest: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
  previous: Pick<EvalSetRun, EvalMetricKey> | null | undefined,
): Regression | null {
  let worst: Regression | null = null;
  for (const metric of EVAL_METRIC_KEYS) {
    const raw = rawPoints(latest, previous, metric);
    if (raw === null) continue;
    // Round to 1/100 pt first so float noise (−0.99999…) still counts as a full point.
    const drop = -Math.round(raw * 100) / 100;
    if (drop >= REGRESSION_POINTS && (worst === null || drop > worst.points)) {
      worst = { metric, points: drop };
    }
  }
  return worst && { ...worst, points: Math.round(worst.points) };
}

/**
 * How many cases differ between two runs: present in only one, or with another
 * `case_revision` (AC-40). Cases are matched by `case_id`.
 */
export function caseSetDiff(
  a: readonly Pick<EvalCaseOutcome, "case_id" | "case_revision">[],
  b: readonly Pick<EvalCaseOutcome, "case_id" | "case_revision">[],
): number {
  const revisionsA = new Map(a.map((c) => [c.case_id, c.case_revision]));
  const revisionsB = new Map(b.map((c) => [c.case_id, c.case_revision]));
  let differing = 0;
  for (const [id, rev] of revisionsA) {
    if (revisionsB.get(id) !== rev) differing += 1;
  }
  for (const id of revisionsB.keys()) {
    if (!revisionsA.has(id)) differing += 1;
  }
  return differing;
}
