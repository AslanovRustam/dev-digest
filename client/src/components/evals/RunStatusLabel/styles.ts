import type { CSSProperties } from "react";

/** Co-located styles for RunStatusLabel. */
export const s = {
  label: (color: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12.5,
    fontWeight: 500,
    color,
    whiteSpace: "nowrap",
  }),
} as const;
