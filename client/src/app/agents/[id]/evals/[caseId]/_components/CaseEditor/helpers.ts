/* Pure helpers for the eval case editor: draft <-> API body, the expected-output
   JSON, the Files tab and the shape of the last-run panel. */
import type {
  EvalExpectation,
  EvalCaseBody,
  EvalCaseLastResult,
  EvalCaseResultStatus,
  EvalCaseRunResult,
  EvalCaseView,
} from "@devdigest/shared";
import { ApiError } from "@/lib/api";

/** What the user is typing — every field is a string so inputs stay controlled. */
export interface CaseDraft {
  name: string;
  inputDiff: string;
  prTitle: string;
  prBody: string;
  /** The expected output as typed: a JSON list of expectations. */
  expected: string;
}

/** The entry "Finding skeleton" appends. `file` stays empty until the user names one. */
export const FINDING_SKELETON: EvalExpectation = {
  kind: "must_find",
  file: "",
  severity: "WARNING",
  category: "bug",
  title: "",
};

export function emptyDraft(): CaseDraft {
  return { name: "", inputDiff: "", prTitle: "", prBody: "", expected: "" };
}

export function draftFromCase(c: EvalCaseView): CaseDraft {
  return {
    name: c.name,
    inputDiff: c.input_diff,
    prTitle: c.pr_title ?? "",
    prBody: c.pr_body ?? "",
    expected: JSON.stringify(c.expectations, null, 2),
  };
}

/**
 * The expected output as a list of expectations, or null when it is not valid JSON, not a
 * non-empty list, or an entry lacks `kind` / `file` (AC-13). Unknown keys are dropped.
 */
export function parseExpectations(text: string): EvalExpectation[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: EvalExpectation[] = [];
  for (const item of raw) {
    const parsed = toExpectation(item);
    if (!parsed) return null;
    out.push(parsed);
  }
  return out;
}

// The client imports `@devdigest/shared` type-only: a value import breaks `next build`
// (client/INSIGHTS.md, 2026-09-30). These lists mirror the contract's enums; `satisfies`
// fails the typecheck if the contract drops a value.
const KINDS = ["must_find", "must_not_flag"] as const satisfies readonly EvalExpectation["kind"][];
const SEVERITIES = ["CRITICAL", "WARNING", "SUGGESTION"] as const satisfies readonly NonNullable<
  EvalExpectation["severity"]
>[];
const CATEGORIES = ["bug", "security", "perf", "style", "test"] as const satisfies readonly NonNullable<
  EvalExpectation["category"]
>[];

const isLine = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** One expectation checked by the contract's rules (`EvalExpectation`); unknown keys are dropped. */
function toExpectation(item: unknown): EvalExpectation | null {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
  const e = item as Record<string, unknown>;
  if (!oneOf(KINDS, e.kind) || typeof e.file !== "string" || e.file.length === 0) return null;
  if (e.start_line !== undefined && !isLine(e.start_line)) return null;
  if (e.end_line !== undefined && !isLine(e.end_line)) return null;
  if (isLine(e.start_line) && isLine(e.end_line) && e.end_line < e.start_line) return null;
  if (e.severity !== undefined && !oneOf(SEVERITIES, e.severity)) return null;
  if (e.category !== undefined && !oneOf(CATEGORIES, e.category)) return null;
  if (e.title !== undefined && typeof e.title !== "string") return null;
  return {
    kind: e.kind,
    file: e.file,
    ...(e.start_line !== undefined ? { start_line: e.start_line as number } : {}),
    ...(e.end_line !== undefined ? { end_line: e.end_line as number } : {}),
    ...(e.severity !== undefined ? { severity: e.severity as EvalExpectation["severity"] } : {}),
    ...(e.category !== undefined ? { category: e.category as EvalExpectation["category"] } : {}),
    ...(e.title !== undefined ? { title: e.title as string } : {}),
  };
}

/** The request body for a draft, or null while the draft cannot be saved (Save disabled). */
export function buildBody(d: CaseDraft): EvalCaseBody | null {
  const name = d.name.trim();
  const expectations = parseExpectations(d.expected);
  if (!name || name.length > 200 || !d.inputDiff.trim() || !expectations) return null;
  return {
    name,
    input_diff: d.inputDiff,
    ...(d.prTitle.trim() ? { pr_title: d.prTitle.trim() } : {}),
    ...(d.prBody.trim() ? { pr_body: d.prBody } : {}),
    expectations,
  };
}

/** Whether the draft differs from the saved case (formatting of the JSON does not count). */
export function isDirty(d: CaseDraft, saved: EvalCaseView): boolean {
  const now = buildBody(d);
  const was = buildBody(draftFromCase(saved));
  return !now || !was || JSON.stringify(now) !== JSON.stringify(was);
}

/** "Finding skeleton": append a must_find template; text that is not a JSON list is left alone. */
export function appendSkeleton(text: string): string {
  if (!text.trim()) return JSON.stringify([FINDING_SKELETON], null, 2);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return text;
  }
  if (!Array.isArray(raw)) return text;
  return JSON.stringify([...raw, FINDING_SKELETON], null, 2);
}

/** File paths named by the diff's `---` / `+++` header pairs, in order, without repeats (AC-16). */
export function diffFiles(diff: string): string[] {
  const files: string[] = [];
  const clean = (p: string) => p.split("\t")[0]!.trim().replace(/^[ab]\//, "");
  const lines = diff.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    const prev = lines[i - 1]!;
    if (!line.startsWith("+++ ") || !prev.startsWith("--- ")) continue;
    let path = clean(line.slice(4));
    if (path === "/dev/null") path = clean(prev.slice(4));
    if (path && path !== "/dev/null" && !files.includes(path)) files.push(path);
  }
  return files;
}

/** What the last-run panel shows. Duration and cost exist only for a run made in this session. */
export interface CaseResultView {
  status: EvalCaseResultStatus;
  expected: number;
  actual: number;
  durationMs?: number;
  costUsd?: number | null;
}

/** A run made in this session wins over the result stored on the case. */
export function resultView(
  run: EvalCaseRunResult | undefined,
  stored: EvalCaseLastResult | null | undefined,
): CaseResultView | null {
  if (run) {
    return {
      status: run.status,
      expected: run.expected_count,
      actual: run.actual_count,
      durationMs: run.duration_ms,
      costUsd: run.cost_usd,
    };
  }
  if (stored) return { status: stored.status, expected: stored.expected_count, actual: stored.actual_count };
  return null;
}

/** Every `caseEditor.errors.*` catalog key — the one list the type and the URL check derive from. */
const REQUEST_ERROR_KEYS = ["runInProgress", "providerMissing", "rejected", "caseDeleted"] as const;
export type RequestErrorKey = (typeof REQUEST_ERROR_KEYS)[number];

/** Catalog key (`caseEditor.errors.*`) for a known failure; null means "use the caller's fallback".
    The server's own text is never rendered (NFR-7). A 404 means "case deleted" only when the
    request addressed an existing case (`target: "case"`); creating one addresses the agent. */
export function requestErrorKey(err: unknown, target: "case" | "agent" = "case"): RequestErrorKey | null {
  if (!(err instanceof ApiError)) return null;
  if (err.code === "eval_run_in_progress") return "runInProgress";
  if (err.code === "provider_not_configured") return "providerMissing";
  if (err.status === 404) return target === "case" ? "caseDeleted" : null;
  if (err.status === 409 || err.status === 422) return "rejected";
  return null;
}

/** A failed run as a catalog key; `runFailed` is the fallback. It rides the `?runError=` query
    param when a new case moves to its own URL, so the notice survives the remount. */
const RUN_ERROR_KEYS = [...REQUEST_ERROR_KEYS, "runFailed"] as const;
export type RunErrorKey = (typeof RUN_ERROR_KEYS)[number];

export const RUN_ERROR_PARAM = "runError";

export const runErrorKey = (err: unknown): RunErrorKey => requestErrorKey(err) ?? "runFailed";

/** The query param is user-editable: only a known key is shown, anything else is dropped. */
export function parseRunErrorKey(value: string | null | undefined): RunErrorKey | null {
  return RUN_ERROR_KEYS.find((k) => k === value) ?? null;
}

/** Path a new case moves to after it was saved; a failed run is carried in the query. */
export function savedCasePath(agentId: string, caseId: string, failedRun: RunErrorKey | null): string {
  const base = `/agents/${agentId}/evals/${caseId}`;
  return failedRun ? `${base}?${RUN_ERROR_PARAM}=${failedRun}` : base;
}
