/* /agents/:id/evals/:caseId — eval case editor (L06). `caseId` "new" creates a case.
   An agent or case that is missing, deleted or in another workspace answers 404 and
   shows "Not found" with a link back (AC-44). */
"use client";

import React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { ApiError } from "@/lib/api";
import { useAgent } from "@/lib/hooks/agents";
import { useEvalCase } from "@/lib/hooks/evals";
import { CaseEditor } from "./_components/CaseEditor";
import { parseRunErrorKey, RUN_ERROR_PARAM } from "./_components/CaseEditor/helpers";
import { s } from "./styles";

const NEW_CASE = "new";

const isNotFound = (err: unknown) => err instanceof ApiError && err.status === 404;

export default function EvalCasePage() {
  const t = useTranslations("eval");
  const { id, caseId } = useParams<{ id: string; caseId: string }>();
  const search = useSearchParams();
  const isNew = caseId === NEW_CASE;
  const agentQ = useAgent(id);
  const caseQ = useEvalCase(isNew ? null : caseId);

  const agent = agentQ.data;
  const saved = isNew ? undefined : caseQ.data;
  const evalsHref = `/agents/${id}?tab=evals`;

  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbAgents"), href: "/agents" },
    { label: agent?.name ?? t("page.crumbAgent"), href: `/agents/${id}` },
    { label: t("page.crumbEvals"), href: evalsHref },
    { label: isNew ? t("page.crumbNewCase") : (saved?.name ?? t("page.crumbEvalCase")) },
  ];

  const missingAgent = isNotFound(agentQ.error);
  // A case that belongs to another agent is as good as missing for this URL.
  const missingCase = !isNew && (isNotFound(caseQ.error) || (!!saved && saved.agent_id !== id));

  let content: React.ReactNode;
  if (missingAgent || missingCase) {
    content = (
      <div role="alert" style={s.notFound}>
        <h1 style={s.notFoundTitle}>{t("page.notFoundTitle")}</h1>
        <p style={s.notFoundBody}>{missingAgent ? t("page.notFoundAgent") : t("page.notFoundCase")}</p>
        <Link href={missingAgent ? "/agents" : evalsHref} style={s.backLink}>
          {missingAgent ? t("page.backToAgents") : t("page.backToEvals")}
        </Link>
      </div>
    );
  } else if (agentQ.isError || (!isNew && caseQ.isError)) {
    content = (
      <ErrorState
        title={t("page.loadFailed")}
        onRetry={() => {
          void agentQ.refetch();
          if (!isNew) void caseQ.refetch();
        }}
      />
    );
  } else if (!agent || (!isNew && !saved)) {
    content = (
      <div style={s.skeletons} aria-busy="true" aria-label={t("page.loading")}>
        <Skeleton height={28} width={280} />
        <Skeleton height={44} />
        <Skeleton height={320} />
      </div>
    );
  } else {
    content = (
      <CaseEditor
        key={saved?.id ?? NEW_CASE}
        agentId={agent.id}
        agentName={agent.name}
        saved={saved}
        initialRunError={isNew ? null : parseRunErrorKey(search.get(RUN_ERROR_PARAM))}
      />
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>{content}</div>
    </AppShell>
  );
}
