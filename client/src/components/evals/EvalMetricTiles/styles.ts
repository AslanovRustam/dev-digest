import type { CSSProperties } from "react";

/** Co-located styles for EvalMetricTiles. */
export const s = {
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: 14,
  } satisfies CSSProperties,
  tile: {
    padding: "16px 18px",
    borderRadius: 10,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  label: {
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.07em",
    color: "var(--text-muted)",
    marginBottom: 8,
  } satisfies CSSProperties,
  valueRow: { display: "flex", alignItems: "baseline", gap: 8 } satisfies CSSProperties,
  value: (color: string): CSSProperties => ({ fontSize: 30, fontWeight: 700, color, lineHeight: 1.1 }),
  delta: (color: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 3,
    fontSize: 12.5,
    fontWeight: 600,
    color,
  }),
} as const;
