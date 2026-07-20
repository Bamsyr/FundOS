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
 * POST /api/founder/images — ask the Founder agent for AI-generated cover
 * proposals for a project. Body: { campaignId?, title?, description?, sector?,
 * keywords?, count? } → { proposals: [{ id, style, prompt, url }], campaignId }.
 */
export async function POST(req: NextRequest): Promise<Response> {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    /* empty body ok */
  }
  try {
    const res = await fetch(`${upstream()}/images`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeader(req) },
      body: JSON.stringify(body),
      // Generous: the agent runs the model to write concepts. Abort if the
      // client disconnects OR the upstream stalls past the deadline.
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(120_000)]),
    });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json(
      { proposals: [], error: 'Image service is unavailable (start the Founder agent on port 8090).' },
      { status: 503 },
    );
  }
}
