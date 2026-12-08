import type { CSSProperties } from "react";

/** Co-located styles for EvalCaseAction. */
export const s = {
  link: {
    display: "inline-flex",
    alignItems: "center",
    padding: "5px 9px",
    borderRadius: 7,
    fontSize: 12.5,
    fontWeight: 500,
    color: "var(--accent)",
    border: "1px solid var(--border)",
  } satisfies CSSProperties,
  hint: { alignSelf: "center", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { alignSelf: "center", fontSize: 12.5, color: "var(--crit)" } satisfies CSSProperties,
} as const;
