/* CompareView — two set runs of an agent, older → newer: metric and cost deltas, the
   system-prompt line diff, model / skill-version changes and how many eval cases
   differ (AC-39, AC-40). The prompt is shown as plain text, never as Markdown (AC-45). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import { caseSetDiff, formatMetric } from "@/lib/eval-metrics";
import { formatCost, formatCostDelta } from "@/app/eval/eval-format";
import { useEvalSetRun } from "@/lib/hooks/evals";
import { costChange, diffLines, metricRows, signedPoints, skillChanges, type SkillChange } from "./helpers";
import { isNotFound } from "../../helpers";
import { s } from "./styles";

const METRIC_LOOK = {
  recall: { labelKey: "tiles.recall", color: "var(--accent)" },
  precision: { labelKey: "tiles.precision", color: "var(--ok)" },
  citation_accuracy: { labelKey: "tiles.citationAccuracy", color: "var(--warn)" },
} as const;

const MARKER = { same: " ", add: "+", del: "-" } as const;

function PointsDelta({ points }: { points: number | null }) {
  const t = useTranslations("eval");
  if (points === null) return null;
  const color = points > 0 ? "var(--ok)" : points < 0 ? "var(--crit)" : "var(--text-muted)";
  return (
    <span style={s.delta(color)}>
      <span aria-hidden>{points > 0 ? "▲ " : points < 0 ? "▼ " : ""}</span>
      {t("tiles.deltaLabel", { points: signedPoints(points) })}
    </span>
  );
}

function skillChangeText(t: ReturnType<typeof useTranslations>, c: SkillChange): string {
  if (c.kind === "added") return t("compare.skillAdded", { name: c.name });
  if (c.kind === "removed") return t("compare.skillRemoved", { name: c.name });
  return t("compare.skillChange", { name: c.name, from: t("version", { n: c.from }), to: t("version", { n: c.to }) });
}

export function CompareView({
  agentId,
  olderId,
  newerId,
  onClose,
}: {
  agentId: string;
  olderId: string;
  newerId: string;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const olderQ = useEvalSetRun(olderId);
  const newerQ = useEvalSetRun(newerId);
  const older = olderQ.data;
  const newer = newerQ.data;

  const lines = React.useMemo(
    () => (older && newer ? diffLines(older.system_prompt, newer.system_prompt) : []),
    [older, newer],
  );

  const footer = (
    <Button kind="secondary" onClick={onClose}>
      {t("compare.close")}
    </Button>
  );

  if (!older || !newer) {
    const failed = olderQ.isError || newerQ.isError;
    const missing = isNotFound(olderQ.error) || isNotFound(newerQ.error);
    return (
      <Modal
        width={880}
        title={t("compare.title", { older: t("compare.pending"), newer: t("compare.pending") })}
        onClose={onClose}
        footer={footer}
      >
        {missing ? (
          <div role="alert" style={s.notFound}>
            <p style={s.notFoundTitle}>{t("page.notFoundTitle")}</p>
            <p style={s.notFoundBody}>{t("compare.notFoundBody")}</p>
            <Link href={`/eval/agents/${agentId}`} style={s.backLink} onClick={onClose}>
              {t("compare.backToAgent")}
            </Link>
          </div>
        ) : failed ? (
          <ErrorState
            body={t("compare.loadError")}
            onRetry={() => {
              void olderQ.refetch();
              void newerQ.refetch();
            }}
          />
        ) : (
          <div style={s.skeletons} aria-busy="true" aria-label={t("compare.loading")}>
            <Skeleton height={80} />
            <Skeleton height={160} />
          </div>
        )}
      </Modal>
    );
  }

  const rows = metricRows(older, newer);
  const cost = costChange(older, newer);
  const skills = skillChanges(older, newer);
  const differing = caseSetDiff(older.results, newer.results);
  const modelChanged = older.model !== newer.model || older.provider !== newer.provider;
  const promptSame = older.system_prompt === newer.system_prompt;

  return (
    <Modal
      width={880}
      title={t("compare.title", { older: older.agent_version, newer: newer.agent_version })}
      subtitle={t("compare.subtitle")}
      onClose={onClose}
      footer={footer}
    >
      <div style={s.body}>
        <div style={s.tiles}>
          {rows.map((row) => (
            <div key={row.key} style={s.tile}>
              <div style={s.tileLabel}>{t(METRIC_LOOK[row.key].labelKey)}</div>
              <div style={s.tileValues}>
                <span style={s.from}>{formatMetric(row.from)}</span>
                <span aria-hidden>→</span>
                <span style={{ ...s.to, color: METRIC_LOOK[row.key].color }}>{formatMetric(row.to)}</span>
                <PointsDelta points={row.delta} />
              </div>
            </div>
          ))}
          <div style={s.tile}>
            <div style={s.tileLabel}>{t("compare.cost")}</div>
            <div style={s.tileValues}>
              <span style={s.from}>{formatCost(older.cost_usd)}</span>
              <span aria-hidden>→</span>
              <span style={s.to}>{formatCost(newer.cost_usd)}</span>
              {cost !== null && <span style={s.delta("var(--text-secondary)")}>{formatCostDelta(cost)}</span>}
            </div>
          </div>
        </div>

        {(modelChanged || skills.length > 0 || differing > 0) && (
          <div style={s.changes}>
            {modelChanged && (
              <span>
                {t("compare.modelChanged", { from: older.model, to: newer.model })}
              </span>
            )}
            {skills.length > 0 && (
              <span>
                {t("compare.skillsChanged", { changes: skills.map((c) => skillChangeText(t, c)).join(", ") })}
              </span>
            )}
            {differing > 0 && <span>{t("compare.caseSetChanged", { count: differing })}</span>}
          </div>
        )}

        <div>
          <div style={s.tileLabel}>{t("compare.promptDiff")}</div>
          {promptSame ? (
            <p style={s.same}>{t("compare.promptSame")}</p>
          ) : (
            <>
              <div style={s.legend}>
                <span>
                  <span style={s.swatch("var(--crit)")} aria-hidden />
                  {t("compare.legendOld", { version: t("version", { n: older.agent_version }) })}
                </span>
                <span>
                  <span style={s.swatch("var(--ok)")} aria-hidden />
                  {t("compare.legendNew", { version: t("version", { n: newer.agent_version }) })}
                </span>
              </div>
              <pre style={s.diff}>
                {lines.map((l, i) => (
                  <div key={i} style={s.line(l.kind)}>
                    <span style={s.marker} aria-hidden>
                      {MARKER[l.kind]}
                    </span>
                    {l.kind !== "same" && (
                      <span style={s.srOnly}>{t(l.kind === "add" ? "compare.lineAdded" : "compare.lineRemoved")}: </span>
                    )}
                    {l.text}
                  </div>
                ))}
              </pre>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
