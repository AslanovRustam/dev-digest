import type { CSSProperties } from "react";

/** Co-located styles for ExpectedOutput. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  label: { fontSize: 14, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  badge: (valid: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "3px 10px",
    borderRadius: 6,
    fontSize: 13,
    color: valid ? "var(--ok)" : "var(--crit)",
    background: valid ? "var(--ok-bg)" : "var(--crit-bg)",
  }),
  skeleton: { marginLeft: "auto" } satisfies CSSProperties,
  editor: {
    flex: 1,
    minHeight: 280,
    width: "100%",
    resize: "vertical",
    padding: "14px 16px",
    borderRadius: 8,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 13.5,
    lineHeight: 1.6,
    whiteSpace: "pre",
    outline: "none",
  } satisfies CSSProperties,
} as const;
