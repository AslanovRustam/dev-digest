/* /eval — Eval Dashboard (L06): every agent with its last run, metrics and recall
   sparkline, the newest runs of all agents, and "Run all agents". */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { newestRuns } from "@/app/eval/eval-series";
import { useEvalDashboard, useRunAllEvals } from "@/lib/hooks/evals";
import { AgentRow } from "./_components/AgentRow";
import { RecentRunsTable } from "./_components/RecentRunsTable";
import { summarizeRunAll } from "./helpers";
import { s } from "./styles";

export function EvalDashboard() {
  const t = useTranslations("eval");
  const dashboardQ = useEvalDashboard();
  const runAll = useRunAllEvals();

  const crumb = [{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }];
  const agents = dashboardQ.data?.agents ?? [];
  const summary = runAll.data ? summarizeRunAll(runAll.data) : null;

  let body: React.ReactNode;
  if (dashboardQ.isError && !dashboardQ.data) {
    body = <ErrorState body={t("dashboardPage.loadError")} onRetry={() => void dashboardQ.refetch()} />;
  } else if (dashboardQ.isLoading || !dashboardQ.data) {
    body = (
      <div style={s.skeletons} aria-busy="true" aria-label={t("dashboardPage.loading")}>
        <Skeleton height={76} />
        <Skeleton height={76} />
        <Skeleton height={76} />
      </div>
    );
  } else if (agents.length === 0) {
    body = (
      <EmptyState
        icon="Cpu"
        title={t("dashboardPage.emptyTitle")}
        body={
          <>
            {t("dashboardPage.emptyBody")}{" "}
            <Link href="/agents" style={s.emptyLink}>
              {t("dashboardPage.emptyLink")}
            </Link>
          </>
        }
      />
    );
  } else {
    body = (
      <>
        <section style={s.section}>
          <SectionLabel icon="Cpu">{t("dashboardPage.agentsHeading")}</SectionLabel>
          <ul aria-label={t("dashboardPage.agentsLabel")} style={s.list}>
            {agents.map((a) => (
              <li key={a.agent_id}>
                <AgentRow agent={a} />
              </li>
            ))}
          </ul>
        </section>
        <section>
          <SectionLabel icon="History">{t("dashboardPage.recentHeading")}</SectionLabel>
          <RecentRunsTable runs={newestRuns(dashboardQ.data.recent_runs)} />
        </section>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div style={s.header}>
          <div style={s.headerText}>
            <h1 style={s.h1}>{t("dashboardPage.title")}</h1>
            <p style={s.subtitle}>{t("dashboardPage.subtitle")}</p>
          </div>
          <Button
            kind="primary"
            icon="Play"
            loading={runAll.isPending}
            disabled={runAll.isPending || agents.length === 0}
            onClick={() => runAll.mutate()}
          >
            {t("dashboardPage.runAll")}
          </Button>
        </div>
        {summary && (
          <p role="status" style={s.summary}>
            {t("dashboardPage.runAllSummary", {
              started: summary.started,
              running: summary.alreadyRunning,
              noCases: summary.noCases,
            })}
            {summary.noCredentials > 0 && ` · ${t("dashboardPage.runAllNoKey", { count: summary.noCredentials })}`}
            {summary.errored > 0 && ` · ${t("dashboardPage.runAllErrored", { count: summary.errored })}`}
          </p>
        )}
        {runAll.isError && (
          <p role="alert" style={s.error}>
            {t("dashboardPage.runAllFailed")}
          </p>
        )}
        {dashboardQ.isError && dashboardQ.data && (
          <div role="alert" style={s.loadBanner}>
            <Icon.AlertTriangle size={16} aria-hidden />
            {t("dashboardPage.loadError")}
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => void dashboardQ.refetch()}>
              {t("dashboardPage.retry")}
            </Button>
          </div>
        )}
        {body}
      </div>
    </AppShell>
  );
}
