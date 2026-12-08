import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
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
} from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { EVAL_RUN_RATE_LIMIT } from './constants.js';
import { EvalsService, type EvalRunOptions } from './service.js';

/**
 * L06 — Eval pipeline. `:id` is an agent, a case, a run, a finding or a review as in the path.
 *   GET    /agents/:id/eval-cases   → the agent's cases (no diff, no PR body)
 *   POST   /agents/:id/eval-cases   → create one
 *   GET    /eval-cases/:id          → one case in full
 *   PUT    /eval-cases/:id          → replace it (revision + 1)
 *   DELETE /eval-cases/:id          → delete it (set runs are untouched)
 *   POST   /eval-cases/:id/run      → run ONE case now (rate-limited; 409 while the agent's set run runs)
 *   POST   /findings/:id/eval-case  → a case from a decided finding (409 when it already is one)
 *   GET    /reviews/:id/eval-cases  → which findings of the review already are cases
 *   POST   /agents/:id/eval-runs    → start a set run, 202 (rate-limited; 409 / 422 as the service says)
 *   GET    /agents/:id/eval-runs    → the agent's last 20 set runs
 *   GET    /eval-runs/:id           → one set run in full
 *   POST   /eval-runs/run-all       → start a set run for every enabled agent, 202 (shares the start limiter)
 *   GET    /eval/dashboard          → agents with cases, their runs, the newest runs overall
 */
export default async function evalsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new EvalsService(app.container);

  // ONE counter for both start routes. `config.rateLimit` would give each route its own, and
  // `groupId` does not share a LocalStore. Not registered under nodeEnv=test (see app.ts) → undefined.
  const startLimit = app.createRateLimit?.(EVAL_RUN_RATE_LIMIT);
  const limitStarts = async (req: FastifyRequest, reply: FastifyReply) => {
    const res = await startLimit?.(req);
    if (res && !res.isAllowed && res.isExceeded) {
      reply.header('retry-after', res.ttlInSeconds);
      throw new AppError('rate_limited', 'Too many eval runs — wait a moment and try again', 429);
    }
  };

  /** The request logger is bound here; the service never sees Fastify. */
  const runOptions = (req: FastifyRequest): EvalRunOptions => ({
    log: (kind, msg, data) => (kind === 'error' ? req.log.error(data ?? {}, msg) : req.log.info(data ?? {}, msg)),
  });

  app.get(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: z.array(EvalCaseListItem) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.listCases(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseBody, response: { 201: EvalCaseView } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const created = await service.createCase(workspaceId, req.params.id, req.body);
      return reply.code(201).send(created);
    },
  );

  app.get(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: EvalCaseView } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getCase(workspaceId, req.params.id);
    },
  );

  app.put(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCaseBody, response: { 200: EvalCaseView } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.updateCase(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      await service.deleteCase(workspaceId, req.params.id);
      return { ok: true as const };
    },
  );

  app.post(
    '/eval-cases/:id/run',
    {
      schema: { params: IdParams, response: { 200: EvalCaseRunResult } },
      config: { rateLimit: EVAL_RUN_RATE_LIMIT },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.runCase(workspaceId, req.params.id, runOptions(req));
    },
  );

  app.post(
    '/findings/:id/eval-case',
    { schema: { params: IdParams, response: { 201: EvalCaseView } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const created = await service.createFromFinding(workspaceId, req.params.id);
      return reply.code(201).send(created);
    },
  );

  app.get(
    '/reviews/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: z.array(EvalCaseLink) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.linksForReview(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, response: { 202: EvalSetRunStart } }, preHandler: limitStarts },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const started = await service.startSetRun(workspaceId, req.params.id, runOptions(req));
      return reply.code(202).send(started);
    },
  );

  app.get(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, response: { 200: EvalAgentHistory } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.agentHistory(workspaceId, req.params.id);
    },
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, response: { 200: EvalSetRunDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getSetRun(workspaceId, req.params.id);
    },
  );

  app.post(
    '/eval-runs/run-all',
    { schema: { response: { 202: EvalRunAllResult } }, preHandler: limitStarts },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const result = await service.runAll(workspaceId, runOptions(req));
      return reply.code(202).send(result);
    },
  );

  app.get(
    '/eval/dashboard',
    { schema: { response: { 200: EvalPipelineDashboard } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.dashboard(workspaceId);
    },
  );
}
