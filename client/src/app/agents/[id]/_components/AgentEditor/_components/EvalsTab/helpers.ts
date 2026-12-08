/* Pure helpers for the Evals tab. */
import type { EvalCaseListItem } from "@devdigest/shared";
import type { RunStatus } from "@/components/evals/RunStatusLabel";

/** Cases whose last result is a pass. */
export function passingCount(cases: readonly EvalCaseListItem[]): number {
  return cases.filter((c) => c.last_result?.status === "pass").length;
}

/** Status shown for a case row: its last result, or "never" before any run. */
export function caseStatus(c: Pick<EvalCaseListItem, "last_result">): RunStatus {
  return c.last_result?.status ?? "never";
}

/** "CRITICAL · security" from the first expectation that names a severity; null when none does. */
export function severityCategory(c: Pick<EvalCaseListItem, "expectations">): string | null {
  const e = c.expectations.find((x) => x.severity);
  if (!e?.severity) return null;
  return e.category ? `${e.severity} · ${e.category}` : e.severity;
}
