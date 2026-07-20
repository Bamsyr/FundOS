import { PROFILE_COOKIE, TOKEN_COOKIE, TOKEN_MAX_AGE, encodeProfile } from '@/lib/auth';
import { verifyJwt } from '@fundos/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/session — establish a founder session from an agent-minted JWT.
 *
 * Used to auto sign-in right after the Copilot creates the account: the agent
 * streams a `session` chunk with its freshly minted token (same JWT_SECRET as the
 * web app), and the browser posts it here to get the httpOnly session cookies —
 * no manual login step. The token is verified before it is trusted.
 */
export async function POST(req: NextRequest) {
  let token = '';
  try {
    token = String((await req.json())?.token ?? '');
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (!token) return NextResponse.json({ error: 'Missing token' }, { status: 400 });

  let payload: { sub?: string; founderId?: string };
  try {
    payload = (await verifyJwt(token)) as { sub?: string; founderId?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }

  // Resolve display name/email for the profile cookie (best-effort).
  let name = '';
  let email = '';
  try {
    const { prisma } = await import('@fundos/database');
    const user = payload.sub
      ? await prisma.user.findUnique({
          where: { id: String(payload.sub) },
          select: { email: true, firstName: true, lastName: true },
        })
      : null;
    if (user) {
      email = user.email;
      name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
    }
  } catch {
    // fall through with a token-only session
  }

  const profile = { name: name || email || 'Founder', email, role: 'founder' as const };
  const res = NextResponse.json({ ok: true, user: profile });
  const cookieBase = { path: '/', maxAge: TOKEN_MAX_AGE, sameSite: 'lax' as const };
  res.cookies.set(TOKEN_COOKIE, token, { ...cookieBase, httpOnly: true });
  res.cookies.set(PROFILE_COOKIE, encodeProfile(profile), cookieBase);
  return res;
}
