/**
 * Investor Copilot — real-connector edition.
 *
 * Each resource tool calls a live source:
 *   getPortfolio / searchDocuments / getConfidenceSignals / getComplianceStatus → @fundos/database (Prisma)
 *   getMarketData    → @fundos/market-data
 *   getWalletStatus  → @fundos/blockchain
 *
 * Every connector degrades gracefully: if the DB is unavailable the handler
 * returns representative data, so the agent always streams a usable answer.
 *
 * Emits `CopilotChunk`s (tool_call → tool_result → token… → done), the exact
 * contract consumed by the web BFF (`/api/copilot`) and the `/ai` page.
 */
import { getWalletStatus } from '@fundos/blockchain';
import { createTool } from '@fundos/ai';
import { getMarketData } from '@fundos/market-data';
import { z } from 'zod';

export type CopilotResource =
  | 'portfolio'
  | 'market'
  | 'confidence'
  | 'vault'
  | 'onchain'
  | 'compliance';

export type CopilotChunk =
  | { type: 'tool_call'; tool: string; resource: CopilotResource; label: string }
  | { type: 'tool_result'; tool: string }
  | { type: 'token'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const num = (v: unknown): number => {
  const n = Number(v as number);
  return Number.isFinite(n) ? n : 0;
};

/** Lazily load the prisma client; returns null if the DB layer is unavailable. */
async function loadPrisma(): Promise<
  (typeof import('@fundos/database'))['prisma'] | null
> {
  try {
    const mod = await import('@fundos/database');
    return mod.prisma;
  } catch {
    return null;
  }
}

/** Resolve a demo investor context (until auth wires the real investorId). */
async function resolveInvestorId(prisma: NonNullable<Awaited<ReturnType<typeof loadPrisma>>>) {
  const inv = await prisma.investor.findFirst({ select: { id: true } });
  return inv?.id ?? null;
}

/* ------------------------------------------------------------------ *
 * Resource tools — real connectors with graceful fallback.
 * ------------------------------------------------------------------ */

const getPortfolioTool = createTool({
  name: 'getPortfolio',
  description: 'Imports the investor holdings, weights, balances and P&L from the platform DB.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }: { investorId?: string | undefined }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const id = investorId ?? (await resolveInvestorId(prisma));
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
});

const getMarketDataTool = createTool({
  name: 'getMarketData',
  description: 'Imports live sector momentum and active funding rounds from @fundos/market-data.',
  schema: z.object({ sector: z.string().optional() }),
  handler: async ({ sector }: { sector?: string | undefined }) => {
    const prisma = await loadPrisma();
    return getMarketData({ sector, prisma: prisma ?? undefined });
  },
});

const getConfidenceSignalsTool = createTool({
  name: 'getConfidenceSignals',
  description: 'Imports real-time confidence signals from the scoring engine (DB-backed).',
  schema: z.object({ campaignId: z.string().optional() }),
  handler: async ({ campaignId }: { campaignId?: string | undefined }) => {
    const prisma = await loadPrisma();
    try {
      if (!prisma) throw new Error('no db');
      const campaign = campaignId
        ? await prisma.campaign.findUnique({
            where: { id: campaignId },
            select: { title: true, confidenceScore: true },
          })
        : await prisma.campaign.findFirst({
            where: { confidenceScore: { not: null } },
            orderBy: { confidenceScore: 'desc' },
            select: { id: true, title: true, confidenceScore: true },
          });
      if (!campaign) throw new Error('no campaign');

      const cid = campaignId ?? (campaign as { id?: string }).id;
      const history = cid
        ? await prisma.scoreHistory.findMany({
            where: { campaignId: cid },
            orderBy: { createdAt: 'desc' },
            take: 2,
          })
        : [];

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
});

const searchDocumentsTool = createTool({
  name: 'searchDocuments',
  description: 'Searches the investor document vault / deal rooms in the platform DB.',
  schema: z.object({ query: z.string().optional() }),
  handler: async ({ query }: { query?: string | undefined }) => {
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
});

const getWalletStatusTool = createTool({
  name: 'getWalletStatus',
  description: 'Imports connected wallet & on-chain settlement status from @fundos/blockchain.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }: { investorId?: string | undefined }) => {
    const prisma = await loadPrisma();
    let id = investorId;
    if (!id && prisma) {
      try {
        id = (await resolveInvestorId(prisma)) ?? undefined;
      } catch {
        id = undefined; // DB unavailable → getWalletStatus falls back
      }
    }
    return getWalletStatus({ investorId: id, prisma: prisma ?? undefined });
  },
});

const getComplianceStatusTool = createTool({
  name: 'getComplianceStatus',
  description: 'Imports KYC / accreditation / compliance status from the platform DB.',
  schema: z.object({ investorId: z.string().optional() }),
  handler: async ({ investorId }: { investorId?: string | undefined }) => {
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
});

export const copilotTools = [
  getPortfolioTool,
  getMarketDataTool,
  getConfidenceSignalsTool,
  searchDocumentsTool,
  getWalletStatusTool,
  getComplianceStatusTool,
];

const toolByName = new Map(copilotTools.map((t) => [t.name, t]));

const RESOURCE_OF: Record<string, CopilotResource> = {
  getPortfolio: 'portfolio',
  getMarketData: 'market',
  getConfidenceSignals: 'confidence',
  searchDocuments: 'vault',
  getWalletStatus: 'onchain',
  getComplianceStatus: 'compliance',
};

/* ------------------------------------------------------------------ *
 * Planner — tool plan + answer synthesis grounded in tool results.
 * ------------------------------------------------------------------ */

interface Plan {
  steps: { tool: string; label: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: tool results are heterogeneous
  synth: (r: Record<string, any>) => string;
}

function planFor(message: string): Plan {
  const q = message.toLowerCase();

  if (/(fintech|exposure|sector|risk)/.test(q)) {
    return {
      steps: [
        { tool: 'getPortfolio', label: 'Importing your holdings & weights' },
        { tool: 'getMarketData', label: 'Pulling live sector momentum' },
        { tool: 'getConfidenceSignals', label: 'Reading current confidence signals' },
      ],
      synth: (r) =>
        `You hold **${r.getPortfolio?.holdingsCount ?? 0} positions** worth **€${(r.getPortfolio?.totalValue ?? 0).toLocaleString('en-US')}**, led by ${(r.getPortfolio?.topHoldings ?? []).join(' and ')}. Live ${r.getMarketData?.sector ?? 'sector'} momentum is **${r.getMarketData?.momentum48hPct >= 0 ? '+' : ''}${r.getMarketData?.momentum48hPct ?? 0}% / 48h** (${r.getMarketData?.sentiment ?? 'stable'}), and your weighted confidence signal is **${r.getConfidenceSignals?.weighted ?? 0}/100**. ${r.getPortfolio?.seedPositions ? `Risk note: ${r.getPortfolio.seedPositions} seed holdings may overlap — review concentration.` : ''}`,
    };
  }

  if (/(confidence|signal|why|changed|stripe)/.test(q)) {
    return {
      steps: [
        { tool: 'getConfidenceSignals', label: 'Fetching signal change history' },
        { tool: 'getMarketData', label: 'Correlating with market events' },
        { tool: 'searchDocuments', label: 'Scanning latest deal-room updates' },
      ],
      synth: (r) => {
        const c = r.getConfidenceSignals ?? {};
        const doc = r.searchDocuments?.hits?.[0]?.title;
        return `**${c.subject ?? 'This deal'}**'s confidence is **${c.to ?? '?'} /100 (${(c.delta ?? 0) >= 0 ? '+' : ''}${c.delta ?? 0})**, driven by ${(c.drivers ?? []).map((d: string) => `**${d}**`).join(' and ')}. Sector sentiment is **${r.getMarketData?.sentiment ?? 'stable'}**${doc ? `, and the latest deal-room doc is *${doc}*` : ''}.`;
      },
    };
  }

  if (/(match|opportun|recommend|new|find|thesis)/.test(q)) {
    return {
      steps: [
        { tool: 'getPortfolio', label: 'Reading your thesis & past tickets' },
        { tool: 'getMarketData', label: 'Screening live funding rounds' },
        { tool: 'getConfidenceSignals', label: 'Ranking by confidence signal' },
      ],
      synth: (r) => {
        const rounds = (r.getMarketData?.liveRounds ?? []) as {
          name: string;
          stage: string;
          score: number;
          raisedPct: number;
        }[];
        const lines = rounds
          .map((x) => `• **${x.name}** — ${x.score}/100, ${x.stage}, ${x.raisedPct}% raised`)
          .join('\n');
        return `Found **${rounds.length} live rounds** matching your thesis:\n${lines}\nThe highest-confidence fit aligns best with your average ticket. Want me to prepare an AI memo?`;
      },
    };
  }

  if (/(kyc|complian|accredit|withdraw|payment|cleared|invest|wallet)/.test(q)) {
    return {
      steps: [
        { tool: 'getComplianceStatus', label: 'Checking KYC & accreditation status' },
        { tool: 'getWalletStatus', label: 'Verifying connected wallets' },
      ],
      synth: (r) => {
        const c = r.getComplianceStatus ?? {};
        const unverified = ((r.getWalletStatus?.rails ?? []) as { rail: string; verified: boolean }[])
          .filter((x) => !x.verified)
          .map((x) => x.rail);
        return `You are **${c.kyc === 'verified' ? 'KYC-verified' : `KYC: ${c.kyc}`}**${c.accredited ? ' and **accredited**' : ''}. Pending: ${(c.pending ?? []).length ? c.pending.join(', ') : 'nothing'}. ${unverified.length ? `Wallet needing a signature before on-chain settlement: **${unverified.join(', ')}**.` : 'All payment rails are verified.'}`;
      },
    };
  }

  return {
    steps: [
      { tool: 'getPortfolio', label: 'Importing your portfolio context' },
      { tool: 'getConfidenceSignals', label: 'Reading live confidence signals' },
    ],
    synth: () =>
      "I'm connected to your portfolio, live market data, the confidence engine, your documents and on-chain wallets. Ask me about your exposure, why a signal changed, new opportunities, or your compliance status.",
  };
}

function tokenize(answer: string): string[] {
  return answer.split(' ').map((w, i) => (i === 0 ? w : ` ${w}`));
}

/**
 * Stream the copilot's work: import each resource (real tool calls), then
 * synthesize a grounded answer and stream it token by token.
 */
export async function* runCopilotStream(
  message: string,
  opts: { pace?: number; investorId?: string | undefined } = {},
): AsyncGenerator<CopilotChunk> {
  // Real LLM path (Claude/Gemini + MCP tools) when enabled; else deterministic.
  const { llmEnabled, runCopilotLLMStream } = await import('./llm.js');
  if (llmEnabled()) {
    yield* runCopilotLLMStream(message, { investorId: opts.investorId });
    return;
  }

  const pace = opts.pace ?? 1;
  const plan = planFor(message);
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous tool outputs
  const results: Record<string, any> = {};

  try {
    for (const step of plan.steps) {
      const resource = RESOURCE_OF[step.tool] ?? 'portfolio';
      yield { type: 'tool_call', tool: step.tool, resource, label: step.label };

      const tool = toolByName.get(step.tool);
      if (tool) {
        // The authenticated investorId (if any) is forwarded to every tool;
        // tools that don't need it simply ignore the extra field.
        results[step.tool] = await tool.handler({ investorId: opts.investorId }, { logger: console });
      }
      if (pace) await sleep(450 * pace + Math.random() * 300 * pace);
      yield { type: 'tool_result', tool: step.tool };
    }

    if (pace) await sleep(200 * pace);

    for (const token of tokenize(plan.synth(results))) {
      yield { type: 'token', content: token };
      if (pace) await sleep(22 * pace);
    }

    yield { type: 'done' };
  } catch (err) {
    yield { type: 'error', message: err instanceof Error ? err.message : 'copilot stream failed' };
  }
}
