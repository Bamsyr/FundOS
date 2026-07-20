import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/founders — the live deal flow: every ACTIVE project across founders,
 * newest first, so investors discover real published rounds (not mock data).
 *
 * Query params (all optional):
 *   q      — free-text filter over title / description / keywords
 *   sector — keyword/sector filter (matches a project keyword, case-insensitive)
 *   limit  — max rows (default 60)
 *
 * Each project carries a `signal` 0–100: the founder's real `confidenceScore`
 * when scored, otherwise a derived signal so the deal always shows a strength.
 */
export async function GET(req: NextRequest) {
  try {
    const { prisma } = await import('@fundos/database');
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') ?? '').trim().toLowerCase();
    const sector = (searchParams.get('sector') ?? '').trim().toLowerCase();
    const limit = Math.min(Number(searchParams.get('limit')) || 60, 120);

    const campaigns = await prisma.campaign.findMany({
      where: { status: 'ACTIVE' }, // soft-deleted excluded by the extension
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        stage: true,
        confidenceScore: true,
        raisedAmount: true,
        targetAmount: true,
        currency: true,
        keywords: true,
        imageUrl: true,
        createdAt: true,
        founder: { select: { id: true, companyName: true, credibilityScore: true } },
      },
    });

    let projects = campaigns.map((c) => {
      const target = Number(c.targetAmount);
      const raised = Number(c.raisedAmount);
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        description: c.description,
        stage: c.stage ?? 'Seed',
        keywords: c.keywords ?? [],
        imageUrl: c.imageUrl ?? null,
        target,
        raised,
        currency: c.currency,
        progress: target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0,
        founderId: c.founder?.id ?? null,
        company: c.founder?.companyName ?? null,
        credibility: c.founder?.credibilityScore ?? 0,
        scored: c.confidenceScore != null,
        signal: signalFor(c.confidenceScore, c.founder?.credibilityScore ?? 0, c.description, c.keywords),
        createdAt: c.createdAt,
      };
    });

    if (sector) {
      projects = projects.filter((p) => p.keywords.some((k) => k.toLowerCase().includes(sector)));
    }
    if (q) {
      projects = projects.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.keywords.some((k) => k.toLowerCase().includes(q)),
      );
    }

    return NextResponse.json({ projects: projects.slice(0, limit), total: projects.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, projects: [] }, { status: 500 });
  }
}

/**
 * Real confidence score when the project has been scored, else a derived signal
 * from what we know (founder credibility, description richness, keyword breadth)
 * so the deal flow never shows an empty/`null` strength.
 */
function signalFor(
  confidence: number | null,
  credibility: number,
  description: string,
  keywords: string[],
): number {
  if (confidence != null) return Math.round(confidence);
  const descScore = Math.min(description.length, 400) / 400; // 0..1
  const kwScore = Math.min(keywords.length, 8) / 8; // 0..1
  const cred = Math.max(0, Math.min(credibility, 100)) / 100; // 0..1
  const raw = 0.5 * cred + 0.3 * descScore + 0.2 * kwScore; // 0..1
  return Math.max(30, Math.min(95, Math.round(raw * 100)));
}
