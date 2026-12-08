/**
 * L06 eval cases (Testcontainers pg): CRUD under an agent, the case-from-finding
 * flow (decision → kind, 409, moved diff, other workspace) and that deleting a
 * case leaves past set runs alone.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { EvalsRepository } from '../src/modules/evals/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const HEAD = 'a1b2c3d4e5f6';
const PATCH_A = '@@ -10,3 +10,4 @@ function boot() {\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
const PATCH_B = '@@ -1,2 +1,3 @@\n import a\n+import b\n export {}';
const DIFF = [
  'diff --git a/src/config.ts b/src/config.ts',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -10,3 +10,4 @@',
  '   port: 3000,',
  '+  stripeKey: "sk_live_xxx"',
  '   redisUrl: x,',
].join('\n');

const expectation = (o: Record<string, unknown> = {}) => ({
  kind: 'must_find',
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  ...o,
});
const body = (o: Record<string, unknown> = {}) => ({
  name: 'case-a',
  input_diff: DIFF,
  pr_title: 'Add key',
  pr_body: 'Closes #9',
  expectations: [expectation()],
  ...o,
});

d('L06 eval cases (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    otherWorkspaceId = other!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({ diff: '' }), github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newAgent(ws = workspaceId) {
    const [row] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws, name: `eval-agent-${seq++}`, provider: 'openai', model: 'gpt-4o', systemPrompt: 'review' })
      .returning();
    return row!;
  }

  /** A PR (files in pr_files, no clone), a review by `agentId`, and one finding on src/config.ts:11. */
  async function newFinding(
    opts: { agentId?: string | null; ws?: string; decision?: 'accept' | 'dismiss' | null; startLine?: number; title?: string } = {},
  ) {
    const ws = opts.ws ?? workspaceId;
    const name = `evals-repo-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws, repoId: repo!.id, number: 3, title: 'Add key', author: 'a', branch: 'feat/k',
        base: 'main', headSha: HEAD, status: 'needs_review', body: 'Closes #9',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH_A },
      { prId: pr!.id, path: 'src/other.ts', additions: 1, deletions: 0, patch: PATCH_B },
    ]);
    const [review] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId: ws, prId: pr!.id, kind: 'review', agentId: opts.agentId ?? null, verdict: 'comment', summary: 's', score: 50, model: 'm' })
      .returning();
    const decision = opts.decision === undefined ? 'accept' : opts.decision;
    const [finding] = await pg.handle.db
      .insert(t.findings)
      .values({
        reviewId: review!.id, file: 'src/config.ts', startLine: opts.startLine ?? 11, endLine: opts.startLine ?? 11,
        severity: 'CRITICAL', category: 'security', title: opts.title ?? 'Hardcoded key', rationale: 'r', confidence: 0.9,
        ...(decision === 'accept' ? { acceptedAt: new Date() } : decision === 'dismiss' ? { dismissedAt: new Date() } : {}),
      })
      .returning();
    return { finding: finding!, review: review!, pr: pr! };
  }

  const fromFinding = (id: string) => app.inject({ method: 'POST', url: `/findings/${id}/eval-case` });
  const casesRows = (agentId: string) => pg.handle.db.select().from(t.evalCases).where(eq(t.evalCases.ownerId, agentId));

  // ---- case from a finding ----------------------------------------------

  it('an accepted finding becomes a must_find case with only its file, the PR text and one expectation', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding({ agentId: agent.id, title: 'Hardcoded Stripe key!' });
    const res = await fromFinding(finding.id);
    expect(res.statusCode).toBe(201);
    const c = res.json();
    expect(c).toMatchObject({
      agent_id: agent.id,
      name: 'hardcoded-stripe-key',
      kind: 'must_find',
      pr_title: 'Add key',
      pr_body: 'Closes #9',
      files: ['src/config.ts'],
      source_finding_id: finding.id,
      revision: 1,
    });
    expect(c.input_diff).toContain('stripeKey');
    expect(c.input_diff).not.toContain('src/other.ts');
    expect(c.expectations).toEqual([
      { kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11, severity: 'CRITICAL', category: 'security', title: 'Hardcoded Stripe key!' },
    ]);
  });

  it('a dismissed finding becomes a must_not_flag case', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding({ agentId: agent.id, decision: 'dismiss' });
    const c = (await fromFinding(finding.id)).json();
    expect(c.kind).toBe('must_not_flag');
    expect(c.expectations[0].kind).toBe('must_not_flag');
  });

  it('a case keeps its expectation when the finding is dismissed afterwards (AC-7)', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding({ agentId: agent.id });
    const created = (await fromFinding(finding.id)).json();
    expect(created.expectations[0].kind).toBe('must_find');

    const dismissed = await app.inject({ method: 'POST', url: `/findings/${finding.id}/dismiss` });
    expect(dismissed.statusCode).toBe(200);

    const read = await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` });
    expect(read.statusCode).toBe(200);
    expect(read.json().expectations[0].kind).toBe('must_find');
    expect(read.json().kind).toBe('must_find');
  });

  it('numbers the name when two findings share a title', async () => {
    const agent = await newAgent();
    const one = await newFinding({ agentId: agent.id, title: 'Same title' });
    const two = await newFinding({ agentId: agent.id, title: 'Same title' });
    expect((await fromFinding(one.finding.id)).json().name).toBe('same-title');
    expect((await fromFinding(two.finding.id)).json().name).toBe('same-title-2');
  });

  it('refuses an undecided finding, or one whose review has no agent, with 422 and no write', async () => {
    const agent = await newAgent();
    const undecided = await newFinding({ agentId: agent.id, decision: null });
    expect((await fromFinding(undecided.finding.id)).statusCode).toBe(422);
    const noAgent = await newFinding({ agentId: null });
    expect((await fromFinding(noAgent.finding.id)).statusCode).toBe(422);
    expect(await casesRows(agent.id)).toHaveLength(0);
  });

  it('a second request answers 409 with the existing case id, and the review lists the link', async () => {
    const agent = await newAgent();
    const { finding, review } = await newFinding({ agentId: agent.id });
    const first = (await fromFinding(finding.id)).json();
    const again = await fromFinding(finding.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toMatchObject({ code: 'eval_case_exists', details: { case_id: first.id } });
    expect(await casesRows(agent.id)).toHaveLength(1);

    const links = await app.inject({ method: 'GET', url: `/reviews/${review.id}/eval-cases` });
    expect(links.statusCode).toBe(200);
    expect(links.json()).toEqual([{ finding_id: finding.id, case_id: first.id, agent_id: agent.id }]);
  });

  it('422 "diff changed" and no write when the finding lines are no longer in the PR diff', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding({ agentId: agent.id, startLine: 400 });
    const res = await fromFinding(finding.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toContain('diff changed');
    expect(await casesRows(agent.id)).toHaveLength(0);
  });

  it('a finding of another workspace is a 404, and its review links too', async () => {
    const agent = await newAgent(otherWorkspaceId);
    const { finding, review } = await newFinding({ agentId: agent.id, ws: otherWorkspaceId });
    expect((await fromFinding(finding.id)).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/reviews/${review.id}/eval-cases` })).statusCode).toBe(404);
    expect(await casesRows(agent.id)).toHaveLength(0);
  });

  // ---- CRUD ----------------------------------------------------------------

  it('creates, lists (no diff / body), reads, updates (revision + 1) and deletes a case', async () => {
    const agent = await newAgent();
    const created = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body() });
    expect(created.statusCode).toBe(201);
    const c = created.json();
    expect(c).toMatchObject({ name: 'case-a', kind: 'must_find', files: ['src/config.ts'], revision: 1, last_result: null });

    const list = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-cases` })).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: c.id, name: 'case-a', pr_title: 'Add key' });
    expect(list[0]).not.toHaveProperty('input_diff');
    expect(list[0]).not.toHaveProperty('pr_body');

    const got = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    expect(got.input_diff).toBe(DIFF);
    expect(got.pr_body).toBe('Closes #9');

    const put = await app.inject({
      method: 'PUT',
      url: `/eval-cases/${c.id}`,
      payload: body({ name: 'case-b', expectations: [expectation(), expectation({ kind: 'must_not_flag', file: 'src/other.ts' })] }),
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ id: c.id, name: 'case-b', kind: 'mixed', revision: 2 });

    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).statusCode).toBe(404);
  });

  it('R-43: editing a case clears its last_result; a result of an older revision is not written', async () => {
    const agent = await newAgent();
    const created = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body() })).json();
    const repo = new EvalsRepository(pg.handle.db);
    const result = { status: 'pass' as const, expected_count: 1, actual_count: 1, ran_at: new Date().toISOString(), source: 'single' as const };

    await repo.setLastResult(workspaceId, created.id, 1, result);
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` })).json().last_result).toMatchObject({ status: 'pass' });

    const put = await app.inject({ method: 'PUT', url: `/eval-cases/${created.id}`, payload: body({ pr_title: 'Add key, v2' }) });
    expect(put.json()).toMatchObject({ revision: 2, last_result: null });

    await repo.setLastResult(workspaceId, created.id, 1, result); // a run of revision 1 finishing late
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` })).json().last_result).toBeNull();
    await repo.setLastResult(workspaceId, created.id, 2, result);
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` })).json().last_result).toMatchObject({ status: 'pass' });
  });

  it('R-53: a rename (or an unchanged save) keeps the revision and the last_result', async () => {
    const agent = await newAgent();
    const created = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body() })).json();
    const repo = new EvalsRepository(pg.handle.db);
    const result = { status: 'pass' as const, expected_count: 1, actual_count: 1, ran_at: new Date().toISOString(), source: 'single' as const };
    await repo.setLastResult(workspaceId, created.id, 1, result);

    const renamed = await app.inject({ method: 'PUT', url: `/eval-cases/${created.id}`, payload: body({ name: 'case-renamed' }) });
    expect(renamed.json()).toMatchObject({ name: 'case-renamed', revision: 1, last_result: { status: 'pass' } });
    const same = await app.inject({ method: 'PUT', url: `/eval-cases/${created.id}`, payload: body({ name: 'case-renamed' }) });
    expect(same.json()).toMatchObject({ revision: 1, last_result: { status: 'pass' } });

    const expEdit = await app.inject({
      method: 'PUT',
      url: `/eval-cases/${created.id}`,
      payload: body({ name: 'case-renamed', expectations: [expectation({ end_line: 12 })] }),
    });
    expect(expEdit.json()).toMatchObject({ revision: 2, last_result: null });
  });

  it('a duplicate name under the same agent is 422 on create and on update', async () => {
    const agent = await newAgent();
    const url = `/agents/${agent.id}/eval-cases`;
    await app.inject({ method: 'POST', url, payload: body({ name: 'one' }) });
    const two = (await app.inject({ method: 'POST', url, payload: body({ name: 'two' }) })).json();
    expect((await app.inject({ method: 'POST', url, payload: body({ name: 'one' }) })).statusCode).toBe(422);
    const put = await app.inject({ method: 'PUT', url: `/eval-cases/${two.id}`, payload: body({ name: 'one' }) });
    expect(put.statusCode).toBe(422);
    // the same name under another agent is fine
    const other = await newAgent();
    expect((await app.inject({ method: 'POST', url: `/agents/${other.id}/eval-cases`, payload: body({ name: 'one' }) })).statusCode).toBe(201);
  });

  it('rejects a diff over 200 KB with 422 on create and update; no row is written', async () => {
    const agent = await newAgent();
    const big = `${DIFF}\n+${'x'.repeat(204_800)}`;
    const url = `/agents/${agent.id}/eval-cases`;
    expect((await app.inject({ method: 'POST', url, payload: body({ input_diff: big }) })).statusCode).toBe(422);
    expect(await casesRows(agent.id)).toHaveLength(0);
    const c = (await app.inject({ method: 'POST', url, payload: body() })).json();
    const put = await app.inject({ method: 'PUT', url: `/eval-cases/${c.id}`, payload: body({ input_diff: big }) });
    expect(put.statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json().revision).toBe(1);
  });

  it('validates the body at the edge (no expectations, inverted range) with 422', async () => {
    const agent = await newAgent();
    const url = `/agents/${agent.id}/eval-cases`;
    expect((await app.inject({ method: 'POST', url, payload: body({ expectations: [] }) })).statusCode).toBe(422);
    const inverted = body({ expectations: [expectation({ start_line: 9, end_line: 3 })] });
    expect((await app.inject({ method: 'POST', url, payload: inverted })).statusCode).toBe(422);
  });

  it('cases are invisible across workspaces and for a deleted agent', async () => {
    const mine = await newAgent();
    const c = (await app.inject({ method: 'POST', url: `/agents/${mine.id}/eval-cases`, payload: body() })).json();

    const foreign = await newAgent(otherWorkspaceId);
    expect((await app.inject({ method: 'GET', url: `/agents/${foreign.id}/eval-cases` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/agents/${foreign.id}/eval-cases`, payload: body() })).statusCode).toBe(404);

    // a case row of the other workspace (owner = foreign agent) is not reachable
    const [row] = await pg.handle.db
      .insert(t.evalCases)
      .values({ workspaceId: otherWorkspaceId, ownerKind: 'agent', ownerId: foreign.id, name: 'x', inputDiff: DIFF, expectedOutput: [] })
      .returning();
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${row!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PUT', url: `/eval-cases/${row!.id}`, payload: body() })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${row!.id}` })).statusCode).toBe(404);

    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, mine.id));
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).statusCode).toBe(404);
  });

  it('deleting a case leaves past set runs and their outcomes untouched', async () => {
    const agent = await newAgent();
    const c = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body() })).json();
    const outcome = {
      case_id: c.id, case_name: 'case-a', case_revision: 1, status: 'pass', expected_count: 1, actual_count: 1,
      must_find_total: 1, must_find_hit: 1, kept: 1, noise: 0, dropped: 0,
    };
    const [run] = await pg.handle.db
      .insert(t.evalSetRuns)
      .values({
        workspaceId, agentId: agent.id, agentVersion: 1, provider: 'openai', model: 'gpt-4o', systemPrompt: 'review',
        status: 'completed', casesTotal: 1, casesDone: 1, results: [outcome], recall: 1, precision: 1, citationAccuracy: 1, passed: 1,
      })
      .returning();
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).statusCode).toBe(200);
    const [after] = await pg.handle.db.select().from(t.evalSetRuns).where(eq(t.evalSetRuns.id, run!.id));
    expect(after).toMatchObject({ status: 'completed', casesTotal: 1, recall: 1 });
    expect(after!.results).toEqual([outcome]);
  });
});
