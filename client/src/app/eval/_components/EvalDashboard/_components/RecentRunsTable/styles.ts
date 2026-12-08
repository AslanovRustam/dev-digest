import type { CSSProperties } from "react";

/** Co-located styles for RecentRunsTable. */
export const s = {
  wrap: {
    border: "1px solid var(--border)",
    borderRadius: 12,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "10px 16px",
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  td: { padding: "12px 16px", borderTop: "1px solid var(--border)", verticalAlign: "middle" } satisfies CSSProperties,
  agent: { fontWeight: 600 } satisfies CSSProperties,
  mono: { fontFamily: "var(--font-mono, monospace)", color: "var(--text-secondary)" } satisfies CSSProperties,
  version: { color: "var(--accent)", fontWeight: 500 } satisfies CSSProperties,
  pass: { fontWeight: 700 } satisfies CSSProperties,
  empty: { padding: "20px 16px", fontSize: 13.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
