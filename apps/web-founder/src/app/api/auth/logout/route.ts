import { PROFILE_COOKIE, TOKEN_COOKIE } from '@/lib/auth';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/logout — clears the session cookies. */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  for (const name of [TOKEN_COOKIE, PROFILE_COOKIE]) {
    res.cookies.set(name, '', { path: '/', maxAge: 0 });
  }
  return res;
}
