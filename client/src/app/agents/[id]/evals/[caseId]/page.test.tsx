import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

type Q = { data?: unknown; error?: unknown; isError?: boolean; refetch: () => void };
const state = {
  params: { id: "ag1", caseId: "c1" },
  search: new URLSearchParams(),
  agent: { refetch: vi.fn() } as Q,
  evalCase: { refetch: vi.fn() } as Q,
};

vi.mock("next/navigation", () => ({
  useParams: () => state.params,
  useSearchParams: () => state.search,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/hooks/agents", () => ({ useAgent: () => state.agent }));
vi.mock("@/lib/hooks/evals", () => ({
  useEvalCase: () => state.evalCase,
  useCreateEvalCase: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useUpdateEvalCase: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useRunEvalCase: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null, data: undefined }),
}));

import EvalCasePage from "./page";

const AGENT = { id: "ag1", name: "Security Reviewer" };
const CASE = {
  id: "c1",
  agent_id: "ag1",
  name: "stripe-key-leak",
  kind: "must_find",
  input_diff: "+x",
  pr_title: null,
  pr_body: null,
  expectations: [{ kind: "must_find", file: "a.ts" }],
  files: [],
  revision: 1,
  created_at: "x",
  updated_at: "x",
};

const renderPage = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalCasePage />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  state.params = { id: "ag1", caseId: "c1" };
  state.search = new URLSearchParams();
  state.agent = { data: AGENT, refetch: vi.fn() };
  state.evalCase = { data: CASE, refetch: vi.fn() };
});
afterEach(cleanup);

describe("EvalCasePage", () => {
  it("shows a skeleton while loading, then the editor of the case", () => {
    state.evalCase = { data: undefined, refetch: vi.fn() };
    const { unmount } = renderPage();
    expect(screen.getByLabelText("Loading the eval case…")).toHaveAttribute("aria-busy", "true");
    unmount();

    state.evalCase = { data: CASE, refetch: vi.fn() };
    renderPage();
    expect(screen.getByRole("heading", { name: "Eval case · stripe-key-leak" })).toBeInTheDocument();
  });

  it("opens an empty editor for /evals/new without loading a case", () => {
    state.params = { id: "ag1", caseId: "new" };
    state.evalCase = { data: undefined, refetch: vi.fn() };
    renderPage();
    expect(screen.getByRole("heading", { name: "New eval case" })).toBeInTheDocument();
  });

  it("shows the failed run carried over from creating the case, and ignores an unknown value (R-41)", () => {
    state.search = new URLSearchParams("runError=providerMissing");
    const first = renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.errors.providerMissing);
    first.unmount();

    state.search = new URLSearchParams("runError=<b>server text</b>");
    renderPage();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("answers 404 for a missing case, a case of another agent and a missing agent with a link back (AC-44)", () => {
    state.evalCase = { error: new ApiError("not found", 404), isError: true, refetch: vi.fn() };
    const first = renderPage();
    expect(screen.getByRole("heading", { name: "Not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the agent’s evals" })).toHaveAttribute("href", "/agents/ag1?tab=evals");
    first.unmount();

    state.evalCase = { data: { ...CASE, agent_id: "other" }, refetch: vi.fn() };
    const second = renderPage();
    expect(screen.getByRole("heading", { name: "Not found" })).toBeInTheDocument();
    second.unmount();

    state.agent = { error: new ApiError("not found", 404), isError: true, refetch: vi.fn() };
    renderPage();
    expect(screen.getByRole("link", { name: "Back to agents" })).toHaveAttribute("href", "/agents");
  });

  it("shows a retryable error for other load failures", () => {
    state.evalCase = { error: new ApiError("boom", 500), isError: true, refetch: vi.fn() };
    renderPage();
    expect(screen.getByText("Couldn’t load this eval case")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Not found" })).not.toBeInTheDocument();
  });
});
