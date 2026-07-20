import { createAgent, createTool, runAgent } from '@fundos/ai';
/**
 * Founder Copilot — performs real crowdfunding actions from a prompt.
 *
 * Action tools (all WRITE to the DB via the extended Prisma client, so Campaign
 * writes are audit-logged):
 *   createFounderAccount  → create a founder account (User + Founder) + JWT
 *   createProject         → present a project (Campaign, status DRAFT)
 *   publishProject        → put a project on sale (status ACTIVE)
 *   generatePitch         → craft the "sell" copy (no DB)
 *   addProjectUpdate      → post a public update / pitch to sell the project
 *   listMyProjects        → read the founder's projects
 *
 * The agent extracts parameters from the prompt, chains the tools, and streams
 * the work as CopilotChunks (tool_call → tool_result → token… → done).
 */
import { signJwt } from '@fundos/auth';
import { z } from 'zod';

export type FounderResource =
  | 'account'
  | 'project'
  | 'publish'
  | 'pitch'
  | 'update'
  | 'projects'
  | 'deck'
  | 'edit'
  | 'remove'
  | 'keywords'
  | 'share';

export interface MatchedInvestor {
  investorId: string;
  userId: string;
  name: string;
  sectors: string[];
  matched: string[];
}

export type CopilotChunk =
  | { type: 'tool_call'; tool: string; resource: FounderResource; label: string }
  | { type: 'tool_result'; tool: string }
  | { type: 'token'; content: string }
  // Emitted right after a founder account is created — carries the freshly
  // minted JWT so the web app can sign the founder in without a second step.
  | { type: 'session'; token: string; founderId?: string; name?: string; email?: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const eur = (n: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(n);

async function db() {
  const mod = await import('@fundos/database');
  return mod.prisma;
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '') // strip combining diacritics
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40) || 'project'
  );
}

/* ------------------------------------------------------------------ *
 * Parameter extraction from a free-form prompt.
 * ------------------------------------------------------------------ */
export interface FounderParams {
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  title?: string;
  description?: string;
  targetAmount?: number;
  stage?: string;
  sector?: string;
  content?: string;
  url?: string;
}

/**
 * Lightweight keyword extraction from a project description.
 * Stopword removal + frequency rank; sector/stage are always included first.
 * (Deterministic stand-in — can be swapped for an LLM/embedding extractor.)
 */
const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'are',
  'our',
  'you',
  'your',
  'will',
  'from',
  'into',
  'has',
  'have',
  'their',
  'they',
  'its',
  'was',
  'were',
  'can',
  'all',
  'any',
  'but',
  'not',
  'who',
  'a',
  'an',
  'of',
  'to',
  'in',
  'on',
  'is',
  'it',
  'as',
  'at',
  'by',
  'be',
  'or',
  'we',
  'us',
  'so',
  'how',
  'what',
  'why',
  'when',
  'where',
  'which',
  'than',
  'then',
  'them',
  'these',
  'those',
  'such',
  'also',
  'more',
  'most',
  'very',
  'just',
  'each',
  'about',
  'over',
  'after',
  'before',
  'while',
  'via',
  'les',
  'des',
  'une',
  'un',
  'le',
  'la',
  'de',
  'du',
  'et',
  'pour',
  'avec',
  'que',
  'qui',
  'sur',
  'dans',
  'aux',
  'par',
  'son',
  'ses',
  'est',
  'sont',
  'plus',
  'nos',
  'notre',
  'leur',
  'ont',
  'nous',
  // generic startup filler that adds no signal
  'platform',
  'solution',
  'solutions',
  'company',
  'startup',
  'project',
  'build',
  'building',
  'built',
  'make',
  'making',
  'help',
  'helps',
  'helping',
  'using',
  'use',
  'used',
  'provide',
  'provides',
  'offer',
  'offers',
  'enable',
  'enables',
  'product',
  'products',
  'service',
  'services',
  'business',
  'customers',
  'customer',
  'users',
  'user',
  'market',
  'team',
  'new',
  'first',
  'today',
  'now',
]);

/**
 * Keyword extraction: hyphen-aware tokens (keeps "cross-border", "real-time"),
 * stopword removal, frequency rank, plus strong repeated bigrams. `extra`
 * (sector/stage…) is always surfaced first. Deterministic — swap for an
 * LLM/embedding extractor when GCP is configured.
 */
export function extractKeywordsFromText(text: string, extra: string[] = [], limit = 8): string[] {
  const tokens =
    (text ?? '')
      .toLowerCase()
      .match(
        /[a-zàâçéèêëîïôûùüÿñæœ0-9][a-zàâçéèêëîïôûùüÿñæœ0-9-]{1,}[a-zàâçéèêëîïôûùüÿñæœ0-9]/gi,
      ) ?? [];
  const words = tokens.filter((t) => !STOPWORDS.has(t) && !/^\d+$/.test(t) && t.length >= 3);

  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);

  // notable repeated 2-word phrases (e.g. "supply chain", "real estate")
  const bigrams = new Map<string, number>();
  for (let i = 0; i < words.length - 1; i++) {
    const bg = `${words[i]} ${words[i + 1]}`;
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  const rankedBg = [...bigrams.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);
  const rankedUni = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);

  const out: string[] = [];
  for (const w of [
    ...extra.map((s) => s.toLowerCase().trim()).filter(Boolean),
    ...rankedBg,
    ...rankedUni,
  ]) {
    if (w && !out.includes(w)) out.push(w);
    if (out.length >= limit) break;
  }
  return out;
}

const STAGES: Record<string, string> = {
  'pre-seed': 'Pre-Seed',
  preseed: 'Pre-Seed',
  seed: 'Seed',
  'series a': 'Series A',
  'series-a': 'Series A',
  'series b': 'Series B',
  'series-b': 'Series B',
  growth: 'Growth',
};

const SECTORS = [
  'fintech',
  'ai',
  'web3',
  'saas',
  'healthtech',
  'health',
  'agtech',
  'climate',
  'mena',
  'edtech',
];

export function extractParams(message: string): FounderParams {
  const p: FounderParams = {};
  const norm = message.replace(/(\d)[  ](\d)/g, '$1$2'); // join "500 000"

  const email = message.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  if (email) p.email = email[0].toLowerCase();

  const url = message.match(/https?:\/\/\S+/);
  if (url) p.url = url[0].replace(/[.,;:)]+$/, '');

  // largest monetary amount >= 1000
  let best = 0;
  for (const m of norm.matchAll(/(\d+(?:[.,]\d+)?)\s*(k|m|million|thousand|mille)?/gi)) {
    if (!m[1]) continue;
    let n = Number.parseFloat(m[1].replace(',', '.'));
    const suf = (m[2] ?? '').toLowerCase();
    if (suf === 'k' || suf === 'thousand' || suf === 'mille') n *= 1000;
    else if (suf === 'm' || suf === 'million') n *= 1_000_000;
    if (n >= 1000) best = Math.max(best, n);
  }
  if (best > 0) p.targetAmount = best;

  const quoted = message.match(/["“'«]\s*([^"”'»]{2,60})\s*["”'»]/);
  if (quoted?.[1]) p.title = quoted[1].trim();
  else {
    const named = message.match(
      /(?:called|named|project|projet|appel[ée]+e?|nomm[ée]+)\s+([A-Z][\w&.\-]+(?:\s[A-Z][\w&.\-]+)?)/,
    );
    if (named?.[1]) p.title = named[1].trim();
  }

  const low = message.toLowerCase();
  for (const key of Object.keys(STAGES)) {
    const st = STAGES[key];
    if (st && low.includes(key)) p.stage = st;
  }
  // Prefer an explicit "in <sector>"; else first sector keyword found.
  const inSector = low.match(
    /\bin\s+(fintech|ai|web3|saas|healthtech|health|agtech|climate|mena|edtech)\b/,
  );
  if (inSector?.[1]) p.sector = inSector[1];
  else
    for (const s of SECTORS) {
      if (new RegExp(`\\b${s}\\b`).test(low)) {
        p.sector = s;
        break;
      }
    }

  // Description: text after a colon, stopped before the next command sentence.
  const desc = message.match(/:\s*([\s\S]{15,400})/);
  if (desc?.[1]) {
    const d = desc[1]
      .split(
        /\.\s+(?=Upload|Publish|Post|Launch|Sell|Add|Tag|Reference|Remove|Edit|T[ée]l[ée]vers|Publie|Lance|Retire|Supprime|Poste)/i,
      )[0]
      ?.trim();
    if (d && d.length >= 10) p.description = d.replace(/^["“'«]|["”'»]$/g, '');
  }

  // Match the intro phrase in either case, but require Capitalized name parts so
  // "I am building NovaPay" doesn't read "building NovaPay" as a person's name.
  const name = message.match(
    /(?:[Ii] am|[Ii]'m|[Mm]y name is|[Jj]e suis|[Jj]e m'appelle)\s+([A-Z][a-zà-ÿ'’-]+)\s+([A-Z][a-zà-ÿ'’-]+)/,
  );
  if (name?.[1] && name[2]) {
    p.firstName = name[1];
    p.lastName = name[2];
  }
  const company = message.match(
    /(?:company|startup|société|societe|entreprise)\s+([A-Z][\w&-]+(?:\s[A-Z][\w&-]+)?)/,
  );
  if (company?.[1]) p.companyName = company[1].trim();

  return p;
}

/**
 * Extract FounderParams from a *document* — e.g. the text of a project PDF the
 * founder dropped. Combines the free-text extractor with `Label: value` line
 * parsing common in one-pagers / pitch PDFs ("Company: …", "Funding target: €2M",
 * "Stage: Seed", "Founder: Jane Doe"). Label matches override the loose extractor.
 * Deterministic — swappable for an LLM extractor behind AGENT_USE_LLM later.
 */
export function paramsFromDocument(text: string): FounderParams {
  const p: FounderParams = { ...extractParams(text) };

  // Every label we recognise — used as value delimiters so a match stops at the
  // next field even when PDF text extraction collapses everything onto one line
  // (unpdf/pdf.js frequently drops the layout newlines).
  const ALL_LABELS =
    'company name|company|société|societe|entreprise|legal name|project name|startup name|' +
    'venture|project|projet|title|titre|sector|secteur|industry|industrie|vertical|market|' +
    'stage|round|phase|étape|etape|funding target|target|raising|raise|amount|montant|objectif|' +
    'ask|seeking|e-mail|email|contact name|contact|courriel|website|site|url|web|founder|' +
    'fondateur|fondatrice|ceo|porteur|description|summary|overview|about|pitch|résumé|resume|' +
    'présentation|one-liner|tagline|elevator pitch|traction';

  /** Value of the first matching `Label: value`, bounded by the next known label. */
  const field = (labels: string[]): string | undefined => {
    const re = new RegExp(
      `\\b(?:${labels.join('|')})\\s*[:\\-–]\\s*(.*?)\\s*(?=\\b(?:${ALL_LABELS})\\s*[:\\-–]|[\\n\\r]|$)`,
      'is',
    );
    const v = text
      .match(re)?.[1]
      ?.trim()
      .replace(/\s{2,}/g, ' ');
    return v || undefined;
  };

  const title = field([
    'project name',
    'startup name',
    'venture',
    'project',
    'projet',
    'title',
    'titre',
  ]);
  if (title) p.title = title.slice(0, 80);

  const company = field([
    'company name',
    'company',
    'société',
    'societe',
    'entreprise',
    'legal name',
  ]);
  if (company) p.companyName = company.slice(0, 80);

  const sectorRaw = field(['sector', 'secteur', 'industry', 'industrie', 'vertical', 'market']);
  if (sectorRaw) {
    const low = sectorRaw.toLowerCase();
    const sector = SECTORS.find((s) => low.includes(s)) ?? low.split(/[,/]/)[0]?.trim();
    if (sector) p.sector = sector;
  }

  const stageRaw = field(['stage', 'round', 'phase', 'étape', 'etape']);
  if (stageRaw) {
    const low = stageRaw.toLowerCase();
    const key = Object.keys(STAGES).find((k) => low.includes(k));
    const stage = key ? STAGES[key] : stageRaw.slice(0, 24);
    if (stage) p.stage = stage;
  }

  const amountRaw = field([
    'funding target',
    'target',
    'raising',
    'raise',
    'amount',
    'montant',
    'objectif',
    'ask',
    'seeking',
  ]);
  const amt = amountRaw ? extractParams(amountRaw).targetAmount : undefined;
  if (amt) p.targetAmount = amt;

  const emailRaw = field(['email', 'e-mail', 'contact', 'courriel']);
  const emailM = emailRaw?.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  if (emailM) p.email = emailM[0].toLowerCase();

  const siteRaw = field(['website', 'site', 'url', 'web']);
  const siteM = siteRaw?.match(/https?:\/\/\S+/) ?? siteRaw?.match(/[\w-]+\.[\w.-]{2,}/);
  if (siteM) p.url = siteM[0];

  const founder = field(['founder', 'fondateur', 'fondatrice', 'ceo', 'contact name', 'porteur']);
  if (founder) {
    const parts = founder.replace(/,.*$/, '').trim().split(/\s+/);
    const first = parts[0];
    if (parts.length >= 2 && first && /^[A-Za-zÀ-ÿ]/.test(first)) {
      p.firstName = first;
      p.lastName = parts.slice(1).join(' ');
    }
  }

  const desc = field([
    'description',
    'summary',
    'overview',
    'about',
    'pitch',
    'résumé',
    'resume',
    'présentation',
    'one-liner',
    'tagline',
    'elevator pitch',
  ]);
  if (desc && desc.length >= 12) p.description = desc.slice(0, 500);

  return p;
}

/* ------------------------------------------------------------------ *
 * Action tools.
 * ------------------------------------------------------------------ */

const createFounderAccount = createTool({
  name: 'createFounderAccount',
  description: 'Creates a founder account (User + Founder profile) and returns a session token.',
  schema: z.object({
    email: z.string(),
    password: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    companyName: z.string().optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      const prisma = await db();
      const bcrypt = (await import('bcryptjs')).default;
      const email = String(i.email).toLowerCase();
      const existing = await prisma.user.findUnique({
        where: { email },
        include: { founderProfile: true },
      });
      if (existing?.founderProfile) {
        return {
          ok: true,
          existed: true,
          userId: existing.id,
          founderId: existing.founderProfile.id,
          name: [existing.firstName, existing.lastName].filter(Boolean).join(' ') || email,
        };
      }
      const passwordHash = await bcrypt.hash(i.password ?? 'Founder123!', 10);
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          role: 'FOUNDER',
          firstName: i.firstName ?? 'New',
          lastName: i.lastName ?? 'Founder',
          kycStatus: 'VERIFIED',
          founderProfile: {
            create: {
              companyName: i.companyName ?? `${i.firstName ?? 'New'} Ventures`,
              companyRegNumber: `REG-${Date.now().toString(36).toUpperCase()}`,
            },
          },
        },
        include: { founderProfile: true },
      });
      const founderId = user.founderProfile?.id ?? '';
      const token = await signJwt({ sub: user.id, role: 'founder', founderId });
      return {
        ok: true,
        userId: user.id,
        founderId,
        token,
        name: [user.firstName, user.lastName].filter(Boolean).join(' '),
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const createProject = createTool({
  name: 'createProject',
  description: 'Presents a new project as a draft campaign.',
  schema: z.object({
    founderId: z.string(),
    title: z.string(),
    description: z.string().optional(),
    targetAmount: z.number().optional(),
    stage: z.string().optional(),
    sector: z.string().optional(),
    keywords: z.array(z.string()).optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.founderId)
        return { ok: false, error: 'no founder identity (create an account or sign in first)' };
      const prisma = await db();
      const title = i.title ?? 'Untitled Project';
      const description = i.description ?? `${title}${i.sector ? ` — a ${i.sector} venture` : ''}.`;
      // Persist the confirmed keywords as-is (they are exactly what investors will see).
      const keywords = Array.isArray(i.keywords)
        ? i.keywords
        : extractKeywordsFromText(
            description,
            [i.sector, i.stage].filter((x: unknown): x is string => !!x),
          );
      const campaign = await prisma.campaign.create({
        data: {
          founderId: i.founderId,
          title,
          slug: `${slugify(title)}-${Math.random().toString(36).slice(2, 7)}`,
          description,
          targetAmount: i.targetAmount ?? 100000,
          stage: i.stage ?? 'Seed',
          status: 'DRAFT',
          keywords,
        },
      });
      return {
        ok: true,
        campaignId: campaign.id,
        slug: campaign.slug,
        title,
        status: 'DRAFT',
        keywords,
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const publishProject = createTool({
  name: 'publishProject',
  description: 'Publishes a project (puts it on sale) by setting its status to ACTIVE.',
  schema: z.object({ campaignId: z.string() }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project to publish' };
      const prisma = await db();
      const before = await prisma.campaign.findUnique({
        where: { id: i.campaignId },
        select: {
          status: true,
          confidenceScore: true,
          description: true,
          keywords: true,
          title: true,
          slug: true,
          founderId: true,
          founder: { select: { credibilityScore: true } },
        },
      });
      if (!before) return { ok: false, error: 'project not found' };

      // #3 — give a newly published project an initial confidence signal so the
      // investor deal flow never shows an empty score (derived from founder
      // credibility + description richness + keyword breadth; 30–95).
      let confidenceScore = before.confidenceScore;
      if (confidenceScore == null) {
        const cred = before.founder?.credibilityScore ?? 0;
        const raw =
          (0.5 * Math.max(0, Math.min(cred, 100))) / 100 +
          0.3 * (Math.min(before.description.length, 400) / 400) +
          0.2 * (Math.min((before.keywords ?? []).length, 8) / 8);
        confidenceScore = Math.max(30, Math.min(95, Math.round(raw * 100)));
      }

      const c = await prisma.campaign.update({
        where: { id: i.campaignId },
        data: { status: 'ACTIVE', confidenceScore },
      });

      // #4 — on the transition to ACTIVE, signal the matching investors (those
      // whose declared sectors overlap the project keywords). Non-fatal: a
      // notification failure must not fail the publish.
      let notifiedInvestors = 0;
      if (before.status !== 'ACTIVE') {
        try {
          const { investors } = await findMatchingInvestors({ campaignId: c.id });
          for (const inv of investors) {
            await prisma.notification.create({
              data: {
                userId: inv.userId,
                title: 'New project in your sector',
                message: `${c.title} just went live — tags: ${(before.keywords ?? [])
                  .slice(0, 5)
                  .join(', ')}.`,
                level: 'INFO',
                channels: ['SSE', 'PUSH'],
                metadata: {
                  kind: 'project_published',
                  campaignSlug: c.slug,
                  founderId: c.founderId,
                },
              },
            });
            notifiedInvestors++;
          }
        } catch {
          // ignore — publish already succeeded
        }
      }

      return {
        ok: true,
        campaignId: c.id,
        status: c.status,
        slug: c.slug,
        confidenceScore,
        notifiedInvestors,
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const generatePitch = createTool({
  name: 'generatePitch',
  description: 'Crafts compelling pitch copy to sell the project.',
  schema: z.object({
    title: z.string(),
    sector: z.string().optional(),
    stage: z.string().optional(),
    targetAmount: z.number().optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    const sector = i.sector ?? 'technology';
    const amount = i.targetAmount ? eur(i.targetAmount) : 'its round';
    const pitch = `🚀 ${i.title} is raising ${amount} at ${i.stage ?? 'Seed'} to scale a category-defining ${sector} solution. Strong early traction, a focused team, and a clear path to market make this a high-conviction opportunity for institutional and retail backers alike.`;
    return { ok: true, pitch };
  },
});

const addProjectUpdate = createTool({
  name: 'addProjectUpdate',
  description: 'Posts a public update / pitch to attract investors.',
  schema: z.object({ campaignId: z.string(), title: z.string().optional(), content: z.string() }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project for the update' };
      const prisma = await db();
      const u = await prisma.campaignUpdate.create({
        data: {
          campaignId: i.campaignId,
          title: i.title ?? 'Now live — join the round',
          content: i.content ?? 'Our project is now open for investment.',
          isPublic: true,
        },
      });
      return { ok: true, updateId: u.id };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const listMyProjects = createTool({
  name: 'listMyProjects',
  description: "Lists the founder's projects with status and funding.",
  schema: z.object({ founderId: z.string() }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.founderId) return { ok: false, error: 'no founder identity' };
      const prisma = await db();
      const projects = await prisma.campaign.findMany({
        where: { founderId: i.founderId },
        orderBy: { createdAt: 'desc' },
        select: { title: true, status: true, stage: true, raisedAmount: true, targetAmount: true },
      });
      return {
        ok: true,
        projects: projects.map((c) => ({
          title: c.title,
          status: c.status,
          stage: c.stage,
          raised: Number(c.raisedAmount),
          target: Number(c.targetAmount),
        })),
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const extractKeywords = createTool({
  name: 'extractKeywords',
  description:
    'Derives keywords from the project description and stores them for referencing/search.',
  schema: z.object({
    campaignId: z.string().optional(),
    description: z.string().optional(),
    sector: z.string().optional(),
    stage: z.string().optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      const prisma = await db();
      let description: string | undefined = i.description;
      const sector: string | undefined = i.sector;
      let stage: string | undefined = i.stage;
      if (!description && i.campaignId) {
        const c = await prisma.campaign.findUnique({
          where: { id: i.campaignId },
          select: { description: true, stage: true },
        });
        description = c?.description;
        stage = stage ?? c?.stage ?? undefined;
      }
      const keywords = extractKeywordsFromText(
        description ?? '',
        [sector, stage].filter((x): x is string => !!x),
      );
      if (i.campaignId) {
        await prisma.campaign.update({ where: { id: i.campaignId }, data: { keywords } });
      }
      return { ok: true, keywords, persisted: Boolean(i.campaignId) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const uploadPitchDeck = createTool({
  name: 'uploadPitchDeck',
  description: 'Registers a pitch deck document for the project.',
  schema: z.object({
    campaignId: z.string(),
    title: z.string().optional(),
    url: z.string().optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project for the pitch deck' };
      const prisma = await db();
      // Real binary upload would stream to GCS; here we register the deck reference.
      const doc = await prisma.document.create({
        data: {
          campaignId: i.campaignId,
          type: 'PITCH_DECK',
          title: i.title ?? 'Pitch Deck',
          url: i.url ?? 'https://storage.fundos.io/decks/pending.pdf',
          mimeType: 'application/pdf',
          fileSize: 0,
        },
      });
      return { ok: true, documentId: doc.id, url: doc.url };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const editProject = createTool({
  name: 'editProject',
  description:
    'Edits a project (title, description, target, stage). Re-extracts keywords if the description changes.',
  schema: z.object({
    campaignId: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    targetAmount: z.number().optional(),
    stage: z.string().optional(),
    sector: z.string().optional(),
    keywords: z.array(z.string()).optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project to edit' };
      const prisma = await db();
      // biome-ignore lint/suspicious/noExplicitAny: partial update
      const data: any = {};
      if (i.title) data.title = i.title;
      if (i.description) data.description = i.description;
      if (typeof i.targetAmount === 'number') data.targetAmount = i.targetAmount;
      if (i.stage) data.stage = i.stage;
      // Confirmed keywords win; otherwise re-extract when the description changed.
      if (Array.isArray(i.keywords)) data.keywords = i.keywords;
      else if (i.description) {
        data.keywords = extractKeywordsFromText(
          i.description,
          [i.sector, i.stage].filter((x: unknown): x is string => !!x),
        );
      }
      if (Object.keys(data).length === 0) return { ok: false, error: 'nothing to edit' };
      const c = await prisma.campaign.update({ where: { id: i.campaignId }, data });
      return { ok: true, campaignId: c.id, updated: Object.keys(data), keywords: data.keywords };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const removeProject = createTool({
  name: 'removeProject',
  description: 'Removes (soft-deletes) a project so it no longer appears to investors.',
  schema: z.object({ campaignId: z.string() }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project to remove' };
      const prisma = await db();
      // soft-delete extension converts delete → set deletedAt.
      await prisma.campaign.delete({ where: { id: i.campaignId } });
      return { ok: true, campaignId: i.campaignId, removed: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

/**
 * Find investors whose declared sectors overlap the project's keywords/sector.
 * (Keywords are the cross-agent referencing layer — this is the matching agent
 * use-case.) Read-only.
 */
export async function findMatchingInvestors(opts: {
  campaignId?: string | undefined;
  sectors?: string[] | undefined;
}): Promise<{ ok: boolean; investors: MatchedInvestor[]; terms: string[]; error?: string }> {
  try {
    const prisma = await db();
    let terms = (opts.sectors ?? []).map((s) => s.toLowerCase().trim()).filter(Boolean);
    if (opts.campaignId) {
      const c = await prisma.campaign.findUnique({
        where: { id: opts.campaignId },
        select: { keywords: true },
      });
      if (c) terms = [...new Set([...terms, ...c.keywords.map((k) => k.toLowerCase())])];
    }
    if (!terms.length) return { ok: true, investors: [], terms };

    const all = await prisma.investor.findMany({
      take: 200,
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });
    const investors: MatchedInvestor[] = all
      .map((inv) => {
        const secs = (inv.sectors ?? []).map((s) => s.toLowerCase());
        const matched = secs.filter((s) => terms.includes(s));
        return {
          investorId: inv.id,
          userId: inv.user.id,
          name: [inv.user.firstName, inv.user.lastName].filter(Boolean).join(' ') || inv.user.email,
          sectors: inv.sectors,
          matched,
        };
      })
      .filter((x) => x.matched.length > 0);
    return { ok: true, investors, terms };
  } catch (e) {
    return { ok: false, investors: [], terms: [], error: (e as Error).message };
  }
}

const shareWithInvestors = createTool({
  name: 'shareWithInvestors',
  description:
    'Shares the project with the explicitly chosen investors — and only them. Recipients are validated to be real investors before any notification is sent, so the profile never reaches a non-investor or an investor the founder did not pick.',
  schema: z.object({
    campaignId: z.string(),
    investorUserIds: z.array(z.string()),
    founderId: z.string().optional(),
  }),
  // biome-ignore lint/suspicious/noExplicitAny: dynamic input
  handler: async (i: any) => {
    try {
      if (!i.campaignId) return { ok: false, error: 'no project to share' };
      // De-dupe + clean the chosen recipients up front.
      const requested = [
        ...new Set(
          (Array.isArray(i.investorUserIds) ? i.investorUserIds : [])
            .map((x: unknown) => String(x ?? '').trim())
            .filter(Boolean),
        ),
      ] as string[];
      if (!requested.length) return { ok: false, error: 'no investors selected' };

      const prisma = await db();
      // Ownership guard: the campaign must exist and (when the founder identity
      // is known) belong to the founder doing the sharing.
      const c = await prisma.campaign.findUnique({
        where: { id: i.campaignId },
        select: { title: true, slug: true, keywords: true, founderId: true },
      });
      if (!c) return { ok: false, error: 'project not found' };
      if (i.founderId && c.founderId !== i.founderId) {
        return { ok: false, error: 'not your project' };
      }

      // Recipient guard: keep ONLY chosen ids that resolve to a real investor.
      // Anything else (non-investor users, unknown ids) is dropped — the profile
      // is delivered to exactly the chosen investors and to no one else.
      const investors = await prisma.investor.findMany({
        where: { userId: { in: requested } },
        select: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });
      const validUsers = investors.map((inv) => inv.user);
      const validIds = new Set(validUsers.map((u) => u.id));
      const skipped = requested.filter((id) => !validIds.has(id));

      const recipients: { userId: string; name: string }[] = [];
      for (const u of validUsers) {
        try {
          await prisma.notification.create({
            data: {
              userId: u.id,
              title: 'A founder shared a project with you',
              message: `${c.title} — tags: ${(c.keywords ?? []).slice(0, 5).join(', ')}.`,
              level: 'INFO',
              channels: ['SSE', 'PUSH'],
              // Enough for the investor to open the founder's profile + project.
              metadata: {
                kind: 'project_shared',
                campaignSlug: c.slug,
                founderId: c.founderId,
              },
            },
          });
          recipients.push({
            userId: u.id,
            name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email,
          });
        } catch {
          // skip individual failures
        }
      }
      return {
        ok: true,
        shared: recipients.length,
        requested: requested.length,
        skipped,
        recipients,
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
});

const TOOLS = {
  createFounderAccount,
  createProject,
  publishProject,
  generatePitch,
  addProjectUpdate,
  listMyProjects,
  extractKeywords,
  uploadPitchDeck,
  editProject,
  removeProject,
  shareWithInvestors,
} as const;

/* ------------------------------------------------------------------ *
 * Planner — which actions to run, in canonical order.
 * ------------------------------------------------------------------ */
function planFounder(message: string, hasIdentity: boolean): string[] {
  const q = message.toLowerCase();
  const steps: string[] = [];

  const wantsAccount = /(account|sign\s?up|register|compte|inscri)/.test(q);
  const wantsRemove = /(remove|delete|withdraw|retir|supprim|d[ée]sactiv)/.test(q);
  const wantsEdit =
    /(edit|modify|change|rename|update\s+(my\s+)?project|[ée]dit|modifi|renomm)/.test(q);
  const wantsCreate =
    /(present|présent|pr[ée]sente|launch|lance|new\s+project|cr[ée]er?\s+(un\s+)?projet|create\s+(a\s+)?project|nouveau\s+projet)/.test(
      q,
    );
  const wantsDeck = /(pitch\s?deck|deck|t[ée]l[ée]vers|upload|document|slides)/.test(q);
  const wantsPublish =
    /(publish|publie|go\s?live|sell|vend|mettre\s+en\s+vente|mets?\s+en\s+ligne|launch|lance)/.test(
      q,
    );
  const wantsPitch = /(pitch|sell|vend|argument|promot|teaser)/.test(q);
  const wantsKeywords = /(keyword|tag|r[ée]f[ée]renc|mots?-?cl[ée]s|index)/.test(q);
  const wantsShare =
    /(share|send\s+(it|this|my\s+project|the\s+project)?\s*to\s+investor|partage|envoy|diffus|transmet)/.test(
      q,
    );
  const wantsList =
    /(my\s+projects|mes\s+projets|status|statut|\blist\b|liste|portfolio|dashboard)/.test(q);

  if (wantsRemove) {
    steps.push('removeProject', 'listMyProjects');
    void hasIdentity;
    return [...new Set(steps)];
  }

  if (wantsAccount) steps.push('createFounderAccount');
  if (wantsCreate) {
    steps.push('createProject');
    steps.push('extractKeywords'); // auto-reference every new project
  } else if (wantsEdit) {
    steps.push('editProject');
  }
  if (wantsDeck) steps.push('uploadPitchDeck');
  if (wantsKeywords && !wantsCreate) steps.push('extractKeywords');
  if (wantsPublish) steps.push('publishProject');
  if (wantsPitch && !wantsDeck) {
    steps.push('generatePitch', 'addProjectUpdate');
  }
  if (wantsShare) steps.push('shareWithInvestors');
  if (wantsList || steps.length === 0) steps.push('listMyProjects');

  void hasIdentity;
  return [...new Set(steps)];
}

interface RunCtx {
  founderId?: string | undefined;
  campaignId?: string | undefined;
  token?: string | undefined;
}

/**
 * A proposed action the founder reviews/edits before it is applied.
 * `fields` carry the AI-generated content (description, keywords, pitch…)
 * that the founder can change; `editable` lists which fields the UI exposes.
 */
export interface PlannedAction {
  id: string;
  tool: string;
  resource: FounderResource;
  label: string;
  summary: string;
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous editable fields
  fields: Record<string, any>;
  editable: string[];
  destructive?: boolean;
  readonly?: boolean;
}

export interface FounderPlan {
  actions: PlannedAction[];
  founderId?: string | undefined;
  note?: string;
}

const CAMPAIGN_TOOLS = [
  'editProject',
  'removeProject',
  'uploadPitchDeck',
  'publishProject',
  'addProjectUpdate',
  'shareWithInvestors',
];

/**
 * Model-written investor copy for a project — a compelling description and a
 * short pitch line — produced by the configured LLM (open-source via Ollama,
 * or Claude/Gemini). Gated by `AGENT_USE_LLM=1`; returns `null` when the LLM is
 * off or errors, so the caller falls back to the deterministic templates.
 */
async function llmProjectCopy(
  p: FounderParams,
  message?: string,
): Promise<{ title?: string; description: string; pitch: string } | null> {
  if (process.env.AGENT_USE_LLM !== '1') return null;
  const facts = [
    p.title && `Name: ${p.title}`,
    p.sector && `Sector: ${p.sector}`,
    p.stage && `Stage: ${p.stage}`,
    p.targetAmount && `Raising: €${p.targetAmount}`,
    p.companyName && `Company: ${p.companyName}`,
    p.description && `Founder's notes: ${p.description}`,
    message?.trim() && `Founder's own words: "${message.trim().slice(0, 600)}"`,
  ]
    .filter(Boolean)
    .join('\n');
  if (!facts) return null;
  try {
    const agent = createAgent({
      name: 'founder-copywriter',
      system:
        "You write investor-facing copy for ONE founder's crowdfunding project. Describe " +
        'THE FOUNDER\'S PROJECT itself — never the crowdfunding platform. Ground every claim ' +
        'strictly in the facts given; do not invent metrics, dates, or features. Return STRICT ' +
        'JSON only, no markdown fences: {"title": "...", "description": "...", "pitch": "..."}. ' +
        '"title" = a short product name (2-4 words) — reuse the founder\'s name if given; ' +
        '"description" = 2-4 concrete sentences (what it is, who it serves, why now); ' +
        '"pitch" = one punchy sentence to open the round.',
      tools: [],
      config: { temperature: 0.5, maxOutputTokens: 320 },
    });
    const res = await runAgent(agent, `Write the copy for this project.\n${facts}`);
    const raw = (res.text ?? '').trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]) as {
      title?: unknown;
      description?: unknown;
      pitch?: unknown;
    };
    const description = typeof parsed.description === 'string' ? parsed.description.trim() : '';
    const pitch = typeof parsed.pitch === 'string' ? parsed.pitch.trim() : '';
    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    if (description.length < 20) return null;
    return { ...(title ? { title } : {}), description, pitch: pitch || description };
  } catch {
    return null;
  }
}

/**
 * Phase 1 — PROPOSE. Builds the plan + generated content. **No DB writes.**
 * (Reads are allowed to prefill edits, e.g. the founder's latest project.)
 */
export async function buildPlan(
  message: string,
  opts: {
    founderId?: string | undefined;
    params?: FounderParams | undefined;
    /** Force the step list (e.g. document ingestion) instead of inferring it. */
    steps?: string[] | undefined;
  } = {},
): Promise<FounderPlan> {
  const p: FounderParams = { ...extractParams(message), ...(opts.params ?? {}) };
  const steps = opts.steps ?? planFounder(message, Boolean(opts.founderId));
  const willCreateProject = steps.includes('createProject');
  const actions: PlannedAction[] = [];

  // Let the model write the investor-facing copy once, reused by the project and
  // pitch-update steps. Falls back to the deterministic templates when the LLM
  // is off or errors (llmProjectCopy returns null).
  const llmCopy =
    willCreateProject || steps.includes('addProjectUpdate')
      ? await llmProjectCopy(p, message)
      : null;

  // Prefill edits from the founder's most recent project when relevant.
  // biome-ignore lint/suspicious/noExplicitAny: prisma row
  let current: any = null;
  if (
    opts.founderId &&
    !willCreateProject &&
    steps.some((s) => CAMPAIGN_TOOLS.includes(s) || s === 'extractKeywords')
  ) {
    try {
      const prisma = await db();
      current = await prisma.campaign.findFirst({
        where: { founderId: opts.founderId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          description: true,
          stage: true,
          targetAmount: true,
          keywords: true,
        },
      });
    } catch {
      // ignore — apply will report a missing-project error
    }
  }

  for (const step of steps) {
    if (step === 'extractKeywords' && willCreateProject) continue; // folded into createProject
    if (step === 'generatePitch') continue; // folded into addProjectUpdate

    if (step === 'createFounderAccount') {
      actions.push({
        id: 'account',
        tool: 'createFounderAccount',
        resource: 'account',
        label: 'Create founder account',
        summary: 'Creates your account and signs you in.',
        fields: {
          email: p.email ?? '',
          firstName: p.firstName ?? '',
          lastName: p.lastName ?? '',
          companyName: p.companyName ?? '',
        },
        editable: ['email', 'firstName', 'lastName', 'companyName'],
      });
    } else if (step === 'createProject') {
      const title = p.title ?? llmCopy?.title ?? 'Untitled Project';
      const stage = p.stage ?? 'Seed';
      const description =
        llmCopy?.description ??
        p.description ??
        `${title}${p.sector ? ` — a ${p.sector} venture` : ''}.`;
      const targetAmount = p.targetAmount ?? 100000;
      const keywords = extractKeywordsFromText(
        description,
        [p.sector, stage].filter((x): x is string => !!x),
      );
      actions.push({
        id: 'project',
        tool: 'createProject',
        resource: 'project',
        label: 'Present project',
        summary:
          'Creates the project as a draft (keywords shown are exactly what investors will see).',
        fields: { title, description, targetAmount, stage, sector: p.sector ?? '', keywords },
        editable: ['title', 'description', 'targetAmount', 'stage', 'keywords'],
      });
    } else if (step === 'editProject') {
      const description = p.description ?? current?.description ?? '';
      const stage = p.stage ?? current?.stage ?? 'Seed';
      const keywords = p.description
        ? extractKeywordsFromText(
            description,
            [p.sector, stage].filter((x): x is string => !!x),
          )
        : (current?.keywords ?? []);
      actions.push({
        id: 'edit',
        tool: 'editProject',
        resource: 'edit',
        label: current?.title ? `Edit "${current.title}"` : 'Edit project',
        summary: 'Updates project fields.',
        fields: {
          title: p.title ?? current?.title ?? '',
          description,
          targetAmount: p.targetAmount ?? Number(current?.targetAmount ?? 0),
          stage,
          keywords,
        },
        editable: ['title', 'description', 'targetAmount', 'stage', 'keywords'],
      });
    } else if (step === 'extractKeywords') {
      const description = p.description ?? current?.description ?? '';
      const stage = p.stage ?? current?.stage ?? undefined;
      const keywords = extractKeywordsFromText(
        description,
        [p.sector, stage].filter((x): x is string => !!x),
      );
      actions.push({
        id: 'keywords',
        tool: 'editProject',
        resource: 'keywords',
        label: 'Set keywords',
        summary: 'These keywords will reference your project and are shown to investors.',
        fields: { keywords },
        editable: ['keywords'],
      });
    } else if (step === 'uploadPitchDeck') {
      actions.push({
        id: 'deck',
        tool: 'uploadPitchDeck',
        resource: 'deck',
        label: 'Upload pitch deck',
        summary: 'Attaches a pitch deck document to your project.',
        fields: { title: p.title ? `${p.title} — Pitch Deck` : 'Pitch Deck', url: p.url ?? '' },
        editable: ['title', 'url'],
      });
    } else if (step === 'publishProject') {
      actions.push({
        id: 'publish',
        tool: 'publishProject',
        resource: 'publish',
        label: 'Publish project',
        summary: 'Makes the project ACTIVE and visible to investors.',
        fields: {},
        editable: [],
      });
    } else if (step === 'addProjectUpdate') {
      const pitch =
        llmCopy?.pitch ??
        `🚀 ${p.title ?? current?.title ?? 'Your project'} is raising ${p.targetAmount ? eur(p.targetAmount) : 'its round'} at ${p.stage ?? 'Seed'} to scale a category-defining ${p.sector ?? 'technology'} solution. Strong early traction, a focused team, and a clear path to market make this a high-conviction opportunity.`;
      actions.push({
        id: 'update',
        tool: 'addProjectUpdate',
        resource: 'update',
        label: 'Post pitch update',
        summary: 'Public update shown to investors — edit the copy before posting.',
        fields: { title: 'Now live — join the round', content: pitch },
        editable: ['title', 'content'],
      });
    } else if (step === 'shareWithInvestors') {
      actions.push({
        id: 'share',
        tool: 'shareWithInvestors',
        resource: 'share',
        label: 'Share with chosen investors',
        summary:
          'Sends your project to ONLY the investors you select (matched by sector) — no one else is notified.',
        fields: { investorUserIds: [] },
        editable: ['investorUserIds'],
      });
    } else if (step === 'removeProject') {
      actions.push({
        id: 'remove',
        tool: 'removeProject',
        resource: 'remove',
        label: current?.title ? `Remove "${current.title}"` : 'Remove project',
        summary: 'Soft-deletes the project — it will no longer appear to investors.',
        fields: {},
        editable: [],
        destructive: true,
      });
    } else if (step === 'listMyProjects') {
      actions.push({
        id: 'list',
        tool: 'listMyProjects',
        resource: 'projects',
        label: 'List your projects',
        summary: 'Read-only.',
        fields: {},
        editable: [],
        readonly: true,
      });
    }
  }

  return { actions, founderId: opts.founderId };
}

function normalizeFields(fields: Record<string, unknown>): Record<string, unknown> {
  const f = { ...fields };
  if ('targetAmount' in f) {
    const n = Number(f.targetAmount);
    f.targetAmount = Number.isFinite(n) ? n : undefined;
  }
  if ('keywords' in f && !Array.isArray(f.keywords)) {
    f.keywords = String(f.keywords ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return f;
}

// biome-ignore lint/suspicious/noExplicitAny: heterogeneous tool output
function summaryLine(action: PlannedAction, out: any): string {
  if (out?.ok === false) return `⚠️ ${action.label}: ${out.error}`;
  switch (action.resource) {
    case 'account':
      return out.existed
        ? `✓ Account already existed for **${out.name}**.`
        : `✓ Created founder account for **${out.name}** — signed in.`;
    case 'project':
      return `✓ Presented **${out.title}** — status DRAFT, slug \`${out.slug}\`.\n🔖 Keywords: ${(out.keywords ?? []).join(', ')}`;
    case 'publish':
      return '✓ Published — your project is now ACTIVE and visible to investors.';
    case 'edit':
      return `✓ Updated your project (${(out.updated ?? []).join(', ')}).${out.keywords ? `\n🔖 Keywords: ${out.keywords.join(', ')}` : ''}`;
    case 'keywords':
      return `🔖 Keywords saved (shown to investors): ${(out.keywords ?? []).join(', ')}`;
    case 'deck':
      return `✓ Pitch deck uploaded (${out.url}).`;
    case 'update':
      return '✓ Posted a public update to attract investors.';
    case 'remove':
      return '✓ Project removed — it no longer appears to investors.';
    case 'share': {
      const shared = out.shared ?? 0;
      const skipped = Array.isArray(out.skipped) ? out.skipped.length : 0;
      const names = (out.recipients ?? []).map((r: { name: string }) => r.name).join(', ');
      return `✓ Shared with ${shared} chosen investor${shared === 1 ? '' : 's'}${names ? ` (${names})` : ''} — only they were notified.${skipped ? ` ${skipped} selected recipient${skipped === 1 ? ' was' : 's were'} skipped (not an investor).` : ''}`;
    }
    case 'projects': {
      const projects = (out.projects ?? []) as {
        title: string;
        status: string;
        stage?: string;
        raised: number;
        target: number;
      }[];
      if (!projects.length) return 'You have no projects yet.';
      return [
        `Your projects (${projects.length}):`,
        ...projects.map(
          (x) =>
            `• **${x.title}** — ${x.status}, ${x.stage ?? '—'}, ${eur(x.raised)}/${eur(x.target)} raised`,
        ),
      ].join('\n');
    }
    default:
      return `✓ ${action.label}.`;
  }
}

/**
 * Phase 2 — APPLY. Executes the founder-confirmed (and possibly edited)
 * actions, streaming progress. **This is the only path that writes.**
 */
export async function* applyPlan(
  actions: PlannedAction[],
  opts: { founderId?: string | undefined; pace?: number | undefined } = {},
): AsyncGenerator<CopilotChunk> {
  const pace = opts.pace ?? 1;
  const ctx: RunCtx = { founderId: opts.founderId };
  const lines: string[] = [];

  try {
    const needsCampaign = actions.some((a) => CAMPAIGN_TOOLS.includes(a.tool));
    const createsProject = actions.some((a) => a.tool === 'createProject');
    if (ctx.founderId && needsCampaign && !createsProject) {
      try {
        const prisma = await db();
        const latest = await prisma.campaign.findFirst({
          where: { founderId: ctx.founderId },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        if (latest) ctx.campaignId = latest.id;
      } catch {
        // ignore — tools report missing-project
      }
    }

    for (const action of actions) {
      const tool = TOOLS[action.tool as keyof typeof TOOLS];
      if (!tool) continue;
      yield {
        type: 'tool_call',
        tool: action.tool,
        resource: action.resource,
        label: action.label,
      };

      const input = {
        ...normalizeFields(action.fields),
        founderId: ctx.founderId,
        campaignId: ctx.campaignId,
      };
      // biome-ignore lint/suspicious/noExplicitAny: heterogeneous tool output
      const out: any = await tool.handler(input, { logger: console });
      if (out?.founderId) ctx.founderId = out.founderId;
      if (out?.campaignId) ctx.campaignId = out.campaignId;
      if (out?.token) {
        // Fresh account → surface the session token so the web can auto sign-in.
        ctx.token = out.token;
        yield {
          type: 'session',
          token: out.token,
          founderId: out.founderId,
          name: out.name,
          email: action.fields?.email,
        };
      }
      lines.push(summaryLine(action, out));

      if (pace) await sleep(380 * pace + Math.random() * 220 * pace);
      yield { type: 'tool_result', tool: action.tool };
    }

    if (pace) await sleep(150 * pace);
    const text = lines.join('\n') || 'Nothing to apply.';
    for (const token of text.split(' ').map((w, i) => (i === 0 ? w : ` ${w}`))) {
      yield { type: 'token', content: token };
      if (pace) await sleep(18 * pace);
    }
    yield { type: 'done' };
  } catch (err) {
    yield { type: 'error', message: err instanceof Error ? err.message : 'apply failed' };
  }
}

/**
 * Convenience: plan + immediately apply (used by `/invoke` for direct/no-review
 * calls). The reviewed flow uses `buildPlan` then `applyPlan` separately.
 */
export async function* runFounderStream(
  message: string,
  opts: { founderId?: string | undefined; params?: FounderParams | undefined; pace?: number } = {},
): AsyncGenerator<CopilotChunk> {
  const plan = await buildPlan(message, opts);
  yield* applyPlan(plan.actions, { founderId: plan.founderId, pace: opts.pace });
}
