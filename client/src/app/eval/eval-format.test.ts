import { describe, it, expect } from "vitest";
import { formatCost, formatCostDelta, formatDuration, formatRanAt } from "./eval-format";
import { finishedChronological, metricSeries, newestRuns, plottableRuns } from "./eval-series";
import type { EvalSetRun } from "@devdigest/shared";

describe("eval-format", () => {
  it("formats time, cost and duration, with — for a missing value", () => {
    expect(formatRanAt(new Date(2026, 4, 9, 9, 4).toISOString())).toBe("2026-05-09 09:04");
    expect(formatRanAt(null)).toBe("—");
    expect(formatRanAt("not a date")).toBe("—");
    expect(formatCost(0.2312)).toBe("$0.23");
    expect(formatCost(null)).toBe("—");
    expect(formatCostDelta(0.02)).toBe("+$0.02");
    expect(formatCostDelta(-0.02)).toBe("-$0.02");
    expect(formatCostDelta(0.001)).toBe("$0.00");
    expect(formatDuration(12_340)).toBe("12.3s");
    expect(formatDuration(undefined)).toBe("—");
  });
});

describe("eval-series", () => {
  const run = (id: string, day: number, over: Partial<EvalSetRun> = {}) =>
    ({
      id,
      status: "completed",
      started_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
      recall: 0.5,
      precision: 0.6,
      citation_accuracy: 0.7,
      ...over,
    }) as EvalSetRun;

  it("keeps finished runs oldest first, drops null metrics, caps at the limit", () => {
    const runs = [run("c", 3), run("a", 1), run("run", 4, { status: "running" }), run("b", 2, { recall: null })];
    expect(finishedChronological(runs).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(finishedChronological(runs, 2).map((r) => r.id)).toEqual(["b", "c"]);
    expect(metricSeries(runs, "recall")).toEqual([0.5, 0.5]);
    expect(plottableRuns(runs).map((r) => r.id)).toEqual(["a", "c"]);
    expect(newestRuns(runs, 2).map((r) => r.id)).toEqual(["run", "c"]);
  });
});
