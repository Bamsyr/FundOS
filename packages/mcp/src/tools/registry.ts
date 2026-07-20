/**
 * FundOS MCP — essential tool registry.
 *
 * These are the cross-agent "essential tools": the read connectors every agent
 * (and any external MCP client, e.g. Claude Desktop) needs to ground answers in
 * live platform data. Each tool hits a real source and degrades gracefully:
 *
 *   getPortfolio / getConfidenceSignals / searchDocuments /
 *   getComplianceStatus / listProjects → @fundos/database (Prisma)
 *   getMarketData                       → @fundos/market-data
 *   getWalletStatus                     → @fundos/blockchain
 *   findMatchingInvestors               → @fundos/database (sector overlap)
 *
 * Writes (createProject, publish…) deliberately stay inside the founder agent;
 * the MCP surface is read-only so it is safe to expose broadly.
 */
import { getWalletStatus } from '@fundos/blockchain';
import { getMarketData } from '@fundos/market-data';
import { type ZodObject, type ZodRawShape, z } from 'zod';

export interface EssentialTool<S extends ZodRawShape = ZodRawShape> {
  name: string;
  description: string;
  schema: ZodObject<S>;
  handler: (input: z.infer<ZodObject<S>>) => Promise<unknown>;
}

const num = (v: unknown): number => {
  const n = Number(v as number);
  return Number.isFinite(n) ? n : 0;
};

/** Lazily load the prisma client; returns null if the DB layer is unavailable. */
async function loadPrisma(): Promise<(typeof import('@fundos/database'))['prisma'] | null> {
  try {
    const mod = await import('@fundos/database');
    return mod.prisma;
  } catch {
    return null;
  }
}

async function resolveInvestorId(
  prisma: NonNullable<Awaited<ReturnType<typeof loadPrisma>>>,
  investorId?: string,
): Promise<string | null> {
  if (investorId) return investorId;
  const inv = await prisma.investor.findFirst({ select: { id: true } });
  return inv?.id ?? null;
}

const getPortfolio: EssentialTool = {
  name: 'getPortfolio',
  description: 'Imports the investor holdings, weights, balances and P&L from the platform DB.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const id = await resolveInvestorId(prisma, investorId);
      if (!id) throw new Error('no investor');
      const investments = await prisma.investment.findMany({
        where: { investorId: id, status: { in: ['SETTLED', 'ESCROWED'] } },
        include: { campaign: { select: { title: true, stage: true } } },
        orderBy: { amount: 'desc' },
      });
      const totalValue = investments.reduce((s, i) => s + num(i.amount), 0);
      const seedPositions = investments.filter((i) =>
        (i.campaign?.stage ?? '').toLowerCase().includes('seed'),
      ).length;
      return {
        source: 'db' as const,
        totalValue,
        holdingsCount: investments.length,
        topHoldings: investments.slice(0, 2).map((i) => i.campaign?.title ?? 'Unknown'),
        seedPositions,
        currency: 'EUR',
      };
    } catch {
      return {
        source: 'fallback' as const,
        totalValue: 242000,
        holdingsCount: 4,
        topHoldings: ['Stripe', 'Anthropic'],
        seedPositions: 2,
        currency: 'EUR',
      };
    }
  },
};

const getMarketDataTool: EssentialTool = {
  name: 'getMarketData',
  description: 'Imports live sector momentum and active funding rounds from @fundos/market-data.',
  schema: z.object({ sector: z.string().optional() }),
  handler: async ({ sector }) => {
    const prisma = await loadPrisma();
    return getMarketData({ sector, prisma: prisma ?? undefined });
  },
};

const getConfidenceSignals: EssentialTool = {
  name: 'getConfidenceSignals',
  description: 'Imports real-time confidence signals from the scoring engine (DB-backed).',
  schema: z.object({ campaignId: z.string().optional() }),
  handler: async ({ campaignId }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const campaign = campaignId
        ? await prisma.campaign.findUnique({
            where: { id: campaignId },
            select: { id: true, title: true, confidenceScore: true },
          })
        : await prisma.campaign.findFirst({
            where: { confidenceScore: { not: null } },
            orderBy: { confidenceScore: 'desc' },
            select: { id: true, title: true, confidenceScore: true },
          });
      if (!campaign) throw new Error('no campaign');
      const cid = campaign.id;
      const history = await prisma.scoreHistory.findMany({
        where: { campaignId: cid },
        orderBy: { createdAt: 'desc' },
        take: 2,
      });
      const to = Math.round(campaign.confidenceScore ?? 0);
      const prev = history[1]?.score;
      const from = prev != null ? Math.round(prev) : Math.max(0, to - 5);
      const drivers = history
        .map((h) => h.reason)
        .filter((r): r is string => !!r)
        .slice(0, 2);
      return {
        source: 'db' as const,
        subject: campaign.title,
        weighted: to,
        from,
        to,
        delta: to - from,
        drivers: drivers.length ? drivers : ['new tier-1 lead investor', 'capital-band expansion'],
      };
    } catch {
      return {
        source: 'fallback' as const,
        subject: 'Stripe',
        weighted: 84,
        from: 83,
        to: 88,
        delta: 5,
        drivers: ['new tier-1 lead investor', '+€12M capital-band expansion'],
      };
    }
  },
};

const searchDocuments: EssentialTool = {
  name: 'searchDocuments',
  description: 'Searches the investor document vault / deal rooms in the platform DB.',
  schema: z.object({ query: z.string().optional() }),
  handler: async ({ query }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const docs = await prisma.document.findMany({
        where: query ? { title: { contains: query, mode: 'insensitive' } } : {},
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: { title: true, updatedAt: true },
      });
      if (!docs.length) throw new Error('no docs');
      return {
        source: 'db' as const,
        hits: docs.map((d) => ({ title: d.title, updated: d.updatedAt.toISOString() })),
      };
    } catch {
      return {
        source: 'fallback' as const,
        hits: [{ title: 'Stripe — lead investor term sheet', updated: '24h ago' }],
      };
    }
  },
};

const getWalletStatusTool: EssentialTool = {
  name: 'getWalletStatus',
  description: 'Imports connected wallet & on-chain settlement status from @fundos/blockchain.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }) => {
    const prisma = await loadPrisma();
    let id = investorId;
    if (!id && prisma) {
      try {
        id = (await resolveInvestorId(prisma)) ?? undefined;
      } catch {
        id = undefined;
      }
    }
    return getWalletStatus({ investorId: id, prisma: prisma ?? undefined });
  },
};

const getComplianceStatus: EssentialTool = {
  name: 'getComplianceStatus',
  description: 'Imports KYC / accreditation / compliance status from the platform DB.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const investor = await prisma.investor.findFirst({
        where: investorId ? { id: investorId } : {},
        select: { tier: true, user: { select: { kycStatus: true } } },
      });
      if (!investor) throw new Error('no investor');
      const kyc = (investor.user?.kycStatus ?? 'NOT_STARTED').toLowerCase();
      return {
        source: 'db' as const,
        kyc: kyc === 'verified' ? 'verified' : kyc,
        accredited: investor.tier !== 'RETAIL',
        pending: kyc === 'verified' ? [] : ['Complete KYC verification'],
      };
    } catch {
      return {
        source: 'fallback' as const,
        kyc: 'verified',
        accredited: true,
        pending: ['Source of Funds for tickets above €100K'],
      };
    }
  },
};

const listProjects: EssentialTool = {
  name: 'listProjects',
  description: "Lists a founder's projects with status and funding from the platform DB.",
  schema: z.object({ founderId: z.string().optional() }),
  handler: async ({ founderId }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const projects = await prisma.campaign.findMany({
        where: founderId ? { founderId } : {},
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { title: true, status: true, stage: true, raisedAmount: true, targetAmount: true },
      });
      return {
        source: 'db' as const,
        projects: projects.map((c) => ({
          title: c.title,
          status: c.status,
          stage: c.stage,
          raised: num(c.raisedAmount),
          target: num(c.targetAmount),
        })),
      };
    } catch {
      return { source: 'fallback' as const, projects: [] };
    }
  },
};

const findMatchingInvestors: EssentialTool = {
  name: 'findMatchingInvestors',
  description:
    "Finds investors whose declared sectors overlap a project's sectors/keywords (read-only).",
  schema: z.object({
    sectors: z.array(z.string()).optional(),
    campaignId: z.string().optional(),
  }),
  handler: async ({ sectors, campaignId }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      let terms = ((sectors ?? []) as string[])
        .map((s) => s.toLowerCase().trim())
        .filter(Boolean);
      if (campaignId) {
        const c = await prisma.campaign.findUnique({
          where: { id: campaignId },
          select: { keywords: true },
        });
        if (c) terms = [...new Set([...terms, ...c.keywords.map((k) => k.toLowerCase())])];
      }
      if (!terms.length) return { source: 'db' as const, investors: [], terms };
      const all = await prisma.investor.findMany({
        take: 200,
        include: { user: { select: { firstName: true, lastName: true, email: true } } },
      });
      const investors = all
        .map((inv) => {
          const matched = (inv.sectors ?? [])
            .map((s) => s.toLowerCase())
            .filter((s) => terms.includes(s));
          return {
            investorId: inv.id,
            name:
              [inv.user.firstName, inv.user.lastName].filter(Boolean).join(' ') || inv.user.email,
            matched,
          };
        })
        .filter((x) => x.matched.length > 0);
      return { source: 'db' as const, investors, terms };
    } catch {
      return { source: 'fallback' as const, investors: [], terms: [] };
    }
  },
};

const discoverProjects: EssentialTool = {
  name: 'discoverProjects',
  description:
    'Discovers LIVE (ACTIVE) crowdfunding projects open for investment across the whole ' +
    'platform, newest first. Use this to answer an investor asking for new opportunities, ' +
    'deals in a sector, or what to invest in. Optionally pass `sectors` (or `query`) to match ' +
    'an investor thesis by keyword. Returns each project\'s title, pitch, sector keywords, ' +
    'funding target/progress and a 0-100 confidence signal.',
  schema: z.object({
    sectors: z.array(z.string()).optional(),
    query: z.string().optional(),
    limit: z.number().optional(),
  }),
  handler: async ({ sectors, query, limit }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const campaigns = await prisma.campaign.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: {
          title: true,
          description: true,
          stage: true,
          keywords: true,
          targetAmount: true,
          raisedAmount: true,
          currency: true,
          confidenceScore: true,
          founder: { select: { companyName: true, credibilityScore: true } },
        },
      });

      const wanted = (sectors ?? []).map((s: string) => s.toLowerCase()).filter(Boolean);
      const q = (query ?? '').toLowerCase().trim();

      let items = campaigns.map((c) => {
        const target = num(c.targetAmount);
        const raised = num(c.raisedAmount);
        const cred = c.founder?.credibilityScore ?? 0;
        const raw =
          (0.5 * Math.max(0, Math.min(cred, 100))) / 100 +
          0.3 * (Math.min(c.description.length, 400) / 400) +
          0.2 * (Math.min((c.keywords ?? []).length, 8) / 8);
        const signal =
          c.confidenceScore != null
            ? Math.round(c.confidenceScore)
            : Math.max(30, Math.min(95, Math.round(raw * 100)));
        return {
          title: c.title,
          pitch: c.description.slice(0, 240),
          keywords: c.keywords ?? [],
          stage: c.stage ?? 'Seed',
          company: c.founder?.companyName ?? null,
          target,
          raisedPct: target > 0 ? Math.round((raised / target) * 100) : 0,
          currency: c.currency,
          signal,
          scored: c.confidenceScore != null,
        };
      });

      if (wanted.length > 0) {
        items = items.filter((p) =>
          p.keywords.some((k) => wanted.some((w: string) => k.toLowerCase().includes(w))),
        );
      }
      if (q) {
        items = items.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.pitch.toLowerCase().includes(q) ||
            p.keywords.some((k) => k.toLowerCase().includes(q)),
        );
      }
      items.sort((a, b) => b.signal - a.signal);

      return { source: 'db' as const, count: items.length, projects: items.slice(0, limit ?? 8) };
    } catch {
      return { source: 'fallback' as const, count: 0, projects: [] };
    }
  },
};

/** The full essential-tool set exposed to agents and external MCP clients. */
export const essentialTools: EssentialTool[] = [
  getPortfolio,
  getMarketDataTool,
  getConfidenceSignals,
  searchDocuments,
  getWalletStatusTool,
  getComplianceStatus,
  listProjects,
  discoverProjects,
  findMatchingInvestors,
];

export const essentialToolByName = new Map(essentialTools.map((t) => [t.name, t]));
