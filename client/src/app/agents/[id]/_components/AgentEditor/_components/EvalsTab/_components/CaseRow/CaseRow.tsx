/* CaseRow — one eval case in the Evals tab: name, kind, severity · category,
   last result and "expected N findings, got M", with Run / Edit / Delete. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, IconBtn } from "@devdigest/ui";
import type { EvalCaseListItem } from "@devdigest/shared";
import { RunStatusLabel } from "@/components/evals/RunStatusLabel";
import { caseStatus, severityCategory } from "../../helpers";
import { s } from "./styles";

export function CaseRow({
  item,
  editHref,
  running,
  runDisabled,
  onRun,
  onDelete,
}: {
  item: EvalCaseListItem;
  editHref: string;
  /** This case is running right now. */
  running: boolean;
  /** A set run or another case run is in flight (AC-20). */
  runDisabled: boolean;
  onRun: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  const last = item.last_result;
  const sevCat = severityCategory(item);
  const runLabel = t("evalsTab.run", { name: item.name });
  const editLabel = t("evalsTab.edit", { name: item.name });
  return (
    <li style={s.row}>
      <div style={s.main}>
        <div className="mono" style={s.name}>
          {item.name}
        </div>
        <div style={s.sub}>
          <RunStatusLabel status={caseStatus(item)} />
          {last && (
            <span>
              {t("evalsTab.expectedGot", { expected: last.expected_count, actual: last.actual_count })}
            </span>
          )}
        </div>
      </div>
      <Badge mono style={s.badge}>
        {t(`evalsTab.kind.${item.kind}`)}
      </Badge>
      {sevCat && (
        <Badge mono style={s.badge}>
          {sevCat}
        </Badge>
      )}
      <div style={s.actions}>
        <Button
          kind="ghost"
          size="sm"
          icon="Play"
          aria-label={runLabel}
          title={runLabel}
          loading={running}
          disabled={runDisabled}
          onClick={onRun}
        />
        <Link href={editHref} aria-label={editLabel} title={editLabel} style={s.iconLink}>
          <Icon.Edit size={15} aria-hidden />
        </Link>
        <IconBtn icon="Trash" label={t("evalsTab.delete", { name: item.name })} onClick={onDelete} danger />
      </div>
    </li>
  );
}
