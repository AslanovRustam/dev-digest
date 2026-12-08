import type { CSSProperties } from "react";

/** Co-located styles for MetricBar. */
export const s = {
  wrap: { display: "flex", alignItems: "center", gap: 10, minWidth: 130 } satisfies CSSProperties,
  bar: { flex: 1, minWidth: 60 } satisfies CSSProperties,
  text: {
    width: 38,
    textAlign: "right",
    fontSize: 12.5,
    fontFamily: "var(--font-mono, monospace)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
} as const;
