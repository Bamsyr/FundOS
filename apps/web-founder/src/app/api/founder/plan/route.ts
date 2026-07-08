import { proxyJson } from '@/lib/agent';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /plan (propose actions, no DB writes). */
export function POST(req: NextRequest) {
  return proxyJson(req, '/plan', {
    actions: [],
    note: 'Founder agent offline (start it on port 8090).',
  });
}
