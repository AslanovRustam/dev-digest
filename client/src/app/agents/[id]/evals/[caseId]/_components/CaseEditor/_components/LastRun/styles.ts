import type { CSSProperties } from "react";
import type { EvalCaseResultStatus } from "@devdigest/shared";

const COLOR: Record<EvalCaseResultStatus, { fg: string; bg: string }> = {
  pass: { fg: "var(--ok)", bg: "var(--ok-bg)" },
  fail: { fg: "var(--crit)", bg: "var(--crit-bg)" },
  error: { fg: "var(--warn)", bg: "var(--warn-bg)" },
};

/** Co-located styles for LastRun. */
export const s = {
  panel: (status: EvalCaseResultStatus): CSSProperties => ({
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "12px 16px",
    borderRadius: 8,
    border: `1px solid ${COLOR[status].fg}`,
    background: COLOR[status].bg,
    color: COLOR[status].fg,
    fontSize: 14,
  }),
  text: { minWidth: 0, color: "var(--text-primary)" } satisfies CSSProperties,
  detail: { color: "var(--text-secondary)" } satisfies CSSProperties,
  error: { marginTop: 4, fontSize: 13, color: "var(--text-secondary)", overflowWrap: "anywhere" } satisfies CSSProperties,
} as const;
