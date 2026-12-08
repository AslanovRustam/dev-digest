/* LastRun — the result of running this one case: status, expected vs actual finding
   counts, and duration / cost for a run made in this session (AC-17). Single-case
   results never reach set-run history. A failed run shows a catalog line, never the
   server's error text (NFR-7). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { formatCost } from "@/lib/format";
import type { CaseResultView } from "../../helpers";
import { s } from "./styles";

const TITLE = {
  pass: "lastRunPassed",
  fail: "lastRunFailed",
  error: "lastRunError",
} as const;

export function LastRun({ result }: { result: CaseResultView }) {
  const t = useTranslations("eval");
  const Mark = result.status === "pass" ? Icon.CheckCircle : result.status === "fail" ? Icon.XCircle : Icon.AlertTriangle;
  const parts = [t("caseEditor.runCounts", { expected: result.expected, actual: result.actual })];
  if (result.durationMs != null) parts.push(t("caseEditor.runDuration", { seconds: (result.durationMs / 1000).toFixed(1) }));
  if (result.costUsd != null) parts.push(formatCost(result.costUsd));
  return (
    <div role="status" style={s.panel(result.status)}>
      <Mark size={18} aria-hidden />
      <div style={s.text}>
        <strong>{t(`caseEditor.${TITLE[result.status]}`)}</strong>
        <span style={s.detail}> · {parts.join(" · ")}</span>
        {result.status === "error" && <div style={s.error}>{t("caseEditor.lastRunErrorDetail")}</div>}
      </div>
    </div>
  );
}
