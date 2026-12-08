/* EvalMetricTiles — Recall / Precision / Citation accuracy / Traces passed of the
   latest finished set run, each with its signed change in points vs the previous
   one (AC-34). A metric without a value reads "—" and carries no delta (AC-32). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalSetRun } from "@devdigest/shared";
import { formatMetric, pointsDelta, type EvalMetricKey } from "@/lib/eval-metrics";
import { s } from "./styles";

const METRIC_TILES: readonly { key: EvalMetricKey; labelKey: string; color: string }[] = [
  { key: "recall", labelKey: "tiles.recall", color: "var(--accent)" },
  { key: "precision", labelKey: "tiles.precision", color: "var(--ok)" },
  { key: "citation_accuracy", labelKey: "tiles.citationAccuracy", color: "var(--warn)" },
];

function Delta({ points }: { points: number | null }) {
  const t = useTranslations("eval");
  if (points === null) return null;
  if (points === 0) {
    return (
      <span style={s.delta("var(--text-muted)")} aria-label={t("tiles.deltaSame")}>
        {t("tiles.deltaLabel", { points: 0 })}
      </span>
    );
  }
  const up = points > 0;
  const abs = Math.abs(points);
  return (
    <span
      style={s.delta(up ? "var(--ok)" : "var(--crit)")}
      aria-label={t(up ? "tiles.deltaUp" : "tiles.deltaDown", { points: abs })}
    >
      <span aria-hidden>{up ? "▲" : "▼"}</span>
      {t("tiles.deltaLabel", { points: abs })}
    </span>
  );
}

export function EvalMetricTiles({
  latest,
  previous,
}: {
  latest: EvalSetRun | null;
  previous: EvalSetRun | null;
}) {
  const t = useTranslations("eval");
  return (
    <div style={s.grid}>
      {METRIC_TILES.map(({ key, labelKey, color }) => (
        <div key={key} style={s.tile}>
          <div style={s.label}>{t(labelKey)}</div>
          <div style={s.valueRow}>
            <span style={s.value(color)}>{formatMetric(latest?.[key])}</span>
            <Delta points={pointsDelta(latest, previous, key)} />
          </div>
        </div>
      ))}
      <div style={s.tile}>
        <div style={s.label}>{t("tiles.tracesPassed")}</div>
        <div style={s.valueRow}>
          <span style={s.value("var(--text-primary)")}>
            {latest && latest.passed != null ? `${latest.passed}/${latest.cases_total}` : t("tiles.noValue")}
          </span>
        </div>
      </div>
    </div>
  );
}
