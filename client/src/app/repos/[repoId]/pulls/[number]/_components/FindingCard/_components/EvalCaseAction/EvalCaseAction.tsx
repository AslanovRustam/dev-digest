/* EvalCaseAction — "Turn into eval case" on an expanded finding (L06).
   Needs a decided finding (accepted or dismissed). Once the finding has a case
   the button becomes a link to it; the links come from the review's case list. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCreateCaseFromFinding, useReviewEvalCases } from "@/lib/hooks/evals";
import { s } from "./styles";

export function EvalCaseAction({ finding }: { finding: FindingRecord }) {
  const t = useTranslations("eval");
  const linksQ = useReviewEvalCases(finding.review_id);
  const create = useCreateCaseFromFinding(finding.review_id);

  const link = linksQ.data?.find((l) => l.finding_id === finding.id);
  if (link) {
    return (
      <Link href={`/agents/${link.agent_id}/evals/${link.case_id}`} style={s.link}>
        {t("findingAction.open")}
      </Link>
    );
  }

  const decided = !!finding.accepted_at || !!finding.dismissed_at;
  if (!decided) {
    return (
      <>
        <Button kind="ghost" size="sm" icon="FlaskConical" disabled>
          {t("findingAction.turnInto")}
        </Button>
        <span style={s.hint}>{t("findingAction.decideFirst")}</span>
      </>
    );
  }

  // 409 refreshes the links (the case exists) and so needs no message of its own.
  // The server's text is never shown: every message comes from the catalog.
  const err = create.error;
  const message =
    err instanceof ApiError && err.status === 422
      ? t("findingAction.unavailable")
      : err instanceof ApiError && err.status === 409
        ? null
        : err
          ? t("findingAction.failed")
          : null;

  return (
    <>
      <Button
        kind="ghost"
        size="sm"
        icon="FlaskConical"
        loading={create.isPending}
        onClick={() => create.mutate(finding.id)}
      >
        {create.isPending ? t("findingAction.creating") : t("findingAction.turnInto")}
      </Button>
      {message && (
        <span role="alert" style={s.error}>
          {message}
        </span>
      )}
    </>
  );
}
