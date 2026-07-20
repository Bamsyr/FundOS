import { verifyJwt } from '@fundos/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function userIdFromCookie(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get('fundos_token')?.value;
  if (!token) return null;
  try {
    const c = await verifyJwt(token);
    return c.sub ?? null;
  } catch {
    return null;
  }
}

/** GET — unread notifications for the signed-in user (drives the toaster). */
export async function GET(req: NextRequest) {
  const userId = await userIdFromCookie(req);
  if (!userId) return NextResponse.json({ notifications: [] });
  try {
    const { prisma } = await import('@fundos/database');
    const notifications = await prisma.notification.findMany({
      where: { userId, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, title: true, message: true, level: true, metadata: true, createdAt: true },
    });
    return NextResponse.json({ notifications });
  } catch {
    return NextResponse.json({ notifications: [] });
  }
}

/** POST { ids } — mark notifications as read. */
export async function POST(req: NextRequest) {
  const userId = await userIdFromCookie(req);
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });
  let ids: string[] = [];
  try {
    const body = await req.json();
    ids = Array.isArray(body?.ids) ? body.ids : [];
  } catch {
    /* empty */
  }
  if (!ids.length) return NextResponse.json({ ok: true, updated: 0 });
  try {
    const { prisma } = await import('@fundos/database');
    const r = await prisma.notification.updateMany({
      where: { id: { in: ids }, userId },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true, updated: r.count });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
