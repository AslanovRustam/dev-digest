/* /eval/agents/:agentId — one agent's eval runs (L06): metric tiles, regression
   banner, trend chart, the last 20 runs with Compare, and "Run eval". An agent that
   is missing, deleted or in another workspace answers 404 → "Not found" (AC-44). */
"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { EvalMetricTiles } from "@/components/evals/EvalMetricTiles";
import { RegressionBanner } from "@/components/evals/RegressionBanner";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { latestAndPrevious } from "@/lib/eval-metrics";
import { newestRuns } from "@/app/eval/eval-series";
import { isRunConflict, runErrorNotice } from "@/lib/eval-errors";
import { useAgent } from "@/lib/hooks/agents";
import { useAgentEvalHistory, useStartEvalRun } from "@/lib/hooks/evals";
import { CompareView } from "./_components/CompareView";
import { RunsTable } from "./_components/RunsTable";
import { TrendChart } from "./_components/TrendChart";
import { comparePair, isNotFound, toggleSelected } from "./helpers";
import { s } from "./styles";

export function AgentEvalPage() {
  const t = useTranslations("eval");
  const { agentId } = useParams<{ agentId: string }>();
  const historyQ = useAgentEvalHistory(agentId);
  const startRun = useStartEvalRun(agentId);
  // The header badge shows the agent's current model; the runs table keeps each run's own.
  const model = useAgent(agentId).data?.model;
  const [selected, setSelected] = React.useState<string[]>([]);
  const [comparing, setComparing] = React.useState<{ olderId: string; newerId: string } | null>(null);

  const history = historyQ.data;

  // A 409 (a run was already in flight, typically from another tab) must not outlive the run it
  // complained about: once the history shows the run finished, drop it. Other failures stay.
  const hasActiveRun = history?.runs.some((r) => r.status === "running") ?? false;
  const wasActiveRun = React.useRef(false);
  const { reset: resetStartRun, error: startError } = startRun;
  React.useEffect(() => {
    if (wasActiveRun.current && !hasActiveRun && isRunConflict(startError)) resetStartRun();
    wasActiveRun.current = hasActiveRun;
  }, [hasActiveRun, startError, resetStartRun]);

  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbEvalDashboard"), href: "/eval" },
    { label: history?.agent_name ?? t("page.crumbAgent") },
  ];

  let content: React.ReactNode;
  if (isNotFound(historyQ.error)) {
    content = (
      <div role="alert" style={s.notFound}>
        <h1 style={s.notFoundTitle}>{t("page.notFoundTitle")}</h1>
        <p style={s.notFoundBody}>{t("page.notFoundAgent")}</p>
        <Link href="/eval" style={s.backLink}>
          {t("agentPage.back")}
        </Link>
      </div>
    );
  } else if (historyQ.isError && !history) {
    content = <ErrorState title={t("agentPage.loadFailed")} onRetry={() => void historyQ.refetch()} />;
  } else if (!history) {
    content = (
      <div style={s.skeletons} aria-busy="true" aria-label={t("agentPage.loading")}>
        <Skeleton height={32} width={320} />
        <Skeleton height={100} />
        <Skeleton height={240} />
      </div>
    );
  } else {
    const runs = newestRuns(history.runs);
    const { latest, previous } = latestAndPrevious(history.runs);
    const active = history.runs.find((r) => r.status === "running");
    const pair = comparePair(runs, selected);
    const notice = runErrorNotice(startRun.error, {
      inProgress: t("evalsTab.runInProgress"),
      providerMissing: t("evalsTab.providerMissing"),
      rejected: t("evalsTab.runRejected"),
      fallback: t("evalsTab.runAllStartError"),
    });

    content = (
      <>
        <Link href="/eval" style={s.back}>
          <Icon.ChevronLeft size={14} aria-hidden />
          {t("agentPage.back")}
        </Link>
        <div style={s.header}>
          <div style={s.headerText}>
            <div style={s.titleRow}>
              <h1 style={s.h1}>{history.agent_name}</h1>
              {model && <Badge mono>{model}</Badge>}
            </div>
            <p style={s.subtitle}>
              {t("agentPage.subtitle", { runs: history.runs.length, cases: history.cases_total })}
            </p>
          </div>
          <div style={s.actions}>
            {active && (
              <RunStatusLabel
                status="running"
                progress={{ done: active.cases_done, total: active.cases_total }}
              />
            )}
            <Button
              kind="primary"
              icon="Play"
              loading={startRun.isPending}
              disabled={!!active || startRun.isPending || history.cases_total === 0}
              title={history.cases_total === 0 ? t("evalsTab.noCasesToRun") : undefined}
              onClick={() => startRun.mutate()}
            >
              {t("agentPage.runEval")}
            </Button>
          </div>
        </div>
        {notice && (
          <p role="alert" style={s.notice}>
            {notice}
          </p>
        )}

        {historyQ.isError && (
          <div role="alert" style={s.loadBanner}>
            <Icon.AlertTriangle size={16} aria-hidden />
            {t("agentPage.loadFailed")}
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => void historyQ.refetch()}>
              {t("agentPage.retry")}
            </Button>
          </div>
        )}

        <RegressionBanner latest={latest} previous={previous} />
        <EvalMetricTiles latest={latest} previous={previous} />
        <TrendChart runs={history.runs} />

        <section>
          <div style={s.runsHeader}>
            <SectionLabel icon="History">{t("agentPage.recentHeading")}</SectionLabel>
            {selected.length > 0 && (
              <span style={s.selected}>{t("agentPage.selected", { count: selected.length })}</span>
            )}
            <span style={s.runsHeaderSpacer} />
            <Button
              kind="primary"
              size="sm"
              icon="GitMerge"
              disabled={!pair}
              title={pair ? undefined : t("agentPage.compareHint")}
              onClick={() => pair && setComparing(pair)}
            >
              {t("agentPage.compare")}
            </Button>
          </div>
          {runs.length === 0 ? (
            <p style={s.empty}>{t("agentPage.noRuns")}</p>
          ) : (
            <RunsTable
              runs={runs}
              selected={selected}
              onToggle={(id) => setSelected((cur) => toggleSelected(cur, id))}
            />
          )}
        </section>

        {comparing && (
          <CompareView
            agentId={agentId}
            olderId={comparing.olderId}
            newerId={comparing.newerId}
            onClose={() => setComparing(null)}
          />
        )}
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>{content}</div>
    </AppShell>
  );
}
