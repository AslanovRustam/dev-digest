/* hooks/evals.ts — React Query hooks for the eval pipeline (L06): per-agent eval
   cases, single-case runs, whole-set runs and the dashboard. One hook per route.
   Reads refetch every 2 s while a set run is `running`; mutations invalidate the
   queries that depend on them. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type {
  EvalAgentHistory,
  EvalCaseBody,
  EvalCaseLink,
  EvalCaseListItem,
  EvalCaseRunResult,
  EvalCaseView,
  EvalPipelineDashboard,
  EvalRunAllResult,
  EvalSetRunDetail,
  EvalSetRunStart,
} from "@devdigest/shared";

/** How often a view refetches while a set run is in flight. */
const RUNNING_POLL_MS = 2000;

/** Query keys of the eval pipeline — reuse them to invalidate. */
export const evalKeys = {
  cases: (agentId: string | null | undefined) => ["eval-cases", agentId] as const,
  case: (caseId: string | null | undefined) => ["eval-case", caseId] as const,
  reviewCases: (reviewId: string | null | undefined) => ["eval-review-cases", reviewId] as const,
  history: (agentId: string | null | undefined) => ["eval-history", agentId] as const,
  run: (runId: string | null | undefined) => ["eval-run", runId] as const,
  dashboard: () => ["eval-dashboard"] as const,
};

// ---- Cases ----

/** The agent's eval cases (no diff / PR body in the list payload). Each finished case of a
   running set run updates its last result, so the caller passes `running` (from
   `useAgentEvalHistory`) and the list polls while it is true. The flag is a render input: a
   `refetchInterval` callback that read the history cache would only re-run when this query
   itself updated, so it would never start polling on its own. */
export function useAgentEvalCases(agentId: string | null | undefined, running = false) {
  return useQuery({
    queryKey: evalKeys.cases(agentId),
    queryFn: () => api.get<EvalCaseListItem[]>(`/agents/${agentId}/eval-cases`),
    enabled: !!agentId,
    refetchInterval: running ? RUNNING_POLL_MS : false,
  });
}

/** One case with its diff, PR text and expectations. */
export function useEvalCase(caseId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.case(caseId),
    queryFn: () => api.get<EvalCaseView>(`/eval-cases/${caseId}`),
    enabled: !!caseId,
  });
}

/** Which findings of a review already became a case. */
export function useReviewEvalCases(reviewId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.reviewCases(reviewId),
    queryFn: () => api.get<EvalCaseLink[]>(`/reviews/${reviewId}/eval-cases`),
    enabled: !!reviewId,
  });
}

export function useCreateEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EvalCaseBody) =>
      api.post<EvalCaseView>(`/agents/${agentId}/eval-cases`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.history(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    },
  });
}

export function useUpdateEvalCase(caseId: string, agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EvalCaseBody) => api.put<EvalCaseView>(`/eval-cases/${caseId}`, body),
    onSuccess: (res) => {
      qc.setQueryData(evalKeys.case(caseId), res);
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
    },
  });
}

export function useDeleteEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caseId: string) => api.del<void>(`/eval-cases/${caseId}`),
    onSuccess: (_d, caseId) => {
      qc.removeQueries({ queryKey: evalKeys.case(caseId) });
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.history(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
      qc.invalidateQueries({ queryKey: ["eval-review-cases"] });
    },
  });
}

/** Turn a decided finding into an eval case of its agent. */
export function useCreateCaseFromFinding(reviewId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (findingId: string) => api.post<EvalCaseView>(`/findings/${findingId}/eval-case`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: evalKeys.reviewCases(reviewId) });
      qc.invalidateQueries({ queryKey: evalKeys.cases(res.agent_id) });
      qc.invalidateQueries({ queryKey: evalKeys.history(res.agent_id) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    },
    // 409 = the finding already has a case (another tab, a double click): refresh the links.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        qc.invalidateQueries({ queryKey: evalKeys.reviewCases(reviewId) });
      }
    },
  });
}

/** Run one case against its agent (synchronous — one model call). */
export function useRunEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caseId: string) => api.post<EvalCaseRunResult>(`/eval-cases/${caseId}/run`),
    onSuccess: (_d, caseId) => {
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.case(caseId) });
    },
    // A 409 means a set run is in flight — pick it up so the page shows it instead of a stale notice.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        qc.invalidateQueries({ queryKey: evalKeys.history(agentId) });
      }
    },
  });
}

// ---- Set runs ----

/** The agent's last set runs (newest first). Polls while one is running. */
export function useAgentEvalHistory(agentId: string | null | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: evalKeys.history(agentId),
    queryFn: () => api.get<EvalAgentHistory>(`/agents/${agentId}/eval-runs`),
    enabled: !!agentId,
    refetchInterval: (q) =>
      q.state.data?.runs.some((r) => r.status === "running") ? RUNNING_POLL_MS : false,
  });

  // A finished run the hook has not seen before means the cases' last results and the dashboard
  // are stale — whether the run was seen `running` first or (a fast run) arrived already finished.
  const runs = query.data?.runs;
  const finishedSeen = React.useRef<{ agentId: string | null | undefined; ids: Set<string> } | null>(
    null,
  );
  React.useEffect(() => {
    if (!runs) return;
    const finished = runs.filter((r) => r.status !== "running").map((r) => r.id);
    const prev = finishedSeen.current;
    if (prev && prev.agentId === agentId && finished.some((id) => !prev.ids.has(id))) {
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    }
    finishedSeen.current = { agentId, ids: new Set(finished) };
  }, [runs, agentId, qc]);

  return query;
}

/** One set run in full (prompt snapshot + per-case outcomes). Polls while running. */
export function useEvalSetRun(runId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.run(runId),
    queryFn: () => api.get<EvalSetRunDetail>(`/eval-runs/${runId}`),
    enabled: !!runId,
    refetchInterval: (q) => (q.state.data?.status === "running" ? RUNNING_POLL_MS : false),
  });
}

/** Cross-agent dashboard. Polls while any run is running. */
export function useEvalDashboard() {
  return useQuery({
    queryKey: evalKeys.dashboard(),
    queryFn: () => api.get<EvalPipelineDashboard>("/eval/dashboard"),
    refetchInterval: (q) =>
      q.state.data?.recent_runs.some((r) => r.status === "running") ? RUNNING_POLL_MS : false,
  });
}

/** Start a set run of every case of the agent (202; 409 while one is running). */
export function useStartEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalSetRunStart>(`/agents/${agentId}/eval-runs`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.history(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    },
    // A 409 means a run is already in flight — pick it up so the UI shows its progress.
    onError: () => qc.invalidateQueries({ queryKey: evalKeys.history(agentId) }),
  });
}

/** Start a set run for every enabled agent that has cases. */
export function useRunAllEvals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalRunAllResult>("/eval-runs/run-all"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eval-cases"] });
      qc.invalidateQueries({ queryKey: ["eval-history"] });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    },
  });
}
