/* RegressionBanner — "Precision dipped 2pts on v7": shown when a metric of the
   latest finished set run is ≥ 1 point below the previous one (AC-41). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { EvalSetRun } from "@devdigest/shared";
import { regression } from "@/lib/eval-metrics";
import { s } from "./styles";

export function RegressionBanner({
  latest,
  previous,
}: {
  latest: EvalSetRun | null;
  previous: EvalSetRun | null;
}) {
  const t = useTranslations("eval");
  const dip = regression(latest, previous);
  if (!latest || !dip) return null;
  return (
    <div role="status" style={s.banner}>
      <Icon.TrendingDown size={16} aria-hidden />
      {t("banner.regression", {
        metric: t(`metricNames.${dip.metric}`),
        points: dip.points,
        version: latest.agent_version,
      })}
    </div>
  );
}
