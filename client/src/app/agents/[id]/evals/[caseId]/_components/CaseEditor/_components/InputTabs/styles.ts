import type { CSSProperties } from "react";

const field = {
  width: "100%",
  resize: "vertical",
  padding: "10px 12px",
  borderRadius: 7,
  border: "1px solid var(--border-strong)",
  background: "var(--bg-elevated)",
  color: "var(--text-primary)",
  fontSize: 14,
  lineHeight: 1.55,
  outline: "none",
} satisfies CSSProperties;

/** Co-located styles for InputTabs. */
export const s = {
  panel: { paddingTop: 16 } satisfies CSSProperties,
  diff: { ...field, minHeight: 280, fontSize: 13, whiteSpace: "pre", overflow: "auto" } satisfies CSSProperties,
  body: field satisfies CSSProperties,
  empty: { margin: 0, fontSize: 14, color: "var(--text-muted)" } satisfies CSSProperties,
  files: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  file: {
    padding: "6px 10px",
    borderRadius: 6,
    background: "var(--bg-elevated)",
    fontSize: 13,
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
} as const;
