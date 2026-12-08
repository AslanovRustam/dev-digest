/**
 * L06 eval runs (Testcontainers pg): a set run end to end with a mocked model — metrics, the
 * agent snapshot, per-case errors, 409 / 422 refusals, "run all", the dashboard read, the shared
 * start limiter (NFR-4) and the boot reaper (NFR-6).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Review, StructuredRequest } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  stripeKey: "sk_live_xxx"',
  '   redisUrl: x,',
].join('\n');

/** One finding that survives grounding (line 11) and one that does not (line 999). */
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
    {
      id: 'f-gone', severity: 'WARNING', category: 'bug', title: 'Phantom',
      file: 'src/config.ts', start_line: 999, end_line: 999, rationale: 'Not in the diff.',
      confidence: 0.5, kind: 'finding',
    },
  ],
};

/** A mock model that can be held back (`gate`) or made to fail on a marker in the prompt. */
class TestLLM extends MockLLMProvider {
  gate: Promise<void> = Promise.resolve();
  failOn: string | null = null;
  /** Calls that reached the model (counted before the gate). */
  reached = 0;
  override async completeStructured<T>(req: StructuredRequest<T>) {
    this.reached++;
    await this.gate;
    const text = req.messages.map((m) => m.content).join('\n');
    if (this.failOn && text.includes(this.failOn)) throw new Error('model exploded');
    return super.completeStructured(req);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const expectation = (kind: 'must_find' | 'must_not_flag') => ({ kind, file: 'src/config.ts', start_line: 11, end_line: 11 });

d('L06 eval runs (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let seq = 0;
  const llm = new TestLLM('openai', { structured: REVIEW });
  const overrides = () => ({
    embedder: new MockEmbedder(),
    git: new MockGitClient({ diff: '' }),
    github: new MockGitHubClient(),
    secrets: new MockSecretsProvider({}),
    // An unforeseen provider failure (not a missing key): resolving `openrouter` throws.
    llm: {
      openai: llm,
      get openrouter(): never {
        throw new Error('provider exploded');
      },
    },
  });
  const config = (nodeEnv: 'test' | 'development') =>
    loadConfig({ ...process.env, NODE_ENV: nodeEnv } as NodeJS.ProcessEnv);

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    otherWorkspaceId = other!.id;
    app = await buildApp({ config: config('test'), db: pg.handle.db, overrides: overrides() });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newAgent(o: { provider?: 'openai' | 'anthropic' | 'openrouter'; enabled?: boolean; ws?: string } = {}) {
    const [row] = await pg.handle.db
      .insert(t.agents)
      .values({
        workspaceId: o.ws ?? workspaceId,
        name: `run-agent-${seq++}`,
        provider: o.provider ?? 'openai',
        model: 'gpt-4o',
        systemPrompt: 'You are the eval test reviewer.',
        enabled: o.enabled ?? true,
      })
      .returning();
    return row!;
  }

  async function newCase(
    agentId: string,
    o: { name?: string; kind?: 'must_find' | 'must_not_flag'; prTitle?: string } = {},
  ) {
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: {
        name: o.name ?? `case-${seq++}`,
        input_diff: DIFF,
        pr_title: o.prTitle ?? 'Add key',
        pr_body: 'Closes #9',
        expectations: [expectation(o.kind ?? 'must_find')],
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; name: string };
  }

  const startRun = (agentId: string) => app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
  const getRun = async (id: string) => (await app.inject({ method: 'GET', url: `/eval-runs/${id}` })).json();
  async function settled(id: string) {
    for (let i = 0; i < 400; i++) {
      const run = await getRun(id);
      if (run.status !== 'running') return run;
      await sleep(25);
    }
    throw new Error('set run did not finish');
  }
  const setRunRows = (agentId: string) =>
    pg.handle.db.select().from(t.evalSetRuns).where(eq(t.evalSetRuns.agentId, agentId));

  // ---- NFR-4: first, while no case exists, so "run all" starts nothing ---------

  it('NFR-4: the two start routes share one counter — the 11th start is 429', async () => {
    const live = await buildApp({ config: config('development'), db: pg.handle.db, overrides: overrides() });
    try {
      const agent = await newAgent();
      const codes: number[] = [];
      for (let i = 0; i < 6; i++) {
        codes.push((await live.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` })).statusCode);
      }
      for (let i = 0; i < 5; i++) {
        codes.push((await live.inject({ method: 'POST', url: '/eval-runs/run-all' })).statusCode);
      }
      expect(codes.slice(0, 10).every((c) => c !== 429)).toBe(true);
      expect(codes[10]).toBe(429);
      const limited = await live.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
      expect(limited.statusCode).toBe(429);
      expect(limited.json().error.code).toBe('rate_limited');
    } finally {
      await live.close();
    }
  });

  // ---- a set run ---------------------------------------------------------------

  it('AC-19/23/25: a set run scores each case, snapshots the agent and hands the engine one call per case', async () => {
    const agent = await newAgent();
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId, name: 'Eval skill', description: 'd', type: 'custom', source: 'manual', body: 'SKILL-BODY-MARKER' })
      .returning();
    await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: skill!.id, order: 0 });
    const pass = await newCase(agent.id, { kind: 'must_find' });
    const fail = await newCase(agent.id, { kind: 'must_not_flag' });
    llm.calls.length = 0;

    const res = await startRun(agent.id);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ status: 'running', cases_total: 2 });
    const run = await settled(res.json().id);

    expect(run).toMatchObject({
      status: 'completed',
      cases_done: 2,
      cases_total: 2,
      recall: 1,
      precision: 0.5,
      citation_accuracy: 0.5,
      passed: 1,
      agent_id: agent.id,
      agent_version: 1,
      provider: 'openai',
      model: 'gpt-4o',
      system_prompt: 'You are the eval test reviewer.',
      skill_versions: [{ skill_id: skill!.id, name: 'Eval skill', version: 1 }],
    });
    expect(run.cost_usd).toBeGreaterThan(0);
    expect(run.duration_ms).toBeGreaterThanOrEqual(0);
    const byId = new Map(run.results.map((r: { case_id: string }) => [r.case_id, r]));
    expect(byId.get(pass.id)).toMatchObject({ status: 'pass', must_find_hit: 1, kept: 1, dropped: 1, noise: 0 });
    expect(byId.get(fail.id)).toMatchObject({ status: 'fail', kept: 1, noise: 1 });

    // NFR-2 / AC-23: one structured call per case; the prompt has the agent's prompt, skill and diff
    const structured = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(structured).toHaveLength(2);
    const prompt = (structured[0]!.req as StructuredRequest<unknown>).messages.map((m) => m.content).join('\n');
    expect(prompt).toContain('You are the eval test reviewer.');
    expect(prompt).toContain('SKILL-BODY-MARKER');
    expect(prompt).toContain('stripeKey');
    expect(prompt).toContain('Closes #9');

    // the cases remember the set result; later agent edits never rewrite the run
    const view = (await app.inject({ method: 'GET', url: `/eval-cases/${pass.id}` })).json();
    expect(view.last_result).toMatchObject({ status: 'pass', source: 'set', expected_count: 1, actual_count: 1 });
    await pg.handle.db.update(t.agents).set({ systemPrompt: 'changed', version: 2 }).where(eq(t.agents.id, agent.id));
    expect((await getRun(run.id)).system_prompt).toBe('You are the eval test reviewer.');

    const history = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` })).json();
    expect(history).toMatchObject({ agent_id: agent.id, cases_total: 2 });
    expect(history.runs).toHaveLength(1);
    expect(history.runs[0]).toMatchObject({ id: run.id, agent_version: 1 });
    expect(history.runs[0].system_prompt).toBeUndefined();
  });

  it('AC-25: a case whose review fails is an error; the rest finish as "completed with errors"', async () => {
    const agent = await newAgent();
    await newCase(agent.id, { name: 'good' });
    const boom = await newCase(agent.id, { name: 'boom', prTitle: 'BOOM-MARKER' });
    llm.failOn = 'BOOM-MARKER';
    try {
      const run = await settled((await startRun(agent.id)).json().id);
      expect(run.status).toBe('completed_with_errors');
      expect(run.cases_done).toBe(2);
      const failed = run.results.find((r: { case_id: string }) => r.case_id === boom.id);
      expect(failed).toMatchObject({ status: 'error', error: 'model exploded', kept: 0 });
      // an error is not a miss: the metrics come from the good case alone
      expect(run).toMatchObject({ recall: 1, precision: 1, passed: 1 });
      const view = (await app.inject({ method: 'GET', url: `/eval-cases/${boom.id}` })).json();
      expect(view.last_result).toMatchObject({ status: 'error', source: 'set' });
    } finally {
      llm.failOn = null;
    }
  });

  it('AC-21: a second start, and a single-case run, answer 409 while the agent\'s set run runs', async () => {
    const agent = await newAgent();
    const c = await newCase(agent.id);
    let release!: () => void;
    llm.gate = new Promise<void>((r) => (release = r));
    try {
      const first = await startRun(agent.id);
      expect(first.statusCode).toBe(202);
      const second = await startRun(agent.id);
      expect(second.statusCode).toBe(409);
      expect(second.json().error.message).toBe('An eval run is already in progress');
      expect((await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/run` })).statusCode).toBe(409);
      expect(await setRunRows(agent.id)).toHaveLength(1);
      const running = await getRun(first.json().id);
      expect(running).toMatchObject({ status: 'running', cases_done: 0, cases_total: 1 });
      release();
      expect((await settled(first.json().id)).status).toBe('completed');
      // once finished, a new run may start
      const again = await startRun(agent.id);
      expect(again.statusCode).toBe(202);
      await settled(again.json().id);
    } finally {
      release();
      llm.gate = Promise.resolve();
    }
  });

  it('AC-22: no cases → 422 "No eval cases to run", and no run row', async () => {
    const agent = await newAgent();
    const res = await startRun(agent.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toBe('No eval cases to run');
    expect(await setRunRows(agent.id)).toHaveLength(0);
  });

  it('AC-26: a provider without credentials → 422 naming it, and no run row', async () => {
    const agent = await newAgent({ provider: 'anthropic' });
    await newCase(agent.id);
    const res = await startRun(agent.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'provider_not_configured', details: { provider: 'anthropic' } });
    expect(res.json().error.message).toContain('anthropic');
    expect(await setRunRows(agent.id)).toHaveLength(0);
  });

  it('unknown and foreign agents, runs and cases are 404', async () => {
    const foreign = await newAgent({ ws: otherWorkspaceId });
    expect((await startRun(foreign.id)).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/agents/${foreign.id}/eval-runs` })).statusCode).toBe(404);
    const [run] = await pg.handle.db
      .insert(t.evalSetRuns)
      .values({
        workspaceId: otherWorkspaceId, agentId: foreign.id, agentVersion: 1, provider: 'openai', model: 'm',
        systemPrompt: 'p', status: 'completed', casesTotal: 1,
      })
      .returning();
    expect((await app.inject({ method: 'GET', url: `/eval-runs/${run!.id}` })).statusCode).toBe(404);
    const [row] = await pg.handle.db
      .insert(t.evalCases)
      .values({ workspaceId: otherWorkspaceId, ownerKind: 'agent', ownerId: foreign.id, name: 'x', inputDiff: DIFF, expectedOutput: [] })
      .returning();
    expect((await app.inject({ method: 'POST', url: `/eval-cases/${row!.id}/run` })).statusCode).toBe(404);
  });

  // ---- one case ----------------------------------------------------------------

  it('AC-17: running one case writes eval_runs and last_result only — no set run, no history', async () => {
    const agent = await newAgent();
    const c = await newCase(agent.id);
    const res = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/run` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'pass', expected_count: 1, actual_count: 1 });
    expect(res.json().findings).toHaveLength(1);

    const runs = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.caseId, c.id));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ pass: true, recall: 1, precision: 1 });
    expect(await setRunRows(agent.id)).toHaveLength(0);
    const view = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    expect(view.last_result).toMatchObject({ status: 'pass', source: 'single' });
    const history = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` })).json();
    expect(history.runs).toHaveLength(0);
  });

  it('a single run whose review fails answers 200 with status "error" and records it', async () => {
    const agent = await newAgent();
    const c = await newCase(agent.id, { prTitle: 'BOOM-MARKER' });
    llm.failOn = 'BOOM-MARKER';
    try {
      const res = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/run` });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ status: 'error', actual_count: 0, error: 'model exploded' });
      const [run] = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.caseId, c.id));
      expect(run!.pass).toBeNull();
      expect(((await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json()).last_result.status).toBe('error');
    } finally {
      llm.failOn = null;
    }
  });

  /** Hold the model, start one single run, run `during` while it is in flight, then release it. */
  async function singleRunWhile(caseId: string, during: () => Promise<unknown>) {
    let release!: () => void;
    const before = llm.reached;
    llm.gate = new Promise<void>((r) => (release = r));
    try {
      const pending = app.inject({ method: 'POST', url: `/eval-cases/${caseId}/run` });
      for (let i = 0; i < 200 && llm.reached === before; i++) await sleep(25);
      expect(llm.reached).toBeGreaterThan(before);
      await during();
      release();
      return await pending;
    } finally {
      release();
      llm.gate = Promise.resolve();
    }
  }

  it('R-45: a case deleted while its single run is in flight answers 404 and records no run', async () => {
    const agent = await newAgent();
    const c = await newCase(agent.id);
    const res = await singleRunWhile(c.id, () => app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` }));
    expect(res.statusCode).toBe(404);
    expect(await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.caseId, c.id))).toHaveLength(0);
  });

  it('R-43: a case edited while its single run is in flight keeps no last_result', async () => {
    const agent = await newAgent();
    const c = await newCase(agent.id);
    const res = await singleRunWhile(c.id, async () => {
      const edit = await app.inject({
        method: 'PUT',
        url: `/eval-cases/${c.id}`,
        payload: { name: c.name, input_diff: DIFF, expectations: [expectation('must_find')] },
      });
      expect(edit.statusCode).toBe(200);
    });
    expect(res.statusCode).toBe(200);
    const view = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    expect(view).toMatchObject({ revision: 2, last_result: null });
  });

  // ---- run all, dashboard --------------------------------------------------------

  it('AC-42: run all starts what can start and says why the rest did not', async () => {
    const ok = await newAgent();
    await newCase(ok.id);
    const busy = await newAgent();
    await newCase(busy.id);
    await pg.handle.db.insert(t.evalSetRuns).values({
      workspaceId, agentId: busy.id, agentVersion: 1, provider: 'openai', model: 'm', systemPrompt: 'p', casesTotal: 1,
    });
    const empty = await newAgent();
    const noKey = await newAgent({ provider: 'anthropic' });
    await newCase(noKey.id);
    const off = await newAgent({ enabled: false });
    await newCase(off.id);

    const res = await app.inject({ method: 'POST', url: '/eval-runs/run-all' });
    expect(res.statusCode).toBe(202);
    const body = res.json() as { started: string[]; skipped: { agent_id: string; reason: string }[] };
    expect(body.started).toContain(ok.id);
    const reason = (id: string) => body.skipped.find((s) => s.agent_id === id)?.reason;
    expect(reason(busy.id)).toBe('already_running');
    expect(reason(empty.id)).toBe('no_cases');
    expect(reason(noKey.id)).toBe('no_credentials');
    expect([...body.started, ...body.skipped.map((s) => s.agent_id)]).not.toContain(off.id);

    const [run] = await setRunRows(ok.id);
    expect((await settled(run!.id)).status).toBe('completed');
    // the hand-made "running" row of `busy` must not outlive this test
    await pg.handle.db
      .update(t.evalSetRuns)
      .set({ status: 'failed' })
      .where(and(eq(t.evalSetRuns.agentId, busy.id), eq(t.evalSetRuns.status, 'running')));
  });

  it('R-20: one agent that throws is skipped with reason "error"; the others still start', async () => {
    const broken = await newAgent({ provider: 'openrouter' });
    await newCase(broken.id);
    const ok = await newAgent();
    await newCase(ok.id);

    const res = await app.inject({ method: 'POST', url: '/eval-runs/run-all' });
    expect(res.statusCode).toBe(202);
    const body = res.json() as { started: string[]; skipped: { agent_id: string; reason: string }[] };
    expect(body.skipped.find((s) => s.agent_id === broken.id)?.reason).toBe('error');
    expect(body.started).toContain(ok.id);
    expect(body.started).not.toContain(broken.id);

    const [run] = await setRunRows(ok.id);
    expect((await settled(run!.id)).status).toBe('completed');
  });

  it('NFR-3: the dashboard lists agents with cases, 20 runs each, and the newest 20 overall', async () => {
    const mine = [];
    for (let i = 0; i < 10; i++) {
      const a = await newAgent();
      await pg.handle.db.insert(t.evalCases).values({
        workspaceId, ownerKind: 'agent', ownerId: a.id, name: 'c', inputDiff: DIFF, expectedOutput: [],
      });
      mine.push(a);
    }
    const bare = await newAgent();
    const now = Date.now();
    await pg.handle.db.insert(t.evalSetRuns).values(
      mine.flatMap((a, ai) =>
        Array.from({ length: 25 }, (_, i) => ({
          workspaceId, agentId: a.id, agentVersion: 1, provider: 'openai', model: 'm', systemPrompt: 'p',
          status: 'completed' as const, casesTotal: 1, casesDone: 1, recall: 1,
          startedAt: new Date(now + 60_000 + (ai * 25 + i) * 1000),
        })),
      ),
    );

    const started = Date.now();
    const res = await app.inject({ method: 'GET', url: '/eval/dashboard' });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(res.statusCode).toBe(200);
    const dash = res.json();
    const ids = dash.agents.map((a: { agent_id: string }) => a.agent_id);
    expect(ids).toEqual(expect.arrayContaining(mine.map((a) => a.id)));
    expect(ids).not.toContain(bare.id);
    for (const a of mine) {
      const row = dash.agents.find((x: { agent_id: string }) => x.agent_id === a.id);
      expect(row).toMatchObject({ cases_total: 1, enabled: true, model: 'gpt-4o' });
      expect(row.runs).toHaveLength(20);
    }
    expect(dash.recent_runs).toHaveLength(20);
    const times = dash.recent_runs.map((r: { started_at: string }) => Date.parse(r.started_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(dash.recent_runs[0].agent_name).toMatch(/^run-agent-/);
  });

  // ---- NFR-6: last, it reaps every `running` row --------------------------------

  it('NFR-6 / AC-50: booting marks a set run left "running" as failed', async () => {
    const agent = await newAgent();
    const [run] = await pg.handle.db
      .insert(t.evalSetRuns)
      .values({ workspaceId, agentId: agent.id, agentVersion: 1, provider: 'openai', model: 'm', systemPrompt: 'p', casesTotal: 3, casesDone: 1 })
      .returning();
    const reboot = await buildApp({ config: config('test'), db: pg.handle.db, overrides: overrides() });
    try {
      const after = (await reboot.inject({ method: 'GET', url: `/eval-runs/${run!.id}` })).json();
      expect(after).toMatchObject({ status: 'failed', cases_done: 1 });
      expect(after.finished_at).toBeTruthy();
    } finally {
      await reboot.close();
    }
  });
});
