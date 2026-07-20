import { SignJWT, jwtVerify } from 'jose';

export interface JwtPayload {
  sub: string; // userId
  role: 'investor' | 'founder' | 'admin';
  investorId?: string; // si role === 'investor'
  founderId?: string; // si role === 'founder'
  iat: number;
  exp: number;
}

/**
 * Resolve the signing secret **at call time**, not at import time.
 *
 * Agents import `@fundos/auth` before their runtime loads `.env` (which sets
 * JWT_SECRET), so a module-level `const secret = …process.env.JWT_SECRET` would
 * capture the `default-secret-change-me` fallback and never match tokens signed
 * by the web apps. Reading it lazily keeps signing and verifying in sync.
 */
function getSecret(): Uint8Array {
  return new TextEncoder().encode(process.env.JWT_SECRET || 'default-secret-change-me');
}

export async function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + 7 * 24 * 60 * 60; // 7 days

  return new SignJWT({ ...payload, iat, exp })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(getSecret());
}

export async function verifyJwt(token: string): Promise<JwtPayload> {
  const { payload } = await jwtVerify(token, getSecret());
  return payload as unknown as JwtPayload;
}
