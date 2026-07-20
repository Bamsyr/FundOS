import { verifyJwt } from '@fundos/auth';
import { TOKEN_COOKIE } from '@/lib/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/founder/projects — the signed-in founder's projects, read directly
 * from the DB (read-only; writes go through the agent). Resolves founderId from
 * the JWT (`founderId` claim, else `sub` → Founder lookup).
 */
export async function GET(req: NextRequest) {
  const token = req.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ authenticated: false, projects: [] }, { status: 401 });
  }
  try {
    const claims = (await verifyJwt(token)) as { sub?: string; founderId?: string };
    const { prisma } = await import('@fundos/database');

    let founderId = claims.founderId;
    if (!founderId && claims.sub) {
      const f = await prisma.founder.findUnique({
        where: { userId: claims.sub },
        select: { id: true },
      });
      founderId = f?.id;
    }
    if (!founderId) return NextResponse.json({ authenticated: true, founder: false, projects: [] });

    const campaigns = await prisma.campaign.findMany({
      where: { founderId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        stage: true,
        raisedAmount: true,
        targetAmount: true,
        keywords: true,
        imageUrl: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      authenticated: true,
      founder: true,
      projects: campaigns.map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        status: c.status,
        stage: c.stage,
        keywords: c.keywords,
        imageUrl: c.imageUrl,
        raised: Number(c.raisedAmount),
        target: Number(c.targetAmount),
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json({ authenticated: false, projects: [] }, { status: 401 });
  }
}
