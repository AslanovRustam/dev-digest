import type { CSSProperties } from "react";

/** Co-located styles for AgentRow. */
export const s = {
  row: {
    display: "flex",
    alignItems: "center",
    gap: 16,
    padding: "16px 20px",
    borderRadius: 12,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    color: "inherit",
    textDecoration: "none",
  } satisfies CSSProperties,
  iconBox: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    borderRadius: 10,
    background: "var(--accent-bg, var(--bg-hover))",
    color: "var(--accent)",
    flexShrink: 0,
  } satisfies CSSProperties,
  text: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  nameRow: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  name: { fontSize: 15, fontWeight: 600 } satisfies CSSProperties,
  sub: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginTop: 3,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  spark: { width: 90, flexShrink: 0 } satisfies CSSProperties,
  metric: { width: 64, textAlign: "center" } satisfies CSSProperties,
  metricLabel: {
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: "0.07em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  metricValue: (color: string): CSSProperties => ({ fontSize: 20, fontWeight: 700, color }),
  chevron: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
} as const;
