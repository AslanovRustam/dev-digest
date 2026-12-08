/* AgentRow — one agent of the dashboard: model, last finished run, its three metrics
   and a 20-run recall sparkline; the whole row opens the agent's eval page (AC-35). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Icon, Sparkline } from "@devdigest/ui";
import type { EvalPipelineDashboard } from "@devdigest/shared";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { formatMetric, latestAndPrevious, type EvalMetricKey } from "@/lib/eval-metrics";
import { formatRanAt } from "@/app/eval/eval-format";
import { metricSeries, newestRuns } from "@/app/eval/eval-series";
import { s } from "./styles";

type DashboardAgent = EvalPipelineDashboard["agents"][number];

const METRICS: readonly { key: EvalMetricKey; labelKey: string; color: string }[] = [
  { key: "recall", labelKey: "dashboardPage.metricShort.recall", color: "var(--accent)" },
  { key: "precision", labelKey: "dashboardPage.metricShort.precision", color: "var(--ok)" },
  { key: "citation_accuracy", labelKey: "dashboardPage.metricShort.citation", color: "var(--warn)" },
];

export function AgentRow({ agent }: { agent: DashboardAgent }) {
  const t = useTranslations("eval");
  const { latest } = latestAndPrevious(agent.runs);
  const active = agent.runs.find((r) => r.status === "running");
  const recall = metricSeries(agent.runs, "recall");
  const newest = newestRuns(agent.runs, 1)[0];

  let lastRun: React.ReactNode = null;
  if (latest) {
    const at = formatRanAt(latest.started_at);
    lastRun =
      latest.passed != null
        ? t("dashboardPage.lastRun", {
            version: latest.agent_version,
            at,
            passed: latest.passed,
            total: latest.cases_total,
          })
        : t("dashboardPage.lastRunNoPass", { version: latest.agent_version, at });
  } else if (agent.cases_total === 0) {
    lastRun = t("dashboardPage.noCases");
  } else if (newest && newest.status !== "running") {
    // No finished run: the newest run's own status ("Failed"), not "Never run". A running one
    // is already shown with its progress next to this line.
    lastRun = <RunStatusLabel status={newest.status} />;
  } else if (!newest) {
    lastRun = <RunStatusLabel status="never" />;
  }

  return (
    <Link href={`/eval/agents/${agent.agent_id}`} style={s.row}>
      <span style={s.iconBox} aria-hidden>
        <Icon.Cpu size={20} />
      </span>
      <div style={s.text}>
        <div style={s.nameRow}>
          <span style={s.name}>{agent.agent_name}</span>
          <Badge mono>{agent.model}</Badge>
        </div>
        <div style={s.sub}>
          <span>{lastRun}</span>
          {active && (
            <RunStatusLabel
              status="running"
              progress={{ done: active.cases_done, total: active.cases_total }}
            />
          )}
        </div>
      </div>
      <div style={s.spark} aria-hidden>
        {recall.length >= 2 && <Sparkline data={recall} w={90} h={28} />}
      </div>
      {METRICS.map(({ key, labelKey, color }) => (
        <div key={key} style={s.metric}>
          <div style={s.metricLabel}>{t(labelKey)}</div>
          <div style={s.metricValue(color)}>{formatMetric(latest?.[key])}</div>
        </div>
      ))}
      <Icon.ChevronRight size={16} style={s.chevron} aria-hidden />
    </Link>
  );
}
