import { proxyJson } from '@/lib/agent';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /match (sector-matched investors, no writes). */
export function POST(req: NextRequest) {
  return proxyJson(req, '/match', {
    ok: false,
    investors: [],
    error: 'Founder agent offline (port 8090).',
  });
}
