import { verifyJwt } from '@fundos/auth';
import { type CopilotChunk, pickScenario, tokenize } from '@/lib/copilot';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Access rule: investor data is investor-only. A founder (or any non-investor
 * authenticated session) must NOT reach the investor copilot. One-way
 * visibility — founders are visible to investors, never the reverse.
 */
async function denyNonInvestor(req: NextRequest): Promise<NextResponse | null> {
  const token = req.cookies.get('fundos_token')?.value ?? req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token) return null; // anonymous demo allowed
  try {
    const claims = await verifyJwt(token);
    if (claims.role && claims.role !== 'investor') {
      return NextResponse.json(
        { error: 'Forbidden', message: 'Investor data is not accessible to founder accounts.' },
        { status: 403 },
      );
    }
  } catch {
    // invalid token → treat as anonymous
  }
  return null;
}

/**
 * Streaming copilot endpoint.
 *
 * - If `AGENT_COPILOT_URL` is set, proxies to the real agent service
 *   (e.g. agent-investor-copilot `/invoke`) and pipes its stream through.
 * - Otherwise streams a realistic mock that follows the CopilotChunk contract,
 *   so the frontend works end-to-end with no backend.
 *
 * Wire format: NDJSON — one JSON `CopilotChunk` per line.
 */
export async function POST(req: NextRequest) {
  const denied = await denyNonInvestor(req);
  if (denied) return denied;

  let message = '';
  try {
    const body = await req.json();
    message = typeof body?.message === 'string' ? body.message : '';
  } catch {
    // ignore — empty message falls through to the default scenario
  }

  const upstream = process.env.AGENT_COPILOT_URL;
  if (upstream) {
    try {
      // Forward the caller's identity so the agent resolves the real investorId:
      // explicit Authorization header, else the session cookie set at login.
      const cookieToken = req.cookies.get('fundos_token')?.value;
      const auth =
        req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);
      const res = await fetch(`${upstream.replace(/\/$/, '')}/invoke`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(auth ? { authorization: auth } : {}),
        },
        body: JSON.stringify({ message }),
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
      // fall back to mock stream below
    }
  }

  const scenario = pickScenario(message);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: CopilotChunk) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(chunk)}\n`));

      try {
        // Real-time resource import — one tool call per resource.
        for (const step of scenario.steps) {
          if (req.signal.aborted) break;
          send({ type: 'tool_call', tool: step.tool, resource: step.resource, label: step.label });
          await sleep(650 + Math.random() * 400);
          send({ type: 'tool_result', tool: step.tool });
        }

        await sleep(250);

        // Stream the synthesized answer token by token.
        for (const token of tokenize(scenario.answer)) {
          if (req.signal.aborted) break;
          send({ type: 'token', content: token });
          await sleep(22);
        }

        send({ type: 'done' });
      } catch (err) {
        send({ type: 'error', message: err instanceof Error ? err.message : 'stream failed' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
