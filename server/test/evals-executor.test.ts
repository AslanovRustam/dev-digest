/**
 * Eval run executor (`modules/evals/run-executor.ts`) with a fake repository — no DB.
 * Unreadable expectations are an error outcome (never a pass), a hung model ends in an
 * `error` case at the deadline, and a set run with an errored case reports no cost.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { EvalExpectation, Review, StructuredRequest } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { CASE_TIMEOUT_MS } from '../src/modules/evals/constants.js';
import type { EvalsRepository } from '../src/modules/evals/repository.js';
import { EvalRunExecutor, type EvalAgentSetup, type ReadyCase } from '../src/modules/evals/run-executor.js';

const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  stripeKey: "sk_live_xxx"',
  '   redisUrl: x,',
].join('\n');

const REVIEW: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret.',
  score: 40,
  findings: [
    {
      id: 'f-ok', severity: 'CRITICAL', category: 'security', title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts', start_line: 11, end_line: 11, rationale: 'A live key is committed.',
      suggestion: 'Use an env var.', confidence: 0.95, kind: 'finding',
    },
  ],
};

const mustFind: EvalExpectation = { kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 };

const readyCase = (id: string, expectations: EvalExpectation[] | null): ReadyCase => ({
  id,
  name: `case-${id}`,
  revision: 1,
  expectations,
  prTitle: null,
  prBody: null,
  diff: parseUnifiedDiff(DIFF),
});

const setupWith = (llm: MockLLMProvider): EvalAgentSetup => ({
  llm,
  systemPrompt: 'review',
  model: 'gpt-4o',
  skills: [],
});

/** The three repository writes a set run makes; everything else is out of its path. */
function fakeRepo() {
  const repo = {
    updateSetRunProgress: vi.fn(async () => {}),
    setLastResult: vi.fn(async () => {}),
    completeSetRun: vi.fn(async () => {}),
  };
  return { repo, asRepo: repo as unknown as EvalsRepository };
}

/** A model that never answers — the engine call stays pending. */
class HangingLLM extends MockLLMProvider {
  override completeStructured<T>(_req: StructuredRequest<T>): Promise<never> {
    return new Promise<never>(() => {});
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('unreadable expectations', () => {
  it('a case run is an error, not a pass, and the model is never called', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const run = await new EvalRunExecutor(fakeRepo().asRepo).runCase(setupWith(llm), readyCase('a', null));
    expect(run.status).toBe('error');
    expect(run.error).toContain('could not be read');
    expect(run.score).toBeNull();
    expect(llm.calls).toHaveLength(0);
  });

  it('a set run records the error outcome and keeps it out of the metrics', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const { repo, asRepo } = fakeRepo();
    await new EvalRunExecutor(asRepo).runSet('ws', 'run-1', setupWith(llm), [
      readyCase('ok', [mustFind]),
      readyCase('bad', null),
    ]);
    // Only the readable case reached the model.
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
    const done = (repo.completeSetRun.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    const results = done.results as { case_id: string; status: string; must_find_total: number }[];
    expect(results.map((r) => [r.case_id, r.status])).toEqual([
      ['ok', 'pass'],
      ['bad', 'error'],
    ]);
    expect(done.status).toBe('completed_with_errors');
    expect(done).toMatchObject({ recall: 1, passed: 1 });
  });
});

describe('cost of a set run', () => {
  it('is null when any case errored, and the sum otherwise', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const withError = fakeRepo();
    await new EvalRunExecutor(withError.asRepo).runSet('ws', 'r1', setupWith(llm), [
      readyCase('ok', [mustFind]),
      readyCase('bad', null),
    ]);
    expect((withError.repo.completeSetRun.mock.calls[0] as unknown as [string, { costUsd: unknown }])[1].costUsd).toBeNull();

    const clean = fakeRepo();
    await new EvalRunExecutor(clean.asRepo).runSet('ws', 'r2', setupWith(llm), [readyCase('ok', [mustFind])]);
    expect((clean.repo.completeSetRun.mock.calls[0] as unknown as [string, { costUsd: unknown }])[1].costUsd).toBeCloseTo(0.001);
  });
});

describe('case timeout (AC-25)', () => {
  it('a model that never answers leaves the case as an error at the deadline', async () => {
    vi.useFakeTimers();
    const llm = new HangingLLM('openai', { structured: REVIEW });
    const pending = new EvalRunExecutor(fakeRepo().asRepo).runCase(setupWith(llm), readyCase('slow', [mustFind]));
    await vi.advanceTimersByTimeAsync(CASE_TIMEOUT_MS);
    const run = await pending;
    expect(run.status).toBe('error');
    expect(run.error).toContain('timed out');
    expect(run.cost_usd).toBeNull();
  });
});
