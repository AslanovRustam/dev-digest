/**
 * Eval scoring (`modules/evals/scoring.ts`) — pure expectation-vs-findings
 * metrics. No model is involved: a spying LLM adapter sits in the real run path
 * (the engine's output is fixed) and must record zero calls while a run scores.
 */
import { describe, it, expect, vi } from 'vitest';
import type { EvalExpectation, Finding } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import type { EvalsRepository } from '../src/modules/evals/repository.js';
import { EvalRunExecutor, type ReadyCase } from '../src/modules/evals/run-executor.js';
import { aggregate, matches, scoreCase, type AggregateInput } from '../src/modules/evals/scoring.js';

const FIXED_FINDING: Finding = {
  id: 'f1', severity: 'CRITICAL', category: 'security', title: 'Hardcoded key',
  file: 'a.ts', start_line: 2, end_line: 2, rationale: 'r', confidence: 0.9, kind: 'finding',
};

// The engine's answer is fixed, so whatever happens after it (scoring, aggregation,
// persistence) is the code under test. Everything else of reviewer-core stays real.
vi.mock('@devdigest/reviewer-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@devdigest/reviewer-core')>()),
  reviewPullRequest: vi.fn(async () => ({
    review: { verdict: 'comment', summary: 's', score: 50, findings: [FIXED_FINDING] },
    dropped: [],
    costUsd: 0.01,
  })),
}));

const mustFind = (file: string, start?: number, end?: number): EvalExpectation => ({
  kind: 'must_find',
  file,
  ...(start !== undefined ? { start_line: start } : {}),
  ...(end !== undefined ? { end_line: end } : {}),
});
const mustNot = (file: string, start?: number, end?: number): EvalExpectation => ({
  ...mustFind(file, start, end),
  kind: 'must_not_flag',
});
const finding = (file: string, start: number, end = start) => ({ file, start_line: start, end_line: end });

describe('matches', () => {
  it('needs the same file', () => {
    expect(matches(finding('a.ts', 5), mustFind('b.ts', 5, 5))).toBe(false);
  });
  it('reads a git-quoted finding path as the unquoted expectation path', () => {
    expect(matches(finding('"b/src/caf\\303\\251.ts"', 5), mustFind('src/café.ts', 5, 5))).toBe(true);
    expect(matches(finding('"b/src/caf\\303\\251.ts"', 5), mustFind('src/other.ts', 5, 5))).toBe(false);
  });
  it('matches any line when the expectation names none', () => {
    expect(matches(finding('a.ts', 99), mustFind('a.ts'))).toBe(true);
  });
  it('matches on overlapping ranges, not on disjoint ones', () => {
    const e = mustFind('a.ts', 10, 20);
    expect(matches(finding('a.ts', 20, 25), e)).toBe(true);
    expect(matches(finding('a.ts', 5, 10), e)).toBe(true);
    expect(matches(finding('a.ts', 12, 14), e)).toBe(true);
    expect(matches(finding('a.ts', 21, 25), e)).toBe(false);
    expect(matches(finding('a.ts', 1, 9), e)).toBe(false);
  });
  it('treats a single bound as that one line', () => {
    expect(matches(finding('a.ts', 7, 9), mustFind('a.ts', 8))).toBe(true);
    expect(matches(finding('a.ts', 9, 12), mustFind('a.ts', 8))).toBe(false);
  });
});

describe('scoreCase', () => {
  it('passes when every must_find is hit and no must_not_flag is', () => {
    const s = scoreCase([mustFind('a.ts', 1, 5), mustNot('b.ts')], [finding('a.ts', 3)], 0);
    expect(s).toEqual({ must_find_total: 1, must_find_hit: 1, kept: 1, noise: 0, dropped: 0, pass: true });
  });
  it('fails on a missed must_find', () => {
    const s = scoreCase([mustFind('a.ts', 1, 5)], [finding('a.ts', 40)], 2);
    expect(s).toMatchObject({ must_find_hit: 0, kept: 1, dropped: 2, pass: false });
  });
  it('counts a kept finding on a must_not_flag as noise and fails', () => {
    const s = scoreCase([mustFind('a.ts', 1, 5), mustNot('b.ts', 10, 12)], [finding('a.ts', 2), finding('b.ts', 11)], 0);
    expect(s).toMatchObject({ must_find_hit: 1, noise: 1, pass: false });
  });
  it('a must_not_flag-only case with no findings passes', () => {
    expect(scoreCase([mustNot('b.ts')], [], 0)).toMatchObject({ must_find_total: 0, pass: true });
  });
});

describe('aggregate', () => {
  const c = (o: Partial<AggregateInput>): AggregateInput => ({
    status: 'pass',
    must_find_total: 0,
    must_find_hit: 0,
    kept: 0,
    noise: 0,
    dropped: 0,
    ...o,
  });

  it('pools counts: recall 0.75 · precision 0.8 · citation 0.8', () => {
    const m = aggregate([
      c({ status: 'fail', must_find_total: 2, must_find_hit: 1, kept: 12, noise: 3, dropped: 4 }),
      c({ must_find_total: 2, must_find_hit: 2, kept: 8, noise: 1, dropped: 1 }),
    ]);
    expect(m.recall).toBe(0.75);
    expect(m.precision).toBe(0.8);
    expect(m.citation_accuracy).toBe(0.8);
    expect(m.passed).toBe(1);
  });

  it('skips errored cases', () => {
    const m = aggregate([
      c({ must_find_total: 1, must_find_hit: 1, kept: 1 }),
      c({ status: 'error', must_find_total: 5, must_find_hit: 0, kept: 9, noise: 9, dropped: 9 }),
    ]);
    expect(m).toEqual({ recall: 1, precision: 1, citation_accuracy: 1, passed: 1 });
  });

  it('gives null for a zero denominator, never 0 or 1', () => {
    expect(aggregate([])).toEqual({ recall: null, precision: null, citation_accuracy: null, passed: 0 });
    const onlyNegatives = aggregate([c({ must_find_total: 0, kept: 0, dropped: 0 })]);
    expect(onlyNegatives.recall).toBeNull();
    expect(onlyNegatives.precision).toBeNull();
    expect(onlyNegatives.citation_accuracy).toBeNull();
  });
});

describe('scoring is pure', () => {
  it('scores 50 cases in under 200 ms', () => {
    const exps = [mustFind('a.ts', 1, 10), mustNot('b.ts', 5, 6)];
    const kept = Array.from({ length: 20 }, (_, i) => finding(i % 2 ? 'a.ts' : 'c.ts', i + 1, i + 3));
    const start = performance.now();
    const outcomes = Array.from({ length: 50 }, () => ({ status: 'pass' as const, ...scoreCase(exps, kept, 1) }));
    aggregate(outcomes);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('a run scores and aggregates its cases with zero LLM calls (AC-33, NFR-1)', async () => {
    const spy = new MockLLMProvider('openai');
    const repo = {
      updateSetRunProgress: vi.fn(async () => {}),
      setLastResult: vi.fn(async () => {}),
      completeSetRun: vi.fn(async () => {}),
    };
    const diff = [
      'diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1,2 +1,3 @@', ' one', '+two', ' three',
    ].join('\n');
    const cases: ReadyCase[] = Array.from({ length: 5 }, (_, i) => ({
      id: `c${i}`,
      name: `case-${i}`,
      revision: 1,
      expectations: [mustFind('a.ts', 2, 2)],
      prTitle: null,
      prBody: null,
      diff: parseUnifiedDiff(diff),
    }));

    await new EvalRunExecutor(repo as unknown as EvalsRepository).runSet(
      'ws',
      'run',
      { llm: spy, systemPrompt: 'p', model: 'm', skills: [] },
      cases,
    );

    // The finished run really was scored (so the spy sat in a live path)…
    const done = (repo.completeSetRun.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(done).toMatchObject({ status: 'completed', recall: 1, precision: 1, passed: 5 });
    // …and scoring never reached for the model.
    expect(spy.calls).toHaveLength(0);
  });
});
