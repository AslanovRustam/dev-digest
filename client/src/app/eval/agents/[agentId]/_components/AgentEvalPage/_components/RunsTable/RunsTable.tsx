/* RunsTable — the agent's last set runs, newest first, with a checkbox per finished
   run for Compare (AC-37). Each row names the prompt version, model, skill versions,
   duration and cost (AC-24); a running or failed run shows its status instead of
   metrics (AC-50). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@devdigest/ui";
import type { EvalSetRun } from "@devdigest/shared";
import { MetricBar } from "@/app/eval/_components/MetricBar";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { isFinishedRun } from "@/lib/eval-metrics";
import { formatCost, formatDuration, formatRanAt } from "@/app/eval/eval-format";
import { skillSummary } from "./helpers";
import { s } from "./styles";

export function RunsTable({
  runs,
  selected,
  onToggle,
}: {
  runs: readonly EvalSetRun[];
  selected: readonly string[];
  onToggle: (runId: string) => void;
}) {
  const t = useTranslations("eval");
  return (
    <div style={s.wrap}>
      <table style={s.table} aria-label={t("agentPage.runsLabel")}>
        <thead>
          <tr>
            <th scope="col" style={s.th}>
              <span style={s.srOnly}>{t("agentPage.table.select")}</span>
            </th>
            <th scope="col" style={s.th}>{t("agentPage.table.ranAt")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.version")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.recall")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.precision")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.citation")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.pass")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.duration")}</th>
            <th scope="col" style={s.th}>{t("agentPage.table.cost")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const finished = isFinishedRun(r);
            const at = formatRanAt(r.started_at);
            const skills = skillSummary(r.skill_versions);
            return (
              <tr key={r.id}>
                <td style={s.td}>
                  {finished && (
                    <Checkbox
                      checked={selected.includes(r.id)}
                      onChange={() => onToggle(r.id)}
                      label={
                        <span style={s.srOnly}>
                          {t("agentPage.selectRun", { version: r.agent_version, at })}
                        </span>
                      }
                    />
                  )}
                </td>
                <td style={{ ...s.td, ...s.mono }}>{at}</td>
                <td style={s.td}>
                  <span style={s.version}>{t("version", { n: r.agent_version })}</span>
                  <div style={s.detail}>
                    {r.model} · {skills ? t("agentPage.skills", { list: skills }) : t("agentPage.noSkills")}
                  </div>
                </td>
                <td style={s.td}><MetricBar value={r.recall} color="var(--accent)" /></td>
                <td style={s.td}><MetricBar value={r.precision} color="var(--ok)" /></td>
                <td style={s.td}><MetricBar value={r.citation_accuracy} color="var(--warn)" /></td>
                <td style={{ ...s.td, ...s.pass }}>
                  {finished && r.passed != null ? (
                    `${r.passed}/${r.cases_total}`
                  ) : (
                    <RunStatusLabel
                      status={r.status}
                      progress={{ done: r.cases_done, total: r.cases_total }}
                    />
                  )}
                </td>
                <td style={{ ...s.td, ...s.mono }}>{formatDuration(r.duration_ms)}</td>
                <td style={{ ...s.td, ...s.mono }}>{formatCost(r.cost_usd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
