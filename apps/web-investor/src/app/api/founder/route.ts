import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * BFF for the Founder Copilot agent (port 8090).
 * Forwards the founder's identity (Authorization header or session cookie) and
 * streams the agent's NDJSON CopilotChunks back to the browser. The agent
 * performs the real DB writes; if it is unreachable we stream a clear notice.
 */
export async function POST(req: NextRequest) {
  let payload: { message?: string; params?: unknown } = {};
  try {
    payload = await req.json();
  } catch {
    // empty body is fine
  }

  const upstream = process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090';
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth =
    req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);

  try {
    const res = await fetch(`${upstream.replace(/\/$/, '')}/invoke`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: auth } : {}),
      },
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
    // fall through to offline notice
  }

  // Offline fallback — the agent owns the DB writes, so we cannot fake them.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (c: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(c)}\n`));
      send({ type: 'token', content: '⚠️ The Founder agent is offline. Start it with ' });
      send({ type: 'token', content: '`pnpm --filter @fundos/agent-founder-copilot dev` (port 8090).' });
      send({ type: 'done' });
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' },
  });
}
