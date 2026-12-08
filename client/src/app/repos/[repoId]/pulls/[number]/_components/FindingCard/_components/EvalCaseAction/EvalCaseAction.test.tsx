import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCaseLink, FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

const state: {
  links: EvalCaseLink[];
  error: Error | null;
  isPending: boolean;
  mutate: ReturnType<typeof vi.fn>;
} = { links: [], error: null, isPending: false, mutate: vi.fn() };

vi.mock("@/lib/hooks/evals", () => ({
  useReviewEvalCases: () => ({ data: state.links }),
  useCreateCaseFromFinding: () => ({
    mutate: state.mutate,
    error: state.error,
    isPending: state.isPending,
  }),
}));

import { EvalCaseAction } from "./EvalCaseAction";

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "r",
  suggestion: null,
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderAction(f: FindingRecord) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalCaseAction finding={f} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  state.links = [];
  state.error = null;
  state.isPending = false;
  state.mutate = vi.fn();
});
afterEach(cleanup);

describe("EvalCaseAction", () => {
  it("is disabled with a hint until the finding is accepted or dismissed", () => {
    renderAction(FINDING);
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
    expect(screen.getByText("Accept or dismiss first")).toBeInTheDocument();
  });

  it("creates the case for a decided finding and shows a catalog message, never the server's text", () => {
    state.error = new ApiError("The PR diff changed since this review", 422);
    renderAction({ ...FINDING, accepted_at: "2026-12-05T10:00:00Z" });

    fireEvent.click(screen.getByRole("button", { name: "Turn into eval case" }));
    expect(state.mutate).toHaveBeenCalledWith("f1");
    expect(screen.getByRole("alert")).toHaveTextContent(messages.findingAction.unavailable);
    expect(screen.queryByText(/The PR diff changed since this review$/)).not.toBeInTheDocument();
    cleanup();

    state.error = new ApiError("raw server text", 500);
    renderAction({ ...FINDING, accepted_at: "2026-12-05T10:00:00Z" });
    expect(screen.getByRole("alert")).toHaveTextContent(messages.findingAction.failed);
    cleanup();

    state.error = new ApiError("exists", 409);
    renderAction({ ...FINDING, accepted_at: "2026-12-05T10:00:00Z" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("links to the case once the finding has one", () => {
    state.links = [{ finding_id: "f1", case_id: "c9", agent_id: "ag1" }];
    renderAction({ ...FINDING, dismissed_at: "2026-12-05T10:00:00Z" });

    expect(screen.getByRole("link", { name: "Open eval case" })).toHaveAttribute(
      "href",
      "/agents/ag1/evals/c9",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
