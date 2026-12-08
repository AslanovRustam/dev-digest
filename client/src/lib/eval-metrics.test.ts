import { describe, it, expect } from "vitest";
import {
  caseSetDiff,
  formatMetric,
  latestAndPrevious,
  pointsDelta,
  regression,
} from "./eval-metrics";

type Metrics = { recall: number | null; precision: number | null; citation_accuracy: number | null };
const m = (recall: number | null, precision: number | null, citation_accuracy: number | null): Metrics => ({
  recall,
  precision,
  citation_accuracy,
});

describe("formatMetric", () => {
  it("renders a ratio as a whole percent and a missing value as an em dash", () => {
    expect(formatMetric(0.824)).toBe("82%");
    expect(formatMetric(0)).toBe("0%");
    expect(formatMetric(1)).toBe("100%");
    expect(formatMetric(null)).toBe("—");
    expect(formatMetric(undefined)).toBe("—");
    expect(formatMetric(Number.NaN)).toBe("—");
  });
});

describe("latestAndPrevious", () => {
  it("takes the two newest finished runs and skips running and failed ones", () => {
    const runs = [
      { id: "run", status: "running" as const, started_at: "2026-12-05T10:00:00Z" },
      { id: "bad", status: "failed" as const, started_at: "2026-12-05T09:00:00Z" },
      { id: "b", status: "completed_with_errors" as const, started_at: "2026-12-05T08:00:00Z" },
      { id: "a", status: "completed" as const, started_at: "2026-12-05T07:00:00Z" },
      { id: "old", status: "completed" as const, started_at: "2026-12-04T07:00:00Z" },
    ];
    const { latest, previous } = latestAndPrevious(runs);
    expect(latest?.id).toBe("b");
    expect(previous?.id).toBe("a");
  });

  it("returns nulls when there is nothing finished", () => {
    expect(latestAndPrevious([])).toEqual({ latest: null, previous: null });
    const only = [{ status: "completed" as const, started_at: "2026-12-05T07:00:00Z" }];
    expect(latestAndPrevious(only).previous).toBeNull();
  });
});

describe("pointsDelta", () => {
  it("is the whole-point change, and null when either side is a dash", () => {
    expect(pointsDelta(m(0.86, 0.9, 0.95), m(0.82, 0.91, 0.95), "recall")).toBe(4);
    expect(pointsDelta(m(0.86, 0.9, 0.95), m(0.82, 0.91, 0.95), "precision")).toBe(-1);
    expect(pointsDelta(m(0.86, 0.9, 0.95), m(0.82, 0.91, 0.95), "citation_accuracy")).toBe(0);
    expect(pointsDelta(m(0.86, null, 0.95), m(0.82, 0.91, 0.95), "precision")).toBeNull();
    expect(pointsDelta(m(0.86, 0.9, 0.95), null, "recall")).toBeNull();
  });
});

describe("regression", () => {
  it("flags a drop of at least one point and names the worst metric", () => {
    expect(regression(m(0.82, 0.89, 0.95), m(0.82, 0.91, 0.95))).toEqual({ metric: "precision", points: 2 });
    expect(regression(m(0.7, 0.89, 0.95), m(0.82, 0.91, 0.95))).toEqual({ metric: "recall", points: 12 });
  });

  it("counts exactly one point despite float noise, but not less", () => {
    expect(regression(m(0.82, 0.9, 0.95), m(0.83, 0.9, 0.95))).toEqual({ metric: "recall", points: 1 });
    expect(regression(m(0.825, 0.9, 0.95), m(0.83, 0.9, 0.95))).toBeNull();
  });

  it("ignores rises, unchanged values and metrics without a value", () => {
    expect(regression(m(0.9, 0.95, 1), m(0.82, 0.91, 0.95))).toBeNull();
    expect(regression(m(null, null, null), m(0.82, 0.91, 0.95))).toBeNull();
    expect(regression(null, null)).toBeNull();
  });
});

describe("caseSetDiff", () => {
  it("counts cases added, removed or edited between two runs", () => {
    const a = [
      { case_id: "c1", case_revision: 1 },
      { case_id: "c2", case_revision: 1 },
      { case_id: "c3", case_revision: 1 },
    ];
    const b = [
      { case_id: "c1", case_revision: 1 },
      { case_id: "c2", case_revision: 2 },
      { case_id: "c4", case_revision: 1 },
    ];
    // c2 edited, c3 removed, c4 added
    expect(caseSetDiff(a, b)).toBe(3);
    expect(caseSetDiff(a, a)).toBe(0);
  });
});
