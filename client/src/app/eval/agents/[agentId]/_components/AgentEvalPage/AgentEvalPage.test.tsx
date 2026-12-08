import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalAgentHistory, EvalSetRun, EvalSetRunDetail } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

type Query<T> = { data?: T; error?: unknown; isError: boolean; refetch: () => void };

const state = {
  params: { agentId: "a1" },
  history: { isError: false, refetch: vi.fn() } as Query<EvalAgentHistory>,
  startRun: { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown },
  agent: { data: { model: "gpt-5" } as { model: string } | undefined },
  details: {} as Record<string, EvalSetRunDetail>,
  detailErrors: {} as Record<string, unknown>,
};

// jsdom has no layout, so Recharts would only log size warnings; capture the series instead.
const chart = { series: [] as { name: string; data: number[] }[] };
vi.mock("@devdigest/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@devdigest/ui")>()),
  LineChart: ({ series }: { series: { name: string; data: number[] }[] }) => {
    chart.series = series;
    return <div data-testid="trend-chart" />;
  },
}));
vi.mock("next/navigation", () => ({ useParams: () => state.params }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/hooks/agents", () => ({ useAgent: () => state.agent }));
vi.mock("@/lib/hooks/evals", () => ({
  useAgentEvalHistory: () => state.history,
  useStartEvalRun: () => state.startRun,
  useEvalSetRun: (id: string) => ({
    data: state.details[id],
    error: state.detailErrors[id],
    isError: id in state.detailErrors,
    refetch: vi.fn(),
  }),
}));

import { AgentEvalPage } from "./AgentEvalPage";

const run = (over: Partial<EvalSetRun>): EvalSetRun => ({
  id: "r",
  agent_id: "a1",
  agent_name: "Security Reviewer",
  agent_version: 7,
  provider: "openai",
  model: "gpt-4.1",
  skill_versions: [{ skill_id: "s1", name: "owasp", version: 3 }],
  status: "completed",
  started_at: "2026-12-05T10:00:00Z",
  duration_ms: 12_340,
  cases_done: 20,
  cases_total: 20,
  recall: 0.82,
  precision: 0.89,
  citation_accuracy: 0.95,
  passed: 17,
  cost_usd: 0.23,
  ...over,
});

const R7 = run({ id: "r7" });
const R6 = run({ id: "r6", agent_version: 6, started_at: "2026-12-04T10:00:00Z", recall: 0.78, precision: 0.93, citation_accuracy: 0.94, passed: 16, cost_usd: 0.21, skill_versions: [] });
const R5 = run({ id: "r5", agent_version: 5, started_at: "2026-12-03T10:00:00Z", passed: 15 });
const FAILED = run({ id: "r8", agent_version: 8, status: "failed", started_at: "2026-12-05T12:00:00Z", recall: null, precision: null, citation_accuracy: null, passed: null, cost_usd: null });

const detail = (r: EvalSetRun, prompt: string, caseRev = 1): EvalSetRunDetail => ({
  ...r,
  system_prompt: prompt,
  results: [
    { case_id: "c1", case_name: "one", case_revision: caseRev, status: "pass", expected_count: 1, actual_count: 1, must_find_total: 1, must_find_hit: 1, kept: 1, noise: 0, dropped: 0 },
  ],
});

const renderPage = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <AgentEvalPage />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  state.params = { agentId: "a1" };
  state.history = { isError: false, refetch: vi.fn() };
  state.startRun = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null };
  state.agent = { data: { model: "gpt-5" } };
  state.details = {};
  state.detailErrors = {};
});
afterEach(cleanup);

describe("AgentEvalPage", () => {
  it("shows tiles, the banner and the run rows; Compare needs exactly two checked runs and opens the diff", () => {
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 20, runs: [R5, FAILED, R7, R6] };
    state.details = {
      r6: detail(R6, "Be strict.\nCite lines.", 1),
      r7: detail(R7, "Be strict.\nCite lines.\nFlag unused imports.", 2),
    };
    renderPage();

    expect(screen.getByRole("heading", { name: "Security Reviewer" })).toBeInTheDocument();
    // The header badge is the agent's current model, not the newest run's (R-36).
    expect(screen.getByText("gpt-5")).toBeInTheDocument();
    // Latest finished run is v7: precision fell 93% → 89%.
    expect(screen.getByRole("status")).toHaveTextContent("Precision dipped 4pts on v7");

    // Trend: finished runs only (the failed v8 is skipped), oldest first.
    expect(screen.getByRole("img", { name: /Metric trend/ })).toBeInTheDocument();
    expect(chart.series.map((x) => x.name)).toEqual(["Recall", "Precision", "Citation"]);
    expect(chart.series[0]!.data).toEqual([0.82, 0.78, 0.82]);

    const table = screen.getByRole("table", { name: "Recent runs" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(5); // header + 4 runs, newest first
    expect(rows[1]).toHaveTextContent("v8");
    expect(rows[1]).toHaveTextContent("Failed"); // AC-50: status, not metrics
    expect(within(rows[1]!).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(rows[2]).toHaveTextContent("v7");
    expect(rows[2]).toHaveTextContent("gpt-4.1 · skills: owasp v3"); // AC-24
    expect(rows[2]).toHaveTextContent("12.3s");
    expect(rows[2]).toHaveTextContent("$0.23");
    expect(rows[2]).toHaveTextContent("17/20");

    const compare = screen.getByRole("button", { name: "Compare" });
    expect(compare).toBeDisabled();
    const boxes = within(table).getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    fireEvent.click(boxes[0]!); // v7
    expect(compare).toBeDisabled();
    fireEvent.click(boxes[1]!); // v6
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(compare).toBeEnabled();
    fireEvent.click(boxes[2]!); // third run → no longer exactly two
    expect(compare).toBeDisabled();
    fireEvent.click(boxes[2]!);

    fireEvent.click(compare);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Compare runs · v6 → v7")).toBeInTheDocument(); // older → newer
    expect(dialog).toHaveTextContent("v6 (old)");
    expect(dialog).toHaveTextContent("v7 (new)");
    expect(dialog).toHaveTextContent("78%→82%");
    expect(dialog).toHaveTextContent("Case set changed: 1 case differs");
    expect(dialog).toHaveTextContent("Skill versions changed: owasp added");
    expect(dialog).toHaveTextContent("Flag unused imports.");
    expect(screen.queryByText(/promote/i)).not.toBeInTheDocument();

    const closers = within(dialog).getAllByRole("button", { name: "Close" });
    fireEvent.click(closers[closers.length - 1]!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows Running n/N and blocks a second start while a run is in flight", () => {
    const running = run({ id: "r9", status: "running", cases_done: 3, cases_total: 12, recall: null, precision: null, citation_accuracy: null, passed: null });
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 12, runs: [running, R7] };
    renderPage();
    expect(screen.getAllByText("Running 3/12").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run eval" })).toBeDisabled();
  });

  it("starts a run, and explains a 409", () => {
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [R7] };
    const { unmount } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Run eval" }));
    expect(state.startRun.mutate).toHaveBeenCalledTimes(1);
    unmount();

    state.startRun.error = new ApiError("conflict", 409, "conflict");
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("An eval run is already in progress");
  });

  it("explains a 422 from the catalog, never with the server's text", () => {
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [R7] };
    state.startRun.error = new ApiError("The openai provider has no credentials — SERVER TEXT", 422, "provider_not_configured");
    const { unmount } = renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("The agent's provider has no API key configured.");
    expect(screen.queryByText(/SERVER TEXT/)).not.toBeInTheDocument();
    unmount();

    state.startRun.error = new ApiError("SERVER TEXT: odd", 422, "something_else");
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("The eval run could not start.");
    expect(screen.queryByText(/SERVER TEXT/)).not.toBeInTheDocument();
  });

  it("clears the start error once the run it complained about has finished", () => {
    const running = run({ id: "r9", status: "running", cases_done: 1, cases_total: 4, recall: null, precision: null, citation_accuracy: null, passed: null });
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [running, R7] };
    state.startRun.error = new ApiError("conflict", 409, "conflict");
    const { rerender } = renderPage();
    expect(state.startRun.reset).not.toHaveBeenCalled();

    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [run({ id: "r9" }), R7] };
    rerender(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <AgentEvalPage />
      </NextIntlClientProvider>,
    );
    expect(state.startRun.reset).toHaveBeenCalledTimes(1);
  });

  it("keeps a 422 start error when an unrelated run finishes (R-47)", () => {
    const running = run({ id: "r9", status: "running", cases_done: 1, cases_total: 4, recall: null, precision: null, citation_accuracy: null, passed: null });
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [running, R7] };
    state.startRun.error = new ApiError("no key", 422, "provider_not_configured");
    const { rerender } = renderPage();

    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 4, runs: [run({ id: "r9" }), R7] };
    rerender(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <AgentEvalPage />
      </NextIntlClientProvider>,
    );
    expect(state.startRun.reset).not.toHaveBeenCalled();
  });

  it("words the subtitle as the last N runs, since the server caps the history", () => {
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 12, runs: [R7, R6] };
    renderPage();
    expect(screen.getByText("Regression harness · last 2 runs on the 12-case gold set")).toBeInTheDocument();
  });

  it("shows Not found for a missing agent, and a retry when loading fails", () => {
    state.history = { error: new ApiError("nope", 404, "not_found"), isError: true, refetch: vi.fn() };
    const { unmount } = renderPage();
    expect(screen.getByRole("heading", { name: "Not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All agents" })).toHaveAttribute("href", "/eval");
    unmount();

    state.history = { error: new ApiError("boom", 500, "boom"), isError: true, refetch: vi.fn() };
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(state.history.refetch).toHaveBeenCalled();
  });

  it("shows Not found with a link back when a run to compare is gone", () => {
    state.history.data = { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 20, runs: [R7, R6] };
    state.details = { r7: detail(R7, "Be strict.") };
    state.detailErrors = { r6: new ApiError("nope", 404, "not_found") };
    renderPage();
    const boxes = within(screen.getByRole("table", { name: "Recent runs" })).getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Not found")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Back to the agent’s eval runs" })).toHaveAttribute(
      "href",
      "/eval/agents/a1",
    );
  });

  it("keeps the runs on screen and shows a retry banner when a refetch fails", () => {
    state.history = {
      data: { agent_id: "a1", agent_name: "Security Reviewer", cases_total: 20, runs: [R7] },
      error: new ApiError("boom", 500, "boom"),
      isError: true,
      refetch: vi.fn(),
    };
    renderPage();
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("Couldn’t load this agent’s eval runs");
    expect(screen.getByRole("table", { name: "Recent runs" })).toBeInTheDocument();
    fireEvent.click(within(banner).getByRole("button", { name: "Retry" }));
    expect(state.history.refetch).toHaveBeenCalled();
  });
});
