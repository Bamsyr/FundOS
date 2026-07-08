import { verifyJwt } from '@fundos/auth';
import { PROFILE_COOKIE, TOKEN_COOKIE, decodeProfile } from '@/lib/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/auth/me — returns the current founder session (verified) or 401. */
export async function GET(req: NextRequest) {
  const token = req.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  try {
    const claims = (await verifyJwt(token)) as { role?: string; founderId?: string };
    const profile = decodeProfile(req.cookies.get(PROFILE_COOKIE)?.value);
    return NextResponse.json({
      authenticated: true,
      user: {
        name: profile?.name ?? 'Founder',
        email: profile?.email ?? '',
        role: claims.role ?? 'founder',
        founderId: claims.founderId ?? null,
      },
    });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
}
