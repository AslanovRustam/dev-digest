import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import evalMessages from "../../../../../../messages/en/eval.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({
    data: [
      { id: "s1", name: "flaky-tests", description: "", type: "rubric", source: "manual", body: "", enabled: true, version: 1 },
    ],
    isLoading: false,
    isError: false,
  }),
  useAgentSkills: () => ({ data: [], isLoading: false, isError: false }),
  useSetAgentSkills: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/lib/hooks/evals", () => ({
  useAgentEvalCases: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAgentEvalHistory: () => ({ data: { runs: [] }, isLoading: false, isError: false, refetch: vi.fn() }),
  useStartEvalRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useRunEvalCase: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
}));

import { AgentEditor } from "./AgentEditor";

afterEach(cleanup);

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages, eval: evalMessages }}>
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("renders the Skills tab for ?tab=skills", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="skills" onTab={() => {}} />);
    expect(screen.getByText("0 of 1 enabled")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "flaky-tests" })).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).not.toBeInTheDocument();
  });

  it("renders the Evals tab for ?tab=evals", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="evals" onTab={() => {}} />);
    expect(screen.getByRole("button", { name: "Evals" })).toBeInTheDocument();
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).not.toBeInTheDocument();
  });
});
