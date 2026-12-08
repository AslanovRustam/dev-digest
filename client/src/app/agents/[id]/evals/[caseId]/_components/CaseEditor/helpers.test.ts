import { describe, it, expect } from "vitest";
import type { EvalCaseView } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  FINDING_SKELETON,
  appendSkeleton,
  buildBody,
  diffFiles,
  draftFromCase,
  emptyDraft,
  isDirty,
  parseExpectations,
  parseRunErrorKey,
  requestErrorKey,
  resultView,
  runErrorKey,
  savedCasePath,
} from "./helpers";

const EXPECTED = JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 12 }]);

const SAVED: EvalCaseView = {
  id: "c1",
  agent_id: "ag1",
  name: "stripe-key-leak",
  kind: "must_find",
  input_diff: "--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1 @@\n+key",
  pr_title: null,
  pr_body: null,
  expectations: [{ kind: "must_find", file: "src/config.ts", start_line: 12 }],
  files: ["src/config.ts"],
  revision: 1,
  created_at: "2026-12-05T10:00:00Z",
  updated_at: "2026-12-05T10:00:00Z",
};

describe("parseExpectations", () => {
  it("accepts a non-empty list of entries with kind and file (AC-13)", () => {
    expect(parseExpectations(EXPECTED)).toEqual([{ kind: "must_find", file: "src/config.ts", start_line: 12 }]);
  });

  it("rejects broken JSON, an empty list, a non-list and an entry without kind or file", () => {
    for (const bad of [
      "",
      "[",
      "[]",
      "{}",
      '[{"file":"a.ts"}]',
      '[{"kind":"must_find"}]',
      '[{"kind":"nope","file":"a.ts"}]',
      '[{"kind":"must_find","file":"a.ts","start_line":5,"end_line":2}]',
      '[{"kind":"must_find","file":""}]',
      '[{"kind":"must_find","file":"a.ts","start_line":0}]',
      '[{"kind":"must_find","file":"a.ts","start_line":1.5}]',
      '[{"kind":"must_find","file":"a.ts","severity":"HIGH"}]',
      '[{"kind":"must_find","file":"a.ts","category":"docs"}]',
      '[{"kind":"must_find","file":"a.ts","title":7}]',
      "[null]",
    ]) {
      expect(parseExpectations(bad), bad).toBeNull();
    }
  });

  it("keeps the contract's optional fields and drops unknown keys", () => {
    const text = JSON.stringify([
      { kind: "must_not_flag", file: "b.ts", start_line: 2, end_line: 4, severity: "WARNING", category: "security", title: "t", extra: 1 },
    ]);
    expect(parseExpectations(text)).toEqual([
      { kind: "must_not_flag", file: "b.ts", start_line: 2, end_line: 4, severity: "WARNING", category: "security", title: "t" },
    ]);
  });
});

describe("buildBody", () => {
  it("needs a name, a diff and valid expectations; omits blank PR meta", () => {
    const ok = { ...emptyDraft(), name: " leak ", inputDiff: "+x", expected: EXPECTED };
    expect(buildBody(ok)).toEqual({
      name: "leak",
      input_diff: "+x",
      expectations: [{ kind: "must_find", file: "src/config.ts", start_line: 12 }],
    });
    expect(buildBody({ ...ok, prTitle: "T", prBody: "B" })).toMatchObject({ pr_title: "T", pr_body: "B" });
    expect(buildBody({ ...ok, name: "  " })).toBeNull();
    expect(buildBody({ ...ok, inputDiff: "" })).toBeNull();
    expect(buildBody({ ...ok, expected: "[" })).toBeNull();
  });
});

describe("isDirty", () => {
  it("ignores JSON formatting and flags a real edit", () => {
    const draft = draftFromCase(SAVED);
    expect(isDirty({ ...draft, expected: EXPECTED }, SAVED)).toBe(false);
    expect(isDirty({ ...draft, name: "other" }, SAVED)).toBe(true);
    expect(isDirty({ ...draft, expected: "[" }, SAVED)).toBe(true);
  });
});

describe("appendSkeleton", () => {
  it("starts a list, appends to one, and leaves unparseable text alone (AC-14)", () => {
    expect(JSON.parse(appendSkeleton(""))).toEqual([FINDING_SKELETON]);
    expect(JSON.parse(appendSkeleton(EXPECTED))).toHaveLength(2);
    expect(appendSkeleton("[oops")).toBe("[oops");
  });
});

describe("diffFiles", () => {
  it("lists each path once, takes the old path for a deletion, ignores removed lines that look like headers (AC-16)", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,2 +1,1 @@",
      "--- not a header",
      " keep",
      "--- a/gone.ts",
      "+++ /dev/null",
      "--- a/a.ts",
      "+++ b/a.ts",
    ].join("\n");
    expect(diffFiles(diff)).toEqual(["a.ts", "gone.ts"]);
    expect(diffFiles("")).toEqual([]);
  });
});

describe("resultView / requestErrorText", () => {
  it("prefers this session's run over the stored result", () => {
    const stored = { status: "fail", expected_count: 2, actual_count: 0, ran_at: "x", source: "single" } as const;
    expect(resultView(undefined, stored)).toEqual({ status: "fail", expected: 2, actual: 0 });
    expect(resultView(undefined, null)).toBeNull();
    const run = { status: "pass", expected_count: 1, actual_count: 1, findings: [], duration_ms: 1800, cost_usd: 0.02 } as const;
    expect(resultView({ ...run, findings: [] }, stored)).toMatchObject({ status: "pass", durationMs: 1800, costUsd: 0.02 });
  });

  it("maps a failure to a catalog key by code and status, never to the server's text", () => {
    expect(requestErrorKey(new ApiError("x", 409, "eval_run_in_progress"))).toBe("runInProgress");
    expect(requestErrorKey(new ApiError("x", 422, "provider_not_configured"))).toBe("providerMissing");
    expect(requestErrorKey(new ApiError("name taken", 422, "validation_error"))).toBe("rejected");
    expect(requestErrorKey(new ApiError("exists", 409))).toBe("rejected");
    expect(requestErrorKey(new ApiError("gone", 404, "not_found"))).toBe("caseDeleted");
    expect(requestErrorKey(new ApiError("Agent not found", 404, "not_found"), "agent")).toBeNull();
    expect(requestErrorKey(new ApiError("boom", 500))).toBeNull();
    expect(requestErrorKey(new Error("x"))).toBeNull();
  });

  it("carries a failed run in the query and accepts only known keys back (R-41)", () => {
    expect(runErrorKey(new ApiError("x", 409, "eval_run_in_progress"))).toBe("runInProgress");
    expect(runErrorKey(new ApiError("boom", 500))).toBe("runFailed");
    expect(savedCasePath("ag1", "c9", null)).toBe("/agents/ag1/evals/c9");
    expect(savedCasePath("ag1", "c9", "runFailed")).toBe("/agents/ag1/evals/c9?runError=runFailed");
    expect(parseRunErrorKey("rejected")).toBe("rejected");
    expect(parseRunErrorKey("caseDeleted")).toBe("caseDeleted");
    expect(parseRunErrorKey("<b>x</b>")).toBeNull();
    expect(parseRunErrorKey(null)).toBeNull();
  });
});
