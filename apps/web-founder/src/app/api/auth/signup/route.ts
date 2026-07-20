import { signJwt } from '@fundos/auth';
import {
  PROFILE_COOKIE,
  TOKEN_COOKIE,
  TOKEN_MAX_AGE,
  encodeProfile,
} from '@/lib/auth';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/signup — create a real founder account (User + Founder profile),
 * mint a JWT carrying `founderId`, and set the session cookies. This gives the
 * founder a persistent identity so every agent action (create/publish/share)
 * resolves the right founder. Mirrors the agent's `createFounderAccount` tool.
 */
export async function POST(req: NextRequest) {
  let email = '';
  let password = '';
  let firstName = '';
  let lastName = '';
  let companyName = '';
  try {
    const body = await req.json();
    email = String(body?.email ?? '')
      .trim()
      .toLowerCase();
    password = String(body?.password ?? '');
    firstName = String(body?.firstName ?? '').trim();
    lastName = String(body?.lastName ?? '').trim();
    companyName = String(body?.companyName ?? '').trim();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
  }

  try {
    const { prisma } = await import('@fundos/database');
    const bcrypt = (await import('bcryptjs')).default;

    const existing = await prisma.user.findUnique({
      where: { email },
      include: { founderProfile: { select: { id: true } } },
    });
    if (existing) {
      // Already registered — don't silently overwrite; ask them to sign in.
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 },
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'FOUNDER',
        firstName: firstName || 'New',
        lastName: lastName || 'Founder',
        kycStatus: 'VERIFIED',
        founderProfile: {
          create: {
            companyName: companyName || `${firstName || 'New'} Ventures`,
            companyRegNumber: `REG-${Date.now().toString(36).toUpperCase()}`,
          },
        },
      },
      include: { founderProfile: { select: { id: true } } },
    });

    const founderId = user.founderProfile?.id ?? '';
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || email;
    const token = await signJwt({ sub: user.id, role: 'founder', founderId });
    const profile = { name, email, role: 'founder' as const };

    const res = NextResponse.json({ user: profile, founderId });
    const cookieBase = { path: '/', maxAge: TOKEN_MAX_AGE, sameSite: 'lax' as const };
    res.cookies.set(TOKEN_COOKIE, token, { ...cookieBase, httpOnly: true });
    res.cookies.set(PROFILE_COOKIE, encodeProfile(profile), cookieBase);
    return res;
  } catch (err) {
    console.error('[signup] failed:', err);
    return NextResponse.json(
      { error: 'Could not create the account (is the database running?).' },
      { status: 500 },
    );
  }
}
