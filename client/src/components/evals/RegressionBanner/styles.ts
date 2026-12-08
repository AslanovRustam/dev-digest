import type { CSSProperties } from "react";

/** Co-located styles for RegressionBanner. */
export const s = {
  banner: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--crit)",
    background: "var(--crit-bg)",
    color: "var(--crit)",
    fontSize: 13.5,
    fontWeight: 600,
  } satisfies CSSProperties,
} as const;
