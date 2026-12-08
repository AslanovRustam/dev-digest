/* Pure helpers for the Eval Dashboard. */
import type { EvalRunAllResult, EvalRunAllSkipReason } from "@devdigest/shared";

export interface RunAllSummary {
  started: number;
  alreadyRunning: number;
  noCases: number;
  noCredentials: number;
  /** Agents whose run failed to start (reason `error`). */
  errored: number;
}

/** Counts of the "Run all agents" answer: started, and why the rest were skipped (AC-43). */
export function summarizeRunAll(res: EvalRunAllResult): RunAllSummary {
  const skipped = (reason: EvalRunAllSkipReason) => res.skipped.filter((x) => x.reason === reason).length;
  return {
    started: res.started.length,
    alreadyRunning: skipped("already_running"),
    noCases: skipped("no_cases"),
    noCredentials: skipped("no_credentials"),
    errored: skipped("error"),
  };
}
