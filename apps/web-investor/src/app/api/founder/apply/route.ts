import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /apply (execute confirmed actions, streamed). */
export async function POST(req: NextRequest) {
  let payload: unknown = {};
  try {
    payload = await req.json();
  } catch {
    // empty body ok
  }
  const upstream = process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090';
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth = req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);

  try {
    const res = await fetch(`${upstream.replace(/\/$/, '')}/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify(payload),
      signal: req.signal,
    });
    if (res.ok && res.body) {
      return new Response(res.body, {
        headers: {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-store, no-transform',
          'x-accel-buffering': 'no',
        },
      });
    }
  } catch {
    // fall through
  }
  return NextResponse.json({ error: 'Founder agent offline' }, { status: 503 });
}
