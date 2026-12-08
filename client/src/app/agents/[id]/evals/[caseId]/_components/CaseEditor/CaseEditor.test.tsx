import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCaseView } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

const mutation = () => ({
  mutateAsync: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  error: null as Error | null,
  data: undefined as unknown,
});
const state = { create: mutation(), update: mutation(), run: mutation() };
const router = { push: vi.fn(), replace: vi.fn() };

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/hooks/evals", () => ({
  useCreateEvalCase: () => state.create,
  useUpdateEvalCase: () => state.update,
  useRunEvalCase: () => state.run,
}));

import { CaseEditor } from "./CaseEditor";

const EXPECTED = JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 12 }]);
const MARKUP_DIFF = "--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1 @@\n+<b>key</b>";

const SAVED: EvalCaseView = {
  id: "c1",
  agent_id: "ag1",
  name: "stripe-key-leak",
  kind: "must_find",
  input_diff: MARKUP_DIFF,
  pr_title: "Add Stripe",
  pr_body: "<script>x</script>",
  expectations: [{ kind: "must_find", file: "src/config.ts", start_line: 12 }],
  files: ["src/config.ts"],
  revision: 1,
  last_result: { status: "fail", expected_count: 1, actual_count: 0, ran_at: "2026-12-05T10:00:00Z", source: "single" },
  created_at: "2026-12-05T10:00:00Z",
  updated_at: "2026-12-05T10:00:00Z",
};

const renderEditor = (saved?: EvalCaseView) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <CaseEditor agentId="ag1" agentName="Security Reviewer" saved={saved} />
    </NextIntlClientProvider>,
  );

const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

beforeEach(() => {
  state.create = mutation();
  state.update = mutation();
  state.run = mutation();
  router.push.mockClear();
  router.replace.mockClear();
});
afterEach(cleanup);

describe("CaseEditor", () => {
  it("keeps Save disabled until name, diff and expected JSON are valid, then saves, runs and moves to the case URL", async () => {
    state.create.mutateAsync.mockResolvedValue({ id: "c9" });
    state.run.mutateAsync.mockResolvedValue({});
    renderEditor();
    const save = screen.getByRole("button", { name: "Save" });
    expect(screen.getByRole("heading", { name: "New eval case" })).toBeInTheDocument();
    expect(save).toBeDisabled();

    type("Name", "stripe-key-leak");
    type("Diff", MARKUP_DIFF);
    type("Expected output", "[oops");
    expect(screen.getByText("invalid JSON")).toBeInTheDocument();
    expect(save).toBeDisabled();

    // The skeleton appends a must_find template; its empty `file` keeps the list invalid.
    type("Expected output", "");
    fireEvent.click(screen.getByRole("button", { name: "Finding skeleton" }));
    expect((screen.getByRole("textbox", { name: "Expected output" }) as HTMLTextAreaElement).value).toContain('"must_find"');
    expect(screen.getByText("invalid JSON")).toBeInTheDocument();

    type("Expected output", EXPECTED);
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    expect(save).toBeEnabled();

    fireEvent.click(save);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/agents/ag1/evals/c9"));
    expect(state.create.mutateAsync).toHaveBeenCalledWith({
      name: "stripe-key-leak",
      input_diff: MARKUP_DIFF,
      expectations: [{ kind: "must_find", file: "src/config.ts", start_line: 12 }],
    });
    expect(state.run.mutateAsync).toHaveBeenCalledWith("c9");
  });

  it("carries a failed run of a new case to the case URL, and shows the carried notice there (R-41)", async () => {
    state.create.mutateAsync.mockResolvedValue({ id: "c9" });
    state.run.mutateAsync.mockRejectedValue(new ApiError("no key", 422, "provider_not_configured"));
    renderEditor();
    type("Name", "stripe-key-leak");
    type("Diff", MARKUP_DIFF);
    type("Expected output", EXPECTED);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/agents/ag1/evals/c9?runError=providerMissing"));
    cleanup();

    // The remounted editor shows it once, and the next action clears it.
    state.run.mutateAsync.mockResolvedValue({});
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <CaseEditor agentId="ag1" agentName="Security Reviewer" saved={SAVED} initialRunError="providerMissing" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.errors.providerMissing);
    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("drops the carried ?runError= from the URL once it is shown, so a reload does not repeat it (R-51)", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <CaseEditor agentId="ag1" agentName="Security Reviewer" saved={SAVED} initialRunError="runInProgress" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.errors.runInProgress);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/agents/ag1/evals/c1"));
  });

  it("names a case deleted during its run instead of the generic failure (R-54)", () => {
    state.run.error = new ApiError("Eval case not found", 404, "not_found");
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <CaseEditor agentId="ag1" agentName="Security Reviewer" saved={SAVED} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.errors.caseDeleted);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Eval case not found");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("does not call a 404 on creating a case 'case deleted' — the agent is what is missing", () => {
    state.create.error = new ApiError("Agent not found", 404, "not_found");
    render(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <CaseEditor agentId="ag1" agentName="Security Reviewer" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.saveFailed);
    expect(screen.getByRole("alert")).not.toHaveTextContent(messages.caseEditor.errors.caseDeleted);
  });

  it("never renders the server's error text for a run that errored (R-40)", () => {
    state.run.data = {
      status: "error",
      expected_count: 1,
      actual_count: 0,
      findings: [],
      duration_ms: 900,
      error: "LLM exploded: sk-secret at run-executor.ts:96",
    };
    renderEditor(SAVED);
    expect(screen.getByText(/Last run errored/)).toBeInTheDocument();
    expect(screen.getByText(messages.caseEditor.lastRunErrorDetail)).toBeInTheDocument();
    expect(screen.queryByText(/LLM exploded/)).not.toBeInTheDocument();
  });

  it("shows the stored case as plain text, lists diff files read-only, and runs an unchanged case without saving", async () => {
    state.run.mutateAsync.mockResolvedValue({});
    renderEditor(SAVED);
    expect(screen.getByRole("heading", { name: "Eval case · stripe-key-leak" })).toBeInTheDocument();
    expect(screen.getByText(/Last run failed/)).toBeInTheDocument();
    expect(screen.getByText(/expected 1 finding, got 0/)).toBeInTheDocument();

    // AC-45: markup in the diff and the PR body stays literal text.
    expect((screen.getByRole("textbox", { name: "Diff" }) as HTMLTextAreaElement).value).toBe(MARKUP_DIFF);
    fireEvent.click(screen.getByRole("button", { name: /PR meta/ }));
    expect((screen.getByRole("textbox", { name: "Body" }) as HTMLTextAreaElement).value).toBe("<script>x</script>");
    expect(document.querySelector("script")).toBeNull();

    // AC-16: the Files tab only lists paths.
    fireEvent.click(screen.getByRole("button", { name: /Files/ }));
    expect(screen.getByRole("list", { name: "Files" })).toHaveTextContent("src/config.ts");
    expect(screen.queryByRole("textbox", { name: "Diff" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    await waitFor(() => expect(state.run.mutateAsync).toHaveBeenCalledWith("c1"));
    expect(state.update.mutateAsync).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("updates an edited case, honours Run on save off, and shows a catalog message when saving fails", async () => {
    state.update.mutateAsync.mockResolvedValue({});
    renderEditor(SAVED);
    type("Name", "renamed");
    fireEvent.click(screen.getByRole("switch", { name: "Run on save" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.update.mutateAsync).toHaveBeenCalled());
    expect(state.update.mutateAsync.mock.calls[0]![0]).toMatchObject({ name: "renamed" });
    expect(state.run.mutateAsync).not.toHaveBeenCalled();
    cleanup();

    state.update = mutation();
    state.update.error = new ApiError("A case named “renamed” already exists", 422, "validation_error");
    renderEditor(SAVED);
    expect(screen.getByRole("alert")).toHaveTextContent(messages.caseEditor.errors.rejected);
    expect(screen.queryByText(/already exists/)).not.toBeInTheDocument();
  });
});
