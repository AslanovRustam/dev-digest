import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalPipelineDashboard, EvalRunAllResult, EvalSetRun } from "@devdigest/shared";
import messages from "../../../../../messages/en/eval.json";

type Agent = EvalPipelineDashboard["agents"][number];

const state = {
  dashboard: { data: undefined, isLoading: false, isError: false, refetch: vi.fn() } as {
    data: EvalPipelineDashboard | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
  },
  runAll: { mutate: vi.fn(), isPending: false, isError: false, data: undefined as EvalRunAllResult | undefined },
};

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/hooks/evals", () => ({
  useEvalDashboard: () => state.dashboard,
  useRunAllEvals: () => state.runAll,
}));

import { EvalDashboard } from "./EvalDashboard";

const run = (over: Partial<EvalSetRun>): EvalSetRun => ({
  id: "r",
  agent_id: "a1",
  agent_name: "Security Reviewer",
  agent_version: 7,
  provider: "openai",
  model: "gpt-4.1",
  skill_versions: [],
  status: "completed",
  started_at: "2026-12-05T10:00:00Z",
  cases_done: 20,
  cases_total: 20,
  recall: 0.82,
  precision: 0.91,
  citation_accuracy: 0.95,
  passed: 17,
  ...over,
});

const agent = (over: Partial<Agent>): Agent => ({
  agent_id: "a1",
  agent_name: "Security Reviewer",
  model: "gpt-4.1",
  enabled: true,
  cases_total: 20,
  runs: [],
  ...over,
});

const renderDashboard = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalDashboard />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  state.dashboard = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
  state.runAll = { mutate: vi.fn(), isPending: false, isError: false, data: undefined };
});
afterEach(cleanup);

describe("EvalDashboard", () => {
  it("lists agents with metrics, links to the agent page, shows recent runs and starts run-all", () => {
    const older = run({ id: "r6", agent_version: 6, started_at: "2026-12-04T10:00:00Z", recall: 0.7, passed: 15 });
    const newer = run({ id: "r7" });
    const failed = run({ id: "r8", status: "failed", started_at: "2026-12-05T11:00:00Z", recall: null, precision: null, citation_accuracy: null, passed: null });
    state.dashboard.data = {
      agents: [
        agent({ runs: [newer, older, failed] }),
        agent({ agent_id: "a2", agent_name: "Custom Mentor", model: "gpt-4o-mini", cases_total: 0 }),
      ],
      recent_runs: [older, newer, failed],
    };
    renderDashboard();

    const list = screen.getByRole("list", { name: "Agents" });
    const row = within(list).getByRole("link", { name: /Security Reviewer/ });
    expect(row).toHaveAttribute("href", "/eval/agents/a1");
    expect(row).toHaveTextContent("gpt-4.1");
    expect(row).toHaveTextContent(/Last run v7 · .* · 17\/20 pass/);
    expect(row).toHaveTextContent("82%");
    expect(row).toHaveTextContent("91%");
    expect(row).toHaveTextContent("95%");
    expect(within(list).getByRole("link", { name: /Custom Mentor/ })).toHaveTextContent("No eval cases yet");

    // Newest first; a failed run reads as icon + text, not as metrics.
    const rows = within(screen.getByRole("table", { name: "Recent eval runs" })).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent("Failed");
    // NFR-8: the status is an icon plus text, never colour alone.
    expect(within(rows[1]!).getByText("Failed").closest("span")?.querySelector("svg")).not.toBeNull();
    expect(rows[2]).toHaveTextContent("17/20");
    expect(rows[3]).toHaveTextContent("v6");

    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    expect(state.runAll.mutate).toHaveBeenCalledTimes(1);
  });

  it("shows the newest run's status for an agent with no finished run, and Never run only without runs", () => {
    const failed = run({ id: "r8", status: "failed", recall: null, precision: null, citation_accuracy: null, passed: null });
    state.dashboard.data = {
      agents: [
        agent({ agent_name: "Only Failed", runs: [failed] }),
        agent({ agent_id: "a2", agent_name: "Fresh", runs: [] }),
      ],
      recent_runs: [failed],
    };
    renderDashboard();

    const list = screen.getByRole("list", { name: "Agents" });
    expect(within(within(list).getByRole("link", { name: /Only Failed/ })).getByText("Failed")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /Only Failed/ })).not.toHaveTextContent("Never run");
    expect(within(list).getByRole("link", { name: /Fresh/ })).toHaveTextContent("Never run");
  });

  it("shows an agent whose only run is still running as Running with its progress, never as Never run (R-50)", () => {
    const live = run({ id: "r9", status: "running", cases_done: 3, cases_total: 12, recall: null, precision: null, citation_accuracy: null, passed: null });
    state.dashboard.data = { agents: [agent({ agent_name: "Only Running", cases_total: 12, runs: [live] })], recent_runs: [live] };
    renderDashboard();

    const row = within(screen.getByRole("list", { name: "Agents" })).getByRole("link", { name: /Only Running/ });
    expect(row).toHaveTextContent("Running 3/12");
    expect(row).not.toHaveTextContent("Never run");
    expect(row).not.toHaveTextContent("No eval cases yet");
  });

  it("summarises the run-all answer: started, already running, no cases", () => {
    state.dashboard.data = { agents: [agent({ runs: [run({})] })], recent_runs: [run({})] };
    state.runAll.data = {
      started: ["a1", "a3"],
      skipped: [
        { agent_id: "a2", agent_name: "B", reason: "already_running" },
        { agent_id: "a4", agent_name: "D", reason: "no_cases" },
        { agent_id: "a5", agent_name: "E", reason: "no_cases" },
        { agent_id: "a6", agent_name: "F", reason: "no_credentials" },
      ],
    };
    renderDashboard();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Started 2 · already running 1 · no cases 2 · no API key 1",
    );
  });

  it("counts agents whose run failed to start, only when there are some", () => {
    state.dashboard.data = { agents: [agent({ runs: [run({})] })], recent_runs: [run({})] };
    const failed = (id: string) => ({ agent_id: id, agent_name: id, reason: "error" as const });
    state.runAll.data = {
      started: ["a1"],
      skipped: [failed("a2"), failed("a3")],
    };
    const { unmount } = renderDashboard();
    expect(screen.getByRole("status")).toHaveTextContent("· failed to start 2");
    unmount();

    state.runAll.data = { started: ["a1"], skipped: [] };
    renderDashboard();
    expect(screen.getByRole("status")).not.toHaveTextContent("failed to start");
  });

  it("shows the empty state with a link to the agents list", () => {
    state.dashboard.data = { agents: [], recent_runs: [] };
    renderDashboard();
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to agents" })).toHaveAttribute("href", "/agents");
    expect(screen.getByRole("button", { name: "Run all agents" })).toBeDisabled();
  });

  it("offers a retry when the dashboard fails to load", () => {
    state.dashboard = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() };
    renderDashboard();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(state.dashboard.refetch).toHaveBeenCalled();
  });

  it("keeps the data on screen and shows a retry banner when a refetch fails", () => {
    state.dashboard = {
      data: { agents: [agent({ runs: [run({})] })], recent_runs: [run({})] },
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    };
    renderDashboard();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the eval dashboard.");
    expect(screen.getByRole("link", { name: /Security Reviewer/ })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Retry" }));
    expect(state.dashboard.refetch).toHaveBeenCalled();
  });
});
