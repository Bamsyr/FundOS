/**
 * @fundos/market-data — live market & funding-round signals.
 *
 * Backed by the FundOS platform data (active campaigns + scoring history).
 * The Prisma client is injected (dependency-free package); if it is missing
 * or a query fails, representative fallback data is returned so callers
 * (e.g. the investor copilot) always get a usable result.
 */

export interface LiveRound {
  name: string;
  stage: string;
  score: number;
  raisedPct: number;
}

export interface MarketData {
  sector: string;
  momentum48hPct: number;
  sentiment: 'rising' | 'stable' | 'cooling';
  liveRounds: LiveRound[];
  source: 'db' | 'fallback';
}

export interface GetMarketDataOptions {
  sector?: string | undefined;
  /** Injected `@fundos/database` prisma client (typed loosely to stay decoupled). */
  prisma?: unknown;
}

interface CampaignRow {
  title: string;
  stage: string | null;
  confidenceScore: number | null;
  raisedAmount: unknown;
  targetAmount: unknown;
}

interface ScoreRow {
  score: number;
  createdAt: Date;
}

interface PrismaLike {
  campaign: {
    findMany(args: unknown): Promise<CampaignRow[]>;
  };
  scoreHistory: {
    findMany(args: unknown): Promise<ScoreRow[]>;
  };
}

const FALLBACK_ROUNDS: LiveRound[] = [
  { name: 'NeuraMesh', stage: 'Series A', score: 84, raisedPct: 40 },
  { name: 'CyberVault', stage: 'Series A', score: 89, raisedPct: 62 },
  { name: 'GreenNode', stage: 'Seed', score: 79, raisedPct: 90 },
];

const num = (v: unknown): number => {
  const n = Number(v as number);
  return Number.isFinite(n) ? n : 0;
};

export async function getMarketData(opts: GetMarketDataOptions = {}): Promise<MarketData> {
  const sector = opts.sector ?? 'fintech';
  try {
    const db = opts.prisma as PrismaLike | undefined;
    if (!db) throw new Error('no prisma client');

    const campaigns = await db.campaign.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { confidenceScore: 'desc' },
      take: 5,
    });

    if (!campaigns.length) throw new Error('no active campaigns');

    const liveRounds: LiveRound[] = campaigns.map((c) => {
      const target = num(c.targetAmount);
      return {
        name: c.title,
        stage: c.stage ?? '—',
        score: Math.round(c.confidenceScore ?? 0),
        raisedPct: target > 0 ? Math.round((num(c.raisedAmount) / target) * 100) : 0,
      };
    });

    // 48h momentum ≈ average recent score delta across the sector.
    const since = new Date(Date.now() - 48 * 3600 * 1000);
    const recent = await db.scoreHistory.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
    });
    let momentum48hPct = 0;
    if (recent.length >= 2) {
      const first = recent[0]?.score ?? 0;
      const last = recent[recent.length - 1]?.score ?? 0;
      momentum48hPct = first > 0 ? Math.round(((last - first) / first) * 100) : 0;
    }

    const sentiment: MarketData['sentiment'] =
      momentum48hPct > 3 ? 'rising' : momentum48hPct < -3 ? 'cooling' : 'stable';

    return { sector, momentum48hPct, sentiment, liveRounds, source: 'db' };
  } catch {
    return { sector, momentum48hPct: 12, sentiment: 'rising', liveRounds: FALLBACK_ROUNDS, source: 'fallback' };
  }
}
