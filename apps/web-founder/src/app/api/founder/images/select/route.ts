import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function upstream(): string {
  return (process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090').replace(/\/$/, '');
}

function authHeader(req: NextRequest): Record<string, string> {
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth = req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);
  return auth ? { authorization: auth } : {};
}

/**
 * POST /api/founder/images/select — save the chosen visual as the project cover.
 * Body: { campaignId, imageUrl } → { ok, campaignId, imageUrl }.
 */
export async function POST(req: NextRequest): Promise<Response> {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
  }
  try {
    const res = await fetch(`${upstream()}/images/select`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeader(req) },
      body: JSON.stringify(body),
      // Longer: the agent downloads the rendered image and uploads it to storage.
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(45_000)]),
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Image service is unavailable (start the Founder agent on port 8090).' },
      { status: 503 },
    );
  }
}
