/* RecentRunsTable — the newest set runs of all agents with their metrics. A run
   that has no metrics yet (running / failed) shows its status as icon + text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalSetRun } from "@devdigest/shared";
import { MetricBar } from "@/app/eval/_components/MetricBar";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { isFinishedRun } from "@/lib/eval-metrics";
import { formatRanAt } from "@/app/eval/eval-format";
import { s } from "./styles";

export function RecentRunsTable({ runs }: { runs: readonly EvalSetRun[] }) {
  const t = useTranslations("eval");
  if (runs.length === 0) return <p style={s.empty}>{t("dashboardPage.noRecent")}</p>;
  return (
    <div style={s.wrap}>
      <table style={s.table} aria-label={t("dashboardPage.recentLabel")}>
        <thead>
          <tr>
            <th scope="col" style={s.th}>{t("dashboardPage.table.agent")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.ranAt")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.version")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.recall")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.precision")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.citation")}</th>
            <th scope="col" style={s.th}>{t("dashboardPage.table.pass")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id}>
              <td style={{ ...s.td, ...s.agent }}>{r.agent_name}</td>
              <td style={{ ...s.td, ...s.mono }}>{formatRanAt(r.started_at)}</td>
              <td style={{ ...s.td, ...s.version }}>{t("version", { n: r.agent_version })}</td>
              <td style={s.td}><MetricBar value={r.recall} color="var(--accent)" /></td>
              <td style={s.td}><MetricBar value={r.precision} color="var(--ok)" /></td>
              <td style={s.td}><MetricBar value={r.citation_accuracy} color="var(--warn)" /></td>
              <td style={{ ...s.td, ...s.pass }}>
                {isFinishedRun(r) && r.passed != null ? (
                  `${r.passed}/${r.cases_total}`
                ) : (
                  <RunStatusLabel
                    status={r.status}
                    progress={{ done: r.cases_done, total: r.cases_total }}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
