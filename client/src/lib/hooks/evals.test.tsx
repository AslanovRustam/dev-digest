import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { EvalAgentHistory, EvalSetRun } from "@devdigest/shared";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));

import { ApiError } from "@/lib/api";
import { evalKeys, useAgentEvalCases, useAgentEvalHistory, useRunAllEvals, useRunEvalCase, useStartEvalRun } from "./evals";

const run = (id: string, status: EvalSetRun["status"]): EvalSetRun => ({
  id,
  agent_id: "a1",
  agent_name: "Security Reviewer",
  agent_version: 1,
  provider: "openai",
  model: "gpt-4.1",
  skill_versions: [],
  status,
  started_at: "2026-12-05T10:00:00Z",
  cases_done: 1,
  cases_total: 1,
});

const history = (...runs: EvalSetRun[]): EvalAgentHistory => ({
  agent_id: "a1",
  agent_name: "Security Reviewer",
  cases_total: 1,
  runs,
});

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, invalidate, wrapper };
}

const invalidatedKeys = (spy: { mock: { calls: readonly (readonly unknown[])[] } }) =>
  spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe("useAgentEvalHistory", () => {
  it("refreshes the cases and the dashboard when a run settles, including a run that was never seen running", async () => {
    get.mockResolvedValue(history(run("r1", "completed")));
    const { qc, invalidate, wrapper } = setup();
    const { result } = renderHook(() => useAgentEvalHistory("a1"), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(invalidatedKeys(invalidate)).toEqual([]);

    // A fast run: the first poll already shows it finished.
    act(() => {
      qc.setQueryData(evalKeys.history("a1"), history(run("r2", "completed"), run("r1", "completed")));
    });
    await waitFor(() => expect(invalidatedKeys(invalidate)).toContain(JSON.stringify(evalKeys.cases("a1"))));
    expect(invalidatedKeys(invalidate)).toContain(JSON.stringify(evalKeys.dashboard()));

    // A run seen running, then finished.
    invalidate.mockClear();
    act(() => {
      qc.setQueryData(evalKeys.history("a1"), history(run("r3", "running"), run("r2", "completed")));
    });
    expect(invalidatedKeys(invalidate)).toEqual([]);
    act(() => {
      qc.setQueryData(evalKeys.history("a1"), history(run("r3", "completed"), run("r2", "completed")));
    });
    await waitFor(() => expect(invalidatedKeys(invalidate)).toContain(JSON.stringify(evalKeys.cases("a1"))));
  });
});

describe("useAgentEvalCases", () => {
  it("polls while the caller says a set run is running and stops when it is not (R-42)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      get.mockResolvedValue([]);
      const { wrapper } = setup();
      const { result, rerender } = renderHook(({ running }) => useAgentEvalCases("a1", running), {
        wrapper,
        initialProps: { running: false },
      });
      await waitFor(() => expect(result.current.data).toEqual([]));
      const casesCalls = () => get.mock.calls.filter((c) => c[0] === "/agents/a1/eval-cases").length;
      const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

      // Nothing refetches the list on its own: the history cache is never consulted.
      await tick(5000);
      expect(casesCalls()).toBe(1);

      rerender({ running: true });
      await tick(2100);
      await waitFor(() => expect(casesCalls()).toBeGreaterThanOrEqual(2));

      rerender({ running: false });
      await tick(100);
      const settled = casesCalls();
      await tick(6000);
      expect(casesCalls()).toBe(settled);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("set run mutations", () => {
  it("refresh the cases list when a run is started for one agent or for all", async () => {
    post.mockResolvedValue({ id: "r1", status: "running", cases_total: 1 });
    const one = setup();
    const start = renderHook(() => useStartEvalRun("a1"), { wrapper: one.wrapper });
    await act(async () => {
      await start.result.current.mutateAsync();
    });
    expect(invalidatedKeys(one.invalidate)).toContain(JSON.stringify(evalKeys.cases("a1")));

    post.mockResolvedValue({ started: ["a1"], skipped: [] });
    const all = setup();
    const runAll = renderHook(() => useRunAllEvals(), { wrapper: all.wrapper });
    await act(async () => {
      await runAll.result.current.mutateAsync();
    });
    expect(invalidatedKeys(all.invalidate)).toContain(JSON.stringify(["eval-cases"]));
  });
});

describe("useRunEvalCase", () => {
  it("refreshes the history on a 409 (a set run is in flight) but not on other failures", async () => {
    const conflict = setup();
    post.mockRejectedValue(new ApiError("busy", 409, "eval_run_in_progress"));
    const a = renderHook(() => useRunEvalCase("a1"), { wrapper: conflict.wrapper });
    await act(async () => {
      await a.result.current.mutateAsync("c1").catch(() => undefined);
    });
    expect(invalidatedKeys(conflict.invalidate)).toContain(JSON.stringify(evalKeys.history("a1")));

    const boom = setup();
    post.mockRejectedValue(new ApiError("boom", 500));
    const b = renderHook(() => useRunEvalCase("a1"), { wrapper: boom.wrapper });
    await act(async () => {
      await b.result.current.mutateAsync("c1").catch(() => undefined);
    });
    expect(invalidatedKeys(boom.invalidate)).not.toContain(JSON.stringify(evalKeys.history("a1")));
  });
});
