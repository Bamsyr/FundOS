import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/founders/:id — public founder profile + their published projects.
 *
 * Investors (and anyone) can consult a founder's details and live projects.
 * This is intentionally one-way: there is no founder-facing endpoint that
 * exposes investor data — the founder agent is founder-side only.
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { prisma } = await import('@fundos/database');
    const founder = await prisma.founder.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        companyName: true,
        bio: true,
        website: true,
        credibilityScore: true,
        campaigns: {
          where: { status: 'ACTIVE' }, // soft-deleted excluded by extension
          orderBy: { createdAt: 'desc' },
          select: {
            slug: true,
            title: true,
            description: true,
            stage: true,
            status: true,
            confidenceScore: true,
            raisedAmount: true,
            targetAmount: true,
            currency: true,
            keywords: true,
            imageUrl: true,
          },
        },
      },
    });

    if (!founder) {
      return NextResponse.json({ error: 'Founder not found' }, { status: 404 });
    }

    return NextResponse.json({
      founder: {
        id: founder.id,
        companyName: founder.companyName,
        bio: founder.bio,
        website: founder.website,
        credibilityScore: founder.credibilityScore,
      },
      projects: founder.campaigns.map((c) => ({
        slug: c.slug,
        title: c.title,
        description: c.description,
        stage: c.stage,
        status: c.status,
        confidenceScore: c.confidenceScore,
        raised: Number(c.raisedAmount),
        target: Number(c.targetAmount),
        currency: c.currency,
        keywords: c.keywords,
        imageUrl: c.imageUrl,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
