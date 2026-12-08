import type { CSSProperties } from "react";

/** Co-located styles for DeleteCaseModal. */
export const s = {
  body: { padding: "18px 24px" } satisfies CSSProperties,
  text: { margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { margin: "12px 0 0", fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
} as const;
