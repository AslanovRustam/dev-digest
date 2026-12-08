import type { EvalCaseOutcome, EvalExpectation } from '@devdigest/shared';
import { normalizeDiffPath } from './helpers.js';

/**
 * Eval scoring — pure and deterministic: expectations vs the findings that
 * survived citation grounding. No model call, no I/O (the engine ran earlier).
 */

/** The part of a finding that scoring looks at. */
export interface ScoredFinding {
  file: string;
  start_line: number;
  end_line: number;
}

/**
 * The count fields of a case outcome — derived from the contract, never re-declared.
 * `noise` is the number of kept findings that land on a `must_not_flag` expectation.
 */
type OutcomeCounts = Pick<EvalCaseOutcome, 'must_find_total' | 'must_find_hit' | 'kept' | 'noise' | 'dropped'>;

/** Per-case counts; the pooled metrics are built from these, never from per-case ratios. */
export type CaseScore = OutcomeCounts & { pass: boolean };

/** A finished case as `aggregate` reads it — a subset of `EvalCaseOutcome`. */
export type AggregateInput = OutcomeCounts & Pick<EvalCaseOutcome, 'status'>;

export interface AggregateMetrics {
  recall: number | null;
  precision: number | null;
  citation_accuracy: number | null;
  passed: number;
}

/**
 * A finding matches an expectation when it is in the same file and — if the
 * expectation names lines — its range overlaps them. An expectation with no
 * lines matches anywhere in the file; one with a single bound is that one line.
 */
export function matches(finding: ScoredFinding, expectation: EvalExpectation): boolean {
  if (normalizeDiffPath(finding.file) !== normalizeDiffPath(expectation.file)) return false;
  const start = expectation.start_line ?? expectation.end_line;
  const end = expectation.end_line ?? expectation.start_line;
  if (start === undefined || end === undefined) return true;
  return finding.start_line <= end && finding.end_line >= start;
}

/** Score one case: which expectations the kept findings satisfy or violate. */
export function scoreCase(
  expectations: ReadonlyArray<EvalExpectation>,
  kept: ReadonlyArray<ScoredFinding>,
  dropped: number,
): CaseScore {
  const mustFind = expectations.filter((e) => e.kind === 'must_find');
  const mustNot = expectations.filter((e) => e.kind === 'must_not_flag');
  const hit = mustFind.filter((e) => kept.some((f) => matches(f, e))).length;
  const noise = kept.filter((f) => mustNot.some((e) => matches(f, e))).length;
  return {
    must_find_total: mustFind.length,
    must_find_hit: hit,
    kept: kept.length,
    noise,
    dropped,
    pass: hit === mustFind.length && noise === 0,
  };
}

const ratio = (num: number, den: number): number | null => (den === 0 ? null : num / den);

/**
 * Pooled metrics over a set run. Cases that errored are skipped (an error is not
 * a miss); a zero denominator gives `null`, shown as "—", never 0 or 100 %.
 */
export function aggregate(cases: ReadonlyArray<AggregateInput>): AggregateMetrics {
  const ok = cases.filter((c) => c.status !== 'error');
  const sum = (pick: (c: AggregateInput) => number) => ok.reduce((n, c) => n + pick(c), 0);
  const kept = sum((c) => c.kept);
  const noise = sum((c) => c.noise);
  const dropped = sum((c) => c.dropped);
  const precision = ratio(kept - noise, kept);
  return {
    recall: ratio(
      sum((c) => c.must_find_hit),
      sum((c) => c.must_find_total),
    ),
    precision,
    citation_accuracy: ratio(kept, kept + dropped),
    passed: ok.filter((c) => c.status === 'pass').length,
  };
}
