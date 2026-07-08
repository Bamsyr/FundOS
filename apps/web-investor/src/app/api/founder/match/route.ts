import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Proxy to the Founder agent's /match (sector-matched investors, no writes). */
export async function POST(req: NextRequest) {
  let payload: unknown = {};
  try {
    payload = await req.json();
  } catch {
    /* empty */
  }
  const upstream = process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090';
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth = req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);
  try {
    const res = await fetch(`${upstream.replace(/\/$/, '')}/match`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
      body: JSON.stringify(payload),
      signal: req.signal,
    });
    if (res.ok) return NextResponse.json(await res.json());
  } catch {
    /* offline */
  }
  return NextResponse.json({ ok: false, investors: [], error: 'Founder agent offline (port 8090).' }, { status: 503 });
}
