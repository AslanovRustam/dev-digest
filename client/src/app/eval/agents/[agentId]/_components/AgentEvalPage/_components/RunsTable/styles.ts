import type { CSSProperties } from "react";

/** Co-located styles for RunsTable. */
export const s = {
  wrap: {
    border: "1px solid var(--border)",
    borderRadius: 12,
    background: "var(--bg-elevated)",
    overflowX: "auto",
  } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "10px 14px",
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  td: { padding: "12px 14px", borderTop: "1px solid var(--border)", verticalAlign: "middle" } satisfies CSSProperties,
  mono: { fontFamily: "var(--font-mono, monospace)", color: "var(--text-secondary)", whiteSpace: "nowrap" } satisfies CSSProperties,
  version: { color: "var(--accent)", fontWeight: 600 } satisfies CSSProperties,
  detail: { fontSize: 12, color: "var(--text-muted)", marginTop: 2 } satisfies CSSProperties,
  pass: { fontWeight: 700, whiteSpace: "nowrap" } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;
