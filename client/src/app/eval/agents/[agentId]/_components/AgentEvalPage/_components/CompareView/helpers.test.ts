import { describe, it, expect } from "vitest";
import type { EvalSetRun } from "@devdigest/shared";
import { costChange, diffLines, metricRows, orderRuns, signedPoints, skillChanges } from "./helpers";

const run = (over: Partial<EvalSetRun>): EvalSetRun => ({
  id: "r",
  agent_id: "a",
  agent_name: "A",
  agent_version: 1,
  provider: "openai",
  model: "gpt-4.1",
  skill_versions: [],
  status: "completed",
  started_at: "2026-12-05T10:00:00Z",
  cases_done: 1,
  cases_total: 1,
  recall: 0.78,
  precision: 0.93,
  citation_accuracy: 0.94,
  passed: 1,
  cost_usd: 0.21,
  ...over,
});

describe("diffLines", () => {
  it("marks added, removed and unchanged lines in order", () => {
    const out = diffLines("a\nb\nc\nd", "a\nc\nd\ne");
    expect(out).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "same", text: "c" },
      { kind: "same", text: "d" },
      { kind: "add", text: "e" },
    ]);
  });

  it("handles a replaced line, identical text and an empty side", () => {
    expect(diffLines("x\ny\nz", "x\nY\nz").map((l) => l.kind)).toEqual(["same", "del", "add", "same"]);
    expect(diffLines("same", "same")).toEqual([{ kind: "same", text: "same" }]);
    expect(diffLines("", "a").map((l) => l.kind)).toEqual(["del", "add"]); // "" is one empty line
  });

  it("keeps the text verbatim (no Markdown / HTML interpretation)", () => {
    const out = diffLines("<b>old</b>", "**new** <script>x</script>");
    expect(out).toEqual([
      { kind: "del", text: "<b>old</b>" },
      { kind: "add", text: "**new** <script>x</script>" },
    ]);
  });

  it("falls back to removed + added for huge middles instead of building the LCS table", () => {
    const a = Array.from({ length: 1500 }, (_, i) => `a${i}`).join("\n");
    const b = Array.from({ length: 1500 }, (_, i) => `b${i}`).join("\n");
    const out = diffLines(a, b);
    expect(out).toHaveLength(3000);
    expect(out.filter((l) => l.kind === "del")).toHaveLength(1500);
  });
});

describe("compare rows", () => {
  it("gives signed point deltas newer minus older, and null when a side has no value", () => {
    const older = run({ recall: 0.78, precision: 0.93, citation_accuracy: null });
    const newer = run({ recall: 0.82, precision: 0.91, citation_accuracy: 0.95 });
    const rows = metricRows(older, newer);
    expect(rows.map((r) => r.delta)).toEqual([4, -2, null]);
    expect(costChange(run({ cost_usd: 0.21 }), run({ cost_usd: 0.23 }))).toBeCloseTo(0.02);
    expect(costChange(run({ cost_usd: null }), run({}))).toBeNull();
    expect([signedPoints(4), signedPoints(-2), signedPoints(0)]).toEqual(["+4", "-2", "0"]);
  });

  it("orders two runs older → newer", () => {
    const a = run({ id: "a", started_at: "2026-12-05T10:00:00Z" });
    const b = run({ id: "b", started_at: "2026-12-01T10:00:00Z" });
    expect(orderRuns(a, b).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("lists skills that changed version, were added or removed", () => {
    const older = run({ skill_versions: [{ skill_id: "1", name: "owasp", version: 1 }, { skill_id: "2", name: "perf", version: 2 }] });
    const newer = run({ skill_versions: [{ skill_id: "1", name: "owasp", version: 2 }, { skill_id: "3", name: "tests", version: 1 }] });
    expect(skillChanges(older, newer)).toEqual([
      { kind: "changed", name: "owasp", from: 1, to: 2 },
      { kind: "added", name: "tests", to: 1 },
      { kind: "removed", name: "perf", from: 2 },
    ]);
  });
});
