import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isAllowedImageUrl } from '@fundos/ai';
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
import { generateImageProposals } from './agent/visuals.js';
import { mediaDir, storeImageFromUrl } from './agent/storage.js';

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
   * POST /images — propose AI-generated cover visuals for a project (no writes).
   * Body: { campaignId? , title?, description?, sector?, keywords?, count? }
   * When a campaignId is given (and owned by the founder), its fields seed the
   * concepts. → { proposals: [{ id, style, prompt, url }], campaignId }
   */
  server.post('/images', async (request, reply) => {
    const body = (request.body ?? {}) as {
      campaignId?: string;
      title?: string;
      description?: string;
      sector?: string;
      keywords?: string[];
      count?: number;
    };
    const founderId = await founderIdFromAuth(request.headers.authorization);

    let seed = {
      title: body.title,
      description: body.description,
      sector: body.sector,
      keywords: body.keywords,
    };
    // Prefer the real project fields when a campaign is referenced and owned.
    if (body.campaignId) {
      try {
        const { prisma } = await import('@fundos/database');
        const c = await prisma.campaign.findUnique({
          where: { id: body.campaignId },
          select: { title: true, description: true, stage: true, keywords: true, founderId: true },
        });
        // Only seed from the project when the caller owns it (don't expose a
        // DRAFT project's fields to an unauthenticated/other founder).
        if (c && founderId && c.founderId === founderId) {
          seed = {
            title: body.title ?? c.title,
            description: body.description ?? c.description,
            sector: body.sector ?? c.keywords?.[0],
            keywords: body.keywords ?? c.keywords,
          };
        }
      } catch {
        // fall back to whatever the body provided
      }
    }

    // Sanitize/bound the seed so a malformed or oversized body can't produce a
    // giant model prompt or type errors (fields may come straight from the user).
    const str = (v: unknown, max: number): string | undefined => {
      if (typeof v !== 'string') return undefined;
      const t = v.trim();
      return t ? t.slice(0, max) : undefined;
    };
    const cleanSeed = {
      title: str(seed.title, 120),
      description: str(seed.description, 1200),
      sector: str(seed.sector, 60),
      keywords: Array.isArray(seed.keywords)
        ? seed.keywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.slice(0, 40))
            .slice(0, 12)
        : undefined,
    };

    const count = Math.min(Math.max(Number(body.count) || 4, 1), 6);
    const proposals = await generateImageProposals(cleanSeed, count);
    return reply.send({ proposals, campaignId: body.campaignId });
  });

  /**
   * POST /images/select — save the chosen visual as the project cover (WRITE).
   * Body: { campaignId, imageUrl } → { ok, campaignId, imageUrl }
   * Ownership is enforced: the campaign must belong to the authenticated founder.
   */
  server.post('/images/select', async (request, reply) => {
    const body = (request.body ?? {}) as { campaignId?: string; imageUrl?: string };
    const founderId = await founderIdFromAuth(request.headers.authorization);
    // Writing an existing project's cover requires a signed-in founder — unlike
    // the onboarding flow, there is no "create on the fly" here.
    if (!founderId) {
      return reply.status(401).send({ ok: false, error: 'authentication required' });
    }
    if (typeof body.campaignId !== 'string' || typeof body.imageUrl !== 'string') {
      return reply.status(400).send({ ok: false, error: 'campaignId and imageUrl are required' });
    }
    // Only accept image URLs from an allowed provider host — the value is stored
    // and later rendered in investors' browsers (no arbitrary/SSRF URLs).
    if (!isAllowedImageUrl(body.imageUrl)) {
      return reply
        .status(400)
        .send({ ok: false, error: 'imageUrl must be an https image from an allowed provider' });
    }
    try {
      const { prisma } = await import('@fundos/database');
      const c = await prisma.campaign.findUnique({
        where: { id: body.campaignId },
        select: { founderId: true },
      });
      if (!c) return reply.status(404).send({ ok: false, error: 'project not found' });
      if (c.founderId !== founderId) {
        return reply.status(403).send({ ok: false, error: 'not your project' });
      }
      // Persist the image on our own storage (GCS in prod, local in dev) so the
      // cover no longer depends on the provider re-rendering it. Falls back to
      // the source URL if storage is unavailable.
      const stored = await storeImageFromUrl(body.imageUrl, body.campaignId);
      const updated = await prisma.campaign.update({
        where: { id: body.campaignId },
        data: { imageUrl: stored.url },
        select: { id: true, imageUrl: true },
      });
      return reply.send({
        ok: true,
        campaignId: updated.id,
        imageUrl: updated.imageUrl,
        storage: stored.backend,
      });
    } catch (e) {
      return reply.status(500).send({ ok: false, error: (e as Error).message });
    }
  });

  /**
   * GET /media/:key — serve a locally-stored cover image (dev backend). In prod
   * images live on GCS and this route is unused. Cross-origin resource policy is
   * relaxed so the investor app (different origin) can render the <img>.
   */
  const MEDIA_TYPES: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
  };
  server.get('/media/:key', async (request, reply) => {
    const { key } = request.params as { key: string };
    // Only a plain filename — never a path — so there is no directory traversal.
    if (!/^[a-zA-Z0-9_.-]+$/.test(key) || key.includes('..')) {
      return reply.status(400).send({ error: 'bad key' });
    }
    const filePath = join(mediaDir(), key);
    if (!existsSync(filePath)) return reply.status(404).send({ error: 'not found' });
    const ext = key.split('.').pop()?.toLowerCase() ?? '';
    reply.header('cross-origin-resource-policy', 'cross-origin');
    reply.header('cache-control', 'public, max-age=31536000, immutable');
    reply.type(MEDIA_TYPES[ext] ?? 'application/octet-stream');
    return reply.send(createReadStream(filePath));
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
