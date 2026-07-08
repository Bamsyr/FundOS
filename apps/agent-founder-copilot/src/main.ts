import { verifyJwt } from '@fundos/auth';
import { createAgentServer } from '@fundos/runtime';
import {
  type Dossier,
  applyAnswers,
  dossierToActions,
  generateDeliverables,
  intake,
  investorReadiness,
  missingQuestions,
  normalizeDossier,
  scoreCompleteness,
} from './agent/dossier.js';
import {
  type CopilotChunk,
  type FounderParams,
  type PlannedAction,
  applyPlan,
  buildPlan,
  findMatchingInvestors,
  paramsFromDocument,
  runFounderStream,
} from './agent/founder-copilot.js';

/** Resolve the authenticated founderId from a Bearer JWT (token or DB lookup). */
async function founderIdFromAuth(authHeader: string | undefined): Promise<string | undefined> {
  if (!authHeader?.startsWith('Bearer ')) return undefined;
  try {
    const payload = await verifyJwt(authHeader.slice(7));
    if (payload.founderId) return payload.founderId;
    if (payload.sub) {
      const { prisma } = await import('@fundos/database');
      const f = await prisma.founder.findUnique({
        where: { userId: payload.sub },
        select: { id: true },
      });
      return f?.id;
    }
  } catch {
    // invalid token → undefined (the account-creation flow can still run)
  }
  return undefined;
}

async function bootstrap() {
  const server = await createAgentServer({
    name: 'agent-founder-copilot',
    port: Number(process.env.PORT) || 8090,
    dbPing: async () => {
      const { prisma } = await import('@fundos/database');
      return prisma.$queryRaw`SELECT 1`;
    },
  });

  /**
   * POST /qualify — intake free prompt + answers, score completeness, ask gaps.
   * Body: { message?, dossier?, answers? } (no DB writes)
   * → { dossier, completeness, questions }
   */
  server.post('/qualify', async (request, reply) => {
    const body = (request.body ?? {}) as {
      message?: string;
      dossier?: Dossier;
      answers?: Record<string, string>;
    };
    let dossier = normalizeDossier(body.dossier);
    if (body.message) dossier = intake(body.message, dossier);
    if (body.answers) dossier = applyAnswers(dossier, body.answers);
    return reply.send({
      dossier,
      completeness: scoreCompleteness(dossier),
      questions: missingQuestions(dossier),
    });
  });

  /**
   * POST /generate — produce the deliverable pack + readiness + export actions.
   * Body: { dossier } (no DB writes)
   * → { deliverables, readiness, actions }
   */
  server.post('/generate', async (request, reply) => {
    const body = (request.body ?? {}) as { dossier?: Dossier };
    const dossier = normalizeDossier(body.dossier);
    const deliverables = generateDeliverables(dossier);
    return reply.send({
      deliverables,
      completeness: scoreCompleteness(dossier),
      readiness: investorReadiness(dossier),
      actions: dossierToActions(dossier, deliverables),
    });
  });

  /**
   * POST /match — find investors whose sectors overlap the project (no writes).
   * Body: { campaignId?, sectors?, founderId? } → { ok, investors, terms, campaignId }
   */
  server.post('/match', async (request, reply) => {
    const body = (request.body ?? {}) as {
      campaignId?: string;
      sectors?: string[];
      founderId?: string;
    };
    const founderId = (await founderIdFromAuth(request.headers.authorization)) ?? body.founderId;
    let campaignId = body.campaignId;
    if (!campaignId && founderId) {
      const { prisma } = await import('@fundos/database');
      const c = await prisma.campaign.findFirst({
        where: { founderId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      campaignId = c?.id;
    }
    const out = await findMatchingInvestors({ campaignId, sectors: body.sectors });
    return reply.send({ ...out, campaignId });
  });

  /**
   * POST /plan — PROPOSE actions + generated content (no DB writes).
   * Body: { message, params?, founderId? } → { actions, founderId }
   * The founder reviews/edits the returned actions, then calls /apply.
   */
  server.post('/plan', async (request, reply) => {
    const body = (request.body ?? {}) as {
      message?: string;
      params?: FounderParams;
      founderId?: string;
    };
    const founderId = (await founderIdFromAuth(request.headers.authorization)) ?? body.founderId;
    const plan = await buildPlan(body.message ?? '', { founderId, params: body.params });
    return reply.send(plan);
  });

  /**
   * POST /ingest — build an onboarding plan from a dropped project document.
   * Body: { text: string, filename?, params? } — `text` is the extracted PDF text.
   * Extracts FounderParams from the document, then proposes the onboarding steps:
   * create the founder account (only when not already signed in) + create the
   * project. No DB writes — the founder reviews/edits, then calls /apply.
   * → { actions, founderId, extracted, filename }
   */
  server.post('/ingest', async (request, reply) => {
    const body = (request.body ?? {}) as {
      text?: string;
      filename?: string;
      params?: FounderParams;
    };
    const founderId = await founderIdFromAuth(request.headers.authorization);
    const text = body.text ?? '';
    const extracted = paramsFromDocument(text);
    // Create an account only if the founder isn't already authenticated.
    const steps = founderId ? ['createProject'] : ['createFounderAccount', 'createProject'];
    const plan = await buildPlan(text, {
      founderId,
      params: { ...extracted, ...(body.params ?? {}) },
      steps,
    });
    return reply.send({ ...plan, extracted, filename: body.filename });
  });

  /**
   * POST /apply — EXECUTE the founder-confirmed (and edited) actions.
   * Body: { actions: PlannedAction[], founderId? } → NDJSON CopilotChunks.
   */
  server.post('/apply', async (request, reply) => {
    const body = (request.body ?? {}) as { actions?: PlannedAction[]; founderId?: string };
    const founderId = (await founderIdFromAuth(request.headers.authorization)) ?? body.founderId;
    const actions = Array.isArray(body.actions) ? body.actions : [];

    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    });
    const write = (chunk: CopilotChunk) => reply.raw.write(`${JSON.stringify(chunk)}\n`);
    try {
      for await (const chunk of applyPlan(actions, { founderId })) {
        if (reply.raw.destroyed) break;
        write(chunk);
      }
    } catch (err) {
      write({ type: 'error', message: err instanceof Error ? err.message : 'apply failed' });
    } finally {
      reply.raw.end();
    }
  });

  /**
   * POST /invoke — plan + apply in one shot (direct/no-review).
   * Body: { message: string, params?: FounderParams, founderId?: string }
   * Streams NDJSON CopilotChunks (tool_call → tool_result → token… → done).
   */
  server.post('/invoke', async (request, reply) => {
    const body = (request.body ?? {}) as {
      message?: string;
      params?: FounderParams;
      founderId?: string;
    };
    const founderId = (await founderIdFromAuth(request.headers.authorization)) ?? body.founderId;

    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    });
    const write = (chunk: CopilotChunk) => reply.raw.write(`${JSON.stringify(chunk)}\n`);

    try {
      for await (const chunk of runFounderStream(body.message ?? '', {
        founderId,
        params: body.params,
      })) {
        if (reply.raw.destroyed) break;
        write(chunk);
      }
    } catch (err) {
      write({ type: 'error', message: err instanceof Error ? err.message : 'invoke failed' });
    } finally {
      reply.raw.end();
    }
  });

  await (server as unknown as { start: () => Promise<void> }).start();
}

bootstrap();
