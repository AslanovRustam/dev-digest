/* Failure text for the "run eval" requests, shared by the agent Evals tab and the agent eval page. */
import { ApiError } from "@/lib/api";

export interface RunErrorCopy {
  inProgress: string;
  providerMissing: string;
  rejected: string;
  fallback: string;
}

/** A 409 means a run was already in flight — the only failure that ends when that run does. */
export const isRunConflict = (err: unknown): boolean => err instanceof ApiError && err.status === 409;

/**
 * Text for a failed run request: 409 → the "already in progress" copy (AC-21),
 * 422 `provider_not_configured` → the missing-key copy, any other 422 → the "rejected" copy,
 * anything else → the generic fallback. Always catalog text, never the server's message
 * (NFR-7). null when there is no error.
 */
export function runErrorNotice(err: unknown, copy: RunErrorCopy): string | null {
  if (!err) return null;
  if (err instanceof ApiError && err.status === 409) return copy.inProgress;
  if (err instanceof ApiError && err.status === 422) {
    return err.code === "provider_not_configured" ? copy.providerMissing : copy.rejected;
  }
  return copy.fallback;
}
