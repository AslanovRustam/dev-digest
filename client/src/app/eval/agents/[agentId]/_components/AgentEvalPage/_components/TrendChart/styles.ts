import type { CSSProperties } from "react";

/** Co-located styles for TrendChart. */
export const s = {
  card: {
    padding: "16px 20px 12px",
    borderRadius: 12,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  legend: { display: "flex", gap: 16 } satisfies CSSProperties,
  legendItem: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  swatch: (bg: string): CSSProperties => ({ width: 12, height: 3, borderRadius: 2, background: bg }),
  empty: { margin: 0, padding: "24px 0", fontSize: 13.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
