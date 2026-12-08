/** Eval pipeline tunables. */

/**
 * Model-spending routes. The two start routes (one agent, all agents) share ONE counter
 * (a single `createRateLimit` in `routes.ts`); the single-case route has its own per-route one.
 */
export const EVAL_RUN_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;

/** One case run (engine call included) is cut off after this long. */
export const CASE_TIMEOUT_MS = 120_000;

/** A case's diff may not exceed this many bytes (create, update, and from a finding). */
export const MAX_DIFF_BYTES = 204_800;

/** Set runs returned per agent in the history and dashboard payloads. */
export const HISTORY_LIMIT = 20;

/** Retries behind one case's structured call — attempts = this + 1. */
export const EVAL_MAX_RETRIES = 2;
