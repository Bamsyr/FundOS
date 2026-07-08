import { proxyStream } from '@/lib/agent';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /apply (execute confirmed actions, streamed NDJSON). */
export function POST(req: NextRequest) {
  return proxyStream(req, '/apply');
}
