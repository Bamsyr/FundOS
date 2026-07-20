import { type NextRequest, NextResponse } from 'next/server';

/** Forward the founder identity (Authorization header or session cookie). */
function authHeader(req: NextRequest): Record<string, string> {
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth = req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);
  return auth ? { authorization: auth } : {};
}

function upstream(): string {
  return (process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090').replace(/\/$/, '');
}

async function readBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/** Proxy a JSON request/response to a founder-agent endpoint. */
export async function proxyJson(
  req: NextRequest,
  path: string,
  offline: unknown,
): Promise<Response> {
  const payload = await readBody(req);
  try {
    const res = await fetch(`${upstream()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeader(req) },
      body: JSON.stringify(payload),
      signal: req.signal,
    });
    if (res.ok) return NextResponse.json(await res.json());
  } catch {
    /* fall through */
  }
  return NextResponse.json(offline, { status: 503 });
}

/** Proxy a streaming (NDJSON) founder-agent endpoint straight to the browser. */
export async function proxyStream(req: NextRequest, path: string): Promise<Response> {
  const payload = await readBody(req);
  try {
    const res = await fetch(`${upstream()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeader(req) },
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
    /* fall through */
  }
  return NextResponse.json({ error: 'Founder agent offline (port 8090).' }, { status: 503 });
}
