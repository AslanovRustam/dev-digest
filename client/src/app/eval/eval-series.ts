/**
 * Chronological series over eval set runs (L06) for sparklines and the trend chart.
 * Only finished runs have metrics; a metric that is null (zero denominator) is skipped,
 * never plotted as 0.
 */
import type { EvalSetRun } from "@devdigest/shared";
import { isFinishedRun, type EvalMetricKey } from "@/lib/eval-metrics";

/** How many runs a sparkline / trend covers (AC-35, AC-37). */
export const TREND_RUNS = 20;

/** The last `limit` finished runs, oldest first. */
export function finishedChronological<R extends Pick<EvalSetRun, "status" | "started_at">>(
  runs: readonly R[],
  limit: number = TREND_RUNS,
): R[] {
  return runs
    .filter(isFinishedRun)
    .slice()
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .slice(-limit);
}

/** The newest `limit` runs of any status, newest first. */
export function newestRuns<R extends Pick<EvalSetRun, "started_at">>(
  runs: readonly R[],
  limit: number = TREND_RUNS,
): R[] {
  return runs
    .slice()
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
    .slice(0, limit);
}

/** One metric over the runs, oldest first, runs without a value left out. */
export function metricSeries(runs: readonly EvalSetRun[], key: EvalMetricKey): number[] {
  return finishedChronological(runs).flatMap((r) => {
    const v = r[key];
    return v == null || !Number.isFinite(v) ? [] : [v];
  });
}

/**
 * Runs where all three metrics have a value, oldest first — the chart plots every
 * series on one shared x axis, so a run missing any metric is left out.
 */
export function plottableRuns(runs: readonly EvalSetRun[]): EvalSetRun[] {
  return finishedChronological(runs).filter(
    (r) =>
      r.recall != null && r.precision != null && r.citation_accuracy != null,
  );
}
