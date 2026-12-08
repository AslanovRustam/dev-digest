/* MetricBar — a 0..1 metric as a thin bar plus its percentage ("82%"); "—" and an
   empty bar when the run has no value for it (AC-32). The text carries the value,
   the bar is decoration. */
"use client";

import React from "react";
import { ProgressBar } from "@devdigest/ui";
import { formatMetric } from "@/lib/eval-metrics";
import { s } from "./styles";

export function MetricBar({ value, color }: { value: number | null | undefined; color: string }) {
  const known = value != null && Number.isFinite(value);
  return (
    <div style={s.wrap}>
      <div style={s.bar} aria-hidden>
        <ProgressBar value={known ? value * 100 : 0} color={color} height={6} />
      </div>
      <span style={s.text}>{formatMetric(value)}</span>
    </div>
  );
}
