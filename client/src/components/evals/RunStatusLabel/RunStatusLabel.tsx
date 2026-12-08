/* RunStatusLabel — pass / fail / error / running / never-run as icon plus text
   (never colour alone, NFR-8). Shared by the case rows and the run tables. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { EvalCaseResultStatus, EvalSetRunStatus } from "@devdigest/shared";
import { s } from "./styles";

export type RunStatus = EvalCaseResultStatus | EvalSetRunStatus | "never";

const LOOK: Record<RunStatus, { icon: IconName; color: string }> = {
  pass: { icon: "CheckCircle", color: "var(--ok)" },
  completed: { icon: "CheckCircle", color: "var(--ok)" },
  fail: { icon: "XCircle", color: "var(--crit)" },
  failed: { icon: "XCircle", color: "var(--crit)" },
  error: { icon: "AlertTriangle", color: "var(--warn)" },
  completed_with_errors: { icon: "AlertTriangle", color: "var(--warn)" },
  running: { icon: "RefreshCw", color: "var(--accent)" },
  never: { icon: "Dot", color: "var(--text-muted)" },
};

export function RunStatusLabel({
  status,
  progress,
}: {
  status: RunStatus;
  /** `cases_done` / `cases_total` of a running set run ("Running 3/12", AC-20). */
  progress?: { done: number; total: number };
}) {
  const t = useTranslations("eval");
  const { icon, color } = LOOK[status];
  const I = Icon[icon];
  const text =
    status === "running"
      ? t("status.running", { done: progress?.done ?? 0, total: progress?.total ?? 0 })
      : t(`status.${status}`);
  return (
    <span style={s.label(color)}>
      <I size={14} aria-hidden />
      {text}
    </span>
  );
}
