import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Live event feed (Server-Sent Events), consumed by the `/ai` page via
 * `EventSource('/api/events')`.
 *
 * In production this proxies the api-gateway SSE stream (Pub/Sub `fundos.*`).
 * Here it emits representative events so the feed is live with no backend.
 */
const SAMPLES = [
  { tone: 'confidence', text: 'Anthropic confidence +3 → 85' },
  { tone: 'settlement', text: 'USDC settlement confirmed on Polygon' },
  { tone: 'match', text: 'New Series A match: CyberVault (89/100)' },
  { tone: 'confidence', text: 'Mistral AI signal −2 → 72' },
  { tone: 'confidence', text: 'Stripe confidence +5 → 88' },
];

export function GET(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));

      // Initial burst so the feed isn't empty.
      send({ tone: 'confidence', text: 'Stripe confidence +5 → 88' });
      send({ tone: 'match', text: '2 new matches for your thesis' });

      const tick = setInterval(() => {
        const s = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
        if (s) send(s);
      }, 7000);

      const keepAlive = setInterval(() => controller.enqueue(encoder.encode(': ping\n\n')), 15000);

      const close = () => {
        clearInterval(tick);
        clearInterval(keepAlive);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener('abort', close);
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
