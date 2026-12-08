import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCaseListItem, EvalSetRun } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

type Query<T> = { data: T | undefined; isLoading: boolean; isError: boolean; refetch: ReturnType<typeof vi.fn> };
const query = <T,>(data: T | undefined, over: Partial<Query<T>> = {}): Query<T> => ({
  data,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  ...over,
});
const mutation = () => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null as Error | null,
  variables: undefined as string | undefined,
});

const state = {
  cases: query<EvalCaseListItem[]>([]),
  history: query<{ runs: EvalSetRun[] }>({ runs: [] }),
  startRun: mutation(),
  runCase: mutation(),
  deleteCase: mutation(),
};

vi.mock("@/lib/hooks/evals", () => ({
  useAgentEvalCases: () => state.cases,
  useAgentEvalHistory: () => state.history,
  useStartEvalRun: () => state.startRun,
  useRunEvalCase: () => state.runCase,
  useDeleteEvalCase: () => state.deleteCase,
}));

import { EvalsTab } from "./EvalsTab";

const run = (over: Partial<EvalSetRun>): EvalSetRun => ({
  id: "r",
  agent_id: "ag1",
  agent_name: "Security Reviewer",
  agent_version: 7,
  provider: "openai",
  model: "gpt-4.1",
  skill_versions: [],
  status: "completed",
  started_at: "2026-12-05T10:00:00Z",
  cases_done: 5,
  cases_total: 5,
  recall: 0.82,
  precision: 0.89,
  citation_accuracy: 0.95,
  passed: 3,
  ...over,
});

const item = (over: Partial<EvalCaseListItem>): EvalCaseListItem => ({
  id: "c1",
  agent_id: "ag1",
  name: "stripe-key-leak",
  kind: "must_find",
  pr_title: null,
  expectations: [{ kind: "must_find", file: "src/config.ts", severity: "CRITICAL", category: "security" }],
  files: ["src/config.ts"],
  revision: 1,
  last_result: { status: "pass", expected_count: 1, actual_count: 1, ran_at: "2026-12-05T10:00:00Z", source: "set" },
  created_at: "2026-12-05T09:00:00Z",
  updated_at: "2026-12-05T09:00:00Z",
  ...over,
});

const CASES = [
  item({}),
  item({
    id: "c2",
    name: "missing-retry-after",
    last_result: { status: "fail", expected_count: 1, actual_count: 0, ran_at: "2026-12-05T10:00:00Z", source: "set" },
  }),
  item({ id: "c3", name: "service-role-in-client", last_result: null }),
];

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalsTab agentId="ag1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  state.cases = query(CASES);
  state.history = query({
    runs: [
      run({ id: "new", started_at: "2026-12-05T10:00:00Z", precision: 0.89, recall: 0.86 }),
      run({ id: "old", started_at: "2026-12-04T10:00:00Z", precision: 0.91, recall: 0.82 }),
    ],
  });
  state.startRun = mutation();
  state.runCase = mutation();
  state.deleteCase = mutation();
});
afterEach(cleanup);

describe("EvalsTab", () => {
  it("shows metrics with deltas, the regression banner and every case with its last result", () => {
    renderTab();

    expect(screen.getByText("86%")).toBeInTheDocument();
    expect(screen.getByLabelText("up 4 points vs the previous run")).toBeInTheDocument();
    expect(screen.getByLabelText("down 2 points vs the previous run")).toBeInTheDocument();
    expect(screen.getByText("3/5")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Precision dipped 2pts on v7");

    expect(screen.getByText("1 / 3 passing")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Eval cases" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText("Passed")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("CRITICAL · security")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Failed")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("expected 1 finding, got 0")).toBeInTheDocument();
    expect(within(rows[2]!).getByText("Never run")).toBeInTheDocument();

    // NFR-8: a status is an icon plus text, never colour alone.
    for (const [row, text] of [[rows[0]!, "Passed"], [rows[1]!, "Failed"], [rows[2]!, "Never run"]] as const) {
      const label = within(row).getByText(text).closest("span");
      expect(label?.querySelector("svg")).not.toBeNull();
    }
  });

  it("runs a case, starts the set run, and confirms before deleting", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Run stripe-key-leak" }));
    expect(state.runCase.mutate).toHaveBeenCalledWith("c1");

    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    expect(state.startRun.mutate).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete missing-retry-after" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Past set runs keep their results.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(state.deleteCase.mutate).toHaveBeenCalledWith("c2", expect.any(Object));
  });

  it("shows Running n/N and disables every run button while a set run runs", () => {
    state.history = query({ runs: [run({ id: "live", status: "running", cases_done: 2, cases_total: 5 })] });
    renderTab();

    expect(screen.getByText("Running 2/5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Run stripe-key-leak" })).toBeDisabled();
  });

  it("explains a 409 from Run all evals", () => {
    state.startRun = { ...mutation(), isError: true, error: new ApiError("conflict", 409) };
    renderTab();

    expect(screen.getByRole("alert")).toHaveTextContent("An eval run is already in progress");
  });

  it("explains a 422 from the catalog, never with the server's text", () => {
    state.startRun = { ...mutation(), isError: true, error: new ApiError("SERVER TEXT", 422, "provider_not_configured") };
    const { unmount } = renderTab();
    expect(screen.getByRole("alert")).toHaveTextContent("The agent's provider has no API key configured.");
    expect(screen.queryByText(/SERVER TEXT/)).not.toBeInTheDocument();
    unmount();

    state.startRun = { ...mutation(), isError: true, error: new ApiError("SERVER TEXT", 422, "other") };
    renderTab();
    expect(screen.getByRole("alert")).toHaveTextContent("The eval run could not start.");
    expect(screen.queryByText(/SERVER TEXT/)).not.toBeInTheDocument();
  });

  it("clears the run errors once the run in flight has finished", () => {
    state.history = query({ runs: [run({ id: "live", status: "running", cases_done: 2, cases_total: 5 })] });
    state.startRun = { ...mutation(), isError: true, error: new ApiError("conflict", 409) };
    const { rerender } = renderTab();
    expect(state.startRun.reset).not.toHaveBeenCalled();

    state.history = query({ runs: [run({ id: "live", status: "completed" })] });
    rerender(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <EvalsTab agentId="ag1" />
      </NextIntlClientProvider>,
    );
    expect(state.startRun.reset).toHaveBeenCalledTimes(1);
  });

  it("keeps a 422 error of Run all or Run case when an unrelated set run finishes (R-47)", () => {
    state.history = query({ runs: [run({ id: "live", status: "running", cases_done: 2, cases_total: 5 })] });
    state.startRun = { ...mutation(), isError: true, error: new ApiError("no key", 422, "provider_not_configured") };
    state.runCase = { ...mutation(), isError: true, error: new ApiError("bad case", 422, "validation_error") };
    const { rerender } = renderTab();

    state.history = query({ runs: [run({ id: "live", status: "completed" })] });
    rerender(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <EvalsTab agentId="ag1" />
      </NextIntlClientProvider>,
    );
    expect(state.startRun.reset).not.toHaveBeenCalled();
    expect(state.runCase.reset).not.toHaveBeenCalled();
  });

  it("points to the ways to create a case when the set is empty", () => {
    state.cases = query<EvalCaseListItem[]>([]);
    state.history = query({ runs: [] });
    renderTab();

    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByText(/Turn into eval case/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New eval case" })).toHaveAttribute("href", "/agents/ag1/evals/new");
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("shows a placeholder while loading, and an error with Retry when nothing loaded", () => {
    state.cases = query<EvalCaseListItem[]>(undefined, { isLoading: true });
    const { container, unmount } = renderTab();
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    unmount();

    state.cases = query<EvalCaseListItem[]>(undefined, { isError: true });
    renderTab();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the eval data.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(state.cases.refetch).toHaveBeenCalled();
  });

  it("keeps the data it has when a refetch fails", () => {
    state.history = query(state.history.data, { isError: true });
    renderTab();

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the eval data.");
    expect(screen.getByText("stripe-key-leak")).toBeInTheDocument();
  });
});
