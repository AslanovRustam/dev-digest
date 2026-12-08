/* EvalsTab — the agent's eval cases (L06): metrics of the latest set run with
   their change vs the previous one, a regression banner, "Run all evals" and one
   row per case with Run / Edit / Delete. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { EvalCaseListItem } from "@devdigest/shared";
import { EvalMetricTiles } from "@/components/evals/EvalMetricTiles";
import { RegressionBanner } from "@/components/evals/RegressionBanner";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { latestAndPrevious } from "@/lib/eval-metrics";
import {
  useAgentEvalCases,
  useAgentEvalHistory,
  useDeleteEvalCase,
  useRunEvalCase,
  useStartEvalRun,
} from "@/lib/hooks/evals";
import { CaseRow } from "./_components/CaseRow";
import { DeleteCaseModal } from "./_components/DeleteCaseModal";
import { isRunConflict, runErrorNotice } from "@/lib/eval-errors";
import { passingCount } from "./helpers";
import { s } from "./styles";

export function EvalsTab({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const historyQ = useAgentEvalHistory(agentId);
  const hasActiveRun = historyQ.data?.runs.some((r) => r.status === "running") ?? false;
  const casesQ = useAgentEvalCases(agentId, hasActiveRun);
  const startRun = useStartEvalRun(agentId);
  const runCase = useRunEvalCase(agentId);
  const deleteCase = useDeleteEvalCase(agentId);
  const [toDelete, setToDelete] = React.useState<EvalCaseListItem | null>(null);

  // A 409 (a run was already in flight, typically from another tab) must not outlive the run it
  // complained about: once the history shows the run finished, drop it. Other failures (a 422
  // for a missing key or a bad case) have nothing to do with that run and stay.
  const wasActiveRun = React.useRef(false);
  const { reset: resetStartRun, error: startError } = startRun;
  const { reset: resetRunCase, error: runCaseError } = runCase;
  React.useEffect(() => {
    if (wasActiveRun.current && !hasActiveRun) {
      if (isRunConflict(startError)) resetStartRun();
      if (isRunConflict(runCaseError)) resetRunCase();
    }
    wasActiveRun.current = hasActiveRun;
  }, [hasActiveRun, startError, runCaseError, resetStartRun, resetRunCase]);

  const retry = () => {
    void casesQ.refetch();
    void historyQ.refetch();
  };

  if ((casesQ.isError && !casesQ.data) || (historyQ.isError && !historyQ.data)) {
    return <ErrorState body={t("evalsTab.loadError")} onRetry={retry} />;
  }
  if (casesQ.isLoading || historyQ.isLoading) {
    return (
      <div style={s.skeletons} aria-busy="true">
        <Skeleton height={20} width={160} />
        <div style={s.skeletonTiles}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={88} />
          ))}
        </div>
        <Skeleton height={56} />
        <Skeleton height={56} />
      </div>
    );
  }

  const cases = casesQ.data ?? [];
  const runs = historyQ.data?.runs ?? [];
  const { latest, previous } = latestAndPrevious(runs);
  const active = runs.find((r) => r.status === "running");
  const busy = !!active || startRun.isPending || runCase.isPending;
  const notice = runErrorNotice(startRun.error ?? runCase.error, {
    inProgress: t("evalsTab.runInProgress"),
    providerMissing: t("evalsTab.providerMissing"),
    rejected: t("evalsTab.runRejected"),
    fallback: startRun.error ? t("evalsTab.runAllStartError") : t("evalsTab.runCaseError"),
  });

  const run = (caseId: string) => {
    startRun.reset();
    runCase.mutate(caseId);
  };
  const runAll = () => {
    runCase.reset();
    startRun.mutate();
  };

  return (
    <div style={s.wrap}>
      <div>
        <div style={s.metricsHeader}>
          <SectionLabel icon="Gauge">{t("evalsTab.metricsTitle")}</SectionLabel>
          <Link href="/eval" style={s.dashboardLink}>
            {t("evalsTab.viewDashboard")}
          </Link>
        </div>
        <EvalMetricTiles latest={latest} previous={previous} />
      </div>
      <RegressionBanner latest={latest} previous={previous} />

      {(casesQ.isError || historyQ.isError) && (
        <div role="alert" style={s.loadBanner}>
          <Icon.AlertTriangle size={16} aria-hidden />
          {t("evalsTab.loadError")}
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={retry}>
            {t("evalsTab.retry")}
          </Button>
        </div>
      )}

      <div style={s.casesHeader}>
        <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
        {cases.length > 0 && (
          <Badge color="var(--ok)" bg="var(--ok-bg)" style={s.passing}>
            {t("evalsTab.passingSummary", { passing: passingCount(cases), total: cases.length })}
          </Badge>
        )}
        <div style={s.headerActions}>
          {active && (
            <RunStatusLabel
              status="running"
              progress={{ done: active.cases_done, total: active.cases_total }}
            />
          )}
          <Button kind="secondary" icon="Play" disabled={busy || cases.length === 0} onClick={runAll}>
            {t("evalsTab.runAll")}
          </Button>
          <Link href={`/agents/${agentId}/evals/new`} style={s.newCase}>
            <Icon.Plus size={14} aria-hidden />
            {t("evalsTab.newCase")}
          </Link>
        </div>
      </div>
      {notice && (
        <p role="alert" style={s.notice}>
          {notice}
        </p>
      )}

      {cases.length === 0 ? (
        <EmptyState icon="FlaskConical" title={t("evalsTab.emptyTitle")} body={t("evalsTab.emptyBody")} />
      ) : (
        <ul style={s.list} aria-label={t("evalsTab.casesLabel")}>
          {cases.map((c) => (
            <CaseRow
              key={c.id}
              item={c}
              editHref={`/agents/${agentId}/evals/${c.id}`}
              running={runCase.isPending && runCase.variables === c.id}
              runDisabled={busy}
              onRun={() => run(c.id)}
              onDelete={() => {
                deleteCase.reset();
                setToDelete(c);
              }}
            />
          ))}
        </ul>
      )}

      {toDelete && (
        <DeleteCaseModal
          name={toDelete.name}
          pending={deleteCase.isPending}
          failed={deleteCase.isError}
          onCancel={() => setToDelete(null)}
          onConfirm={() => deleteCase.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
        />
      )}
    </div>
  );
}
