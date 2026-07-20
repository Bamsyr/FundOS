import { proxyJson } from '@/lib/agent';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /generate (deliverables + readiness + actions). */
export function POST(req: NextRequest) {
  return proxyJson(req, '/generate', { error: 'Founder agent offline (port 8090).' });
}
