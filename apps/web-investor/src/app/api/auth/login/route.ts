import { signJwt } from '@fundos/auth';
import {
  DEMO_USERS,
  PROFILE_COOKIE,
  type Role,
  TOKEN_COOKIE,
  TOKEN_MAX_AGE,
  encodeProfile,
} from '@/lib/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Claims {
  sub: string;
  role: Role;
  investorId?: string;
}

const ROLE_MAP: Record<string, Role> = {
  INVESTOR: 'investor',
  FOUNDER: 'founder',
  ADMIN: 'admin',
  COMPLIANCE: 'admin',
};

/**
 * POST /api/auth/login — verify credentials, mint a real JWT, set it as an
 * httpOnly cookie. Tries the DB first (real userId + investorId), then the
 * demo accounts.
 */
export async function POST(req: NextRequest) {
  let email = '';
  let password = '';
  try {
    const body = await req.json();
    email = String(body?.email ?? '').trim().toLowerCase();
    password = String(body?.password ?? '');
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password required' }, { status: 400 });
  }

  let claims: Claims | null = null;
  let name = email;

  // --- 1. Real DB lookup (when the database layer is reachable) ---
  try {
    const { prisma } = await import('@fundos/database');
    const bcrypt = (await import('bcryptjs')).default;
    const user = await prisma.user.findUnique({
      where: { email },
      include: { investorProfile: { select: { id: true } } },
    });
    if (user && (await bcrypt.compare(password, user.passwordHash))) {
      claims = { sub: user.id, role: ROLE_MAP[user.role] ?? 'investor' };
      if (user.investorProfile?.id) claims.investorId = user.investorProfile.id;
      name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
    }
  } catch (err) {
    console.error('[login] DB path failed, using demo fallback:', err);
  }

  // --- 2. Demo accounts fallback ---
  if (!claims) {
    const demo = DEMO_USERS[email];
    if (demo && demo.password === password) {
      claims = { sub: demo.sub, role: demo.role };
      name = demo.name;
    }
  }

  if (!claims) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }

  const token = await signJwt(claims);
  const profile = { name, email, role: claims.role };

  const res = NextResponse.json({ user: profile });
  const cookieBase = { path: '/', maxAge: TOKEN_MAX_AGE, sameSite: 'lax' as const };
  res.cookies.set(TOKEN_COOKIE, token, { ...cookieBase, httpOnly: true });
  res.cookies.set(PROFILE_COOKIE, encodeProfile(profile), cookieBase);
  return res;
}
