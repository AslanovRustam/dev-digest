/**
 * Display formatting for eval set runs (L06): run time, cost and duration. Pure;
 * a missing value reads "—" so a table never shows a fake zero.
 */

const NO_VALUE = "—";

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO timestamp → "2026-05-29 09:14" in the viewer's local time; unparsable → "—". */
export function formatRanAt(iso: string | null | undefined): string {
  if (!iso) return NO_VALUE;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return NO_VALUE;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 0.2312 → "$0.23"; null → "—". */
export function formatCost(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd)) return NO_VALUE;
  return `$${usd.toFixed(2)}`;
}

/** Signed cost change: +$0.02 / -$0.02 / $0.00. */
export function formatCostDelta(usd: number): string {
  const abs = `$${Math.abs(usd).toFixed(2)}`;
  if (Number(Math.abs(usd).toFixed(2)) === 0) return abs;
  return `${usd > 0 ? "+" : "-"}${abs}`;
}

/** 12_340 ms → "12.3s"; null → "—". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return NO_VALUE;
  return `${(ms / 1000).toFixed(1)}s`;
}
