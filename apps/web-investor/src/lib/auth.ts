/**
 * Web auth helpers — cookie names, demo accounts, profile (de)serialization.
 *
 * The real token is always a signed JWT from `@fundos/auth`. Credentials are
 * verified against the DB when available; otherwise the demo accounts below
 * let the flow work end-to-end (the seeded demo password is `Demo1234!`).
 */
export const TOKEN_COOKIE = 'fundos_token';
export const PROFILE_COOKIE = 'fundos_profile';
export const TOKEN_MAX_AGE = 7 * 24 * 60 * 60; // 7 days

export type Role = 'investor' | 'founder' | 'admin';

export interface DemoUser {
  password: string;
  sub: string;
  role: Role;
  name: string;
}

/** Mirrors the seed (packages/database/prisma/seed.ts). */
export const DEMO_USERS: Record<string, DemoUser> = {
  'sarah@fundos.io': { password: 'Demo1234!', sub: 'demo-sarah', role: 'investor', name: 'Sarah Martin' },
  'omar@fundos.io': { password: 'Demo1234!', sub: 'demo-omar', role: 'investor', name: 'Omar Bennani' },
  'yassine@fundos.io': { password: 'Demo1234!', sub: 'demo-yassine', role: 'founder', name: 'Yassine Fundos' },
};

export interface Profile {
  name: string;
  email: string;
  role: Role;
}

export function encodeProfile(p: Profile): string {
  return Buffer.from(JSON.stringify(p), 'utf8').toString('base64');
}

export function decodeProfile(raw: string | undefined): Profile | null {
  if (!raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as Profile;
  } catch {
    return null;
  }
}
