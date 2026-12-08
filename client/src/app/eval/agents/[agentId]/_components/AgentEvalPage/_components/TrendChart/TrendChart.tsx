/* TrendChart — recall / precision / citation accuracy of the last finished runs,
   oldest → newest. Runs missing a metric are left out, never drawn as 0. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { LineChart, SectionLabel } from "@devdigest/ui";
import type { EvalSetRun } from "@devdigest/shared";
import { plottableRuns } from "@/app/eval/eval-series";
import { s } from "./styles";

const SERIES = [
  { key: "recall", nameKey: "dashboard.legend.recall", color: "var(--accent)" },
  { key: "precision", nameKey: "dashboard.legend.precision", color: "var(--ok)" },
  { key: "citation_accuracy", nameKey: "dashboard.legend.citation", color: "var(--warn)" },
] as const;

export function TrendChart({ runs }: { runs: readonly EvalSetRun[] }) {
  const t = useTranslations("eval");
  const points = plottableRuns(runs);

  return (
    <section style={s.card}>
      <SectionLabel
        icon="Activity"
        right={
          <div style={s.legend}>
            {SERIES.map((x) => (
              <span key={x.key} style={s.legendItem}>
                <span style={s.swatch(x.color)} aria-hidden />
                {t(x.nameKey)}
              </span>
            ))}
          </div>
        }
      >
        {t("agentPage.trendHeading")}
      </SectionLabel>
      {points.length < 2 ? (
        <p style={s.empty}>{t("agentPage.trendEmpty")}</p>
      ) : (
        <div role="img" aria-label={t("agentPage.trendLabel")}>
          <LineChart
            w={1400}
            h={220}
            yMin={0}
            yMax={1}
            series={SERIES.map((x) => ({
              name: t(x.nameKey),
              color: x.color,
              data: points.map((r) => r[x.key] as number),
            }))}
          />
        </div>
      )}
    </section>
  );
}
