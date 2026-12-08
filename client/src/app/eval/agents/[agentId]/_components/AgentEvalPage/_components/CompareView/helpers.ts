/* Pure helpers for the Compare view: prompt line diff, metric rows, skill / model changes. */
import type { EvalSetRun } from "@devdigest/shared";
import { EVAL_METRIC_KEYS, pointsDelta, type EvalMetricKey } from "@/lib/eval-metrics";

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/** Above this many cells the LCS table is not built; the middle is shown as removed + added. */
const MAX_LCS_CELLS = 1_000_000;

/** Line diff by longest common subsequence: old → new, as same / del / add lines. */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const head: DiffLine[] = a.slice(0, start).map((text) => ({ kind: "same", text }));
  const tail: DiffLine[] = a.slice(endA).map((text) => ({ kind: "same", text }));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);

  return [...head, ...diffMiddle(midA, midB), ...tail];
}

function diffMiddle(a: string[], b: string[]): DiffLine[] {
  const del = (x: string): DiffLine => ({ kind: "del", text: x });
  const add = (x: string): DiffLine => ({ kind: "add", text: x });
  if (a.length === 0) return b.map(add);
  if (b.length === 0) return a.map(del);
  if (a.length * b.length > MAX_LCS_CELLS) return [...a.map(del), ...b.map(add)];

  // lcs[i][j] = length of the LCS of a[i..] and b[j..]
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i += 1;
      j += 1;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push(del(a[i]!));
      i += 1;
    } else {
      out.push(add(b[j]!));
      j += 1;
    }
  }
  while (i < a.length) out.push(del(a[i++]!));
  while (j < b.length) out.push(add(b[j++]!));
  return out;
}

/** The two runs ordered older → newer by start time. */
export function orderRuns<R extends Pick<EvalSetRun, "started_at">>(a: R, b: R): [R, R] {
  return Date.parse(a.started_at) <= Date.parse(b.started_at) ? [a, b] : [b, a];
}

export interface MetricRow {
  key: EvalMetricKey;
  from: number | null;
  to: number | null;
  /** Whole-point change, newer minus older; null when either side has no value. */
  delta: number | null;
}

/** One row per metric: old value, new value, signed change in points (AC-39). */
export function metricRows(older: EvalSetRun, newer: EvalSetRun): MetricRow[] {
  return EVAL_METRIC_KEYS.map((key) => ({
    key,
    from: older[key] ?? null,
    to: newer[key] ?? null,
    delta: pointsDelta(newer, older, key),
  }));
}

/** Cost change, newer minus older; null when either run has no cost. */
export function costChange(older: EvalSetRun, newer: EvalSetRun): number | null {
  if (older.cost_usd == null || newer.cost_usd == null) return null;
  return newer.cost_usd - older.cost_usd;
}

export interface SkillChange {
  kind: "changed" | "added" | "removed";
  name: string;
  from?: number;
  to?: number;
}

/** Skills whose version differs between the runs, or that exist in only one of them. */
export function skillChanges(older: EvalSetRun, newer: EvalSetRun): SkillChange[] {
  const before = new Map(older.skill_versions.map((s) => [s.skill_id, s]));
  const after = new Map(newer.skill_versions.map((s) => [s.skill_id, s]));
  const changes: SkillChange[] = [];
  for (const [id, now] of after) {
    const was = before.get(id);
    if (!was) changes.push({ kind: "added", name: now.name, to: now.version });
    else if (was.version !== now.version) {
      changes.push({ kind: "changed", name: now.name, from: was.version, to: now.version });
    }
  }
  for (const [id, was] of before) {
    if (!after.has(id)) changes.push({ kind: "removed", name: was.name, from: was.version });
  }
  return changes;
}

/** "+4" / "-2" / "0" for the `{points}pt` message. */
export function signedPoints(points: number): string {
  if (points === 0) return "0";
  return points > 0 ? `+${points}` : `-${Math.abs(points)}`;
}
