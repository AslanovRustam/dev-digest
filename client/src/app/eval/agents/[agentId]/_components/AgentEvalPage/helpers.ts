/* Pure helpers for the agent eval page. */
import type { EvalSetRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";

/** The run ids with one added or removed. */
export function toggleSelected(selected: readonly string[], runId: string): string[] {
  return selected.includes(runId) ? selected.filter((id) => id !== runId) : [...selected, runId];
}

/** Older and newer run id of a two-run selection (by start time); null unless exactly two are selected. */
export function comparePair(
  runs: readonly Pick<EvalSetRun, "id" | "started_at">[],
  selected: readonly string[],
): { olderId: string; newerId: string } | null {
  if (selected.length !== 2) return null;
  const picked = runs.filter((r) => selected.includes(r.id));
  if (picked.length !== 2) return null;
  const [a, b] = picked as [(typeof picked)[number], (typeof picked)[number]];
  return Date.parse(a.started_at) <= Date.parse(b.started_at)
    ? { olderId: a.id, newerId: b.id }
    : { olderId: b.id, newerId: a.id };
}

/** True for a 404 from the API (the agent is missing, deleted or in another workspace). */
export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}
