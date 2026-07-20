import { proxyJson } from '@/lib/agent';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /qualify (intake + completeness + questions). */
export function POST(req: NextRequest) {
  return proxyJson(req, '/qualify', { error: 'Founder agent offline (port 8090).' });
}
