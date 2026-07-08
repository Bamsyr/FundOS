import { type NextRequest, NextResponse } from 'next/server';
import { extractText, getDocumentProxy } from 'unpdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function upstream(): string {
  return (process.env.AGENT_FOUNDER_URL ?? 'http://localhost:8090').replace(/\/$/, '');
}

/** Forward the founder identity (Authorization header or session cookie). */
function authHeader(req: NextRequest): Record<string, string> {
  const cookieToken = req.cookies.get('fundos_token')?.value;
  const auth = req.headers.get('authorization') ?? (cookieToken ? `Bearer ${cookieToken}` : null);
  return auth ? { authorization: auth } : {};
}

/**
 * POST /api/founder/ingest — accept a dropped project PDF (multipart `file`),
 * extract its text, and hand it to the Founder agent's /ingest, which proposes
 * the onboarding plan (create account if needed + create project). The founder
 * then reviews/edits and confirms via /api/founder/apply.
 */
export async function POST(req: NextRequest): Promise<Response> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected a multipart upload.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'No PDF file provided.' }, { status: 400 });
  }
  if (file.type && !file.type.includes('pdf')) {
    return NextResponse.json({ error: 'Only PDF files are supported.' }, { status: 415 });
  }

  // Extract the document text (deterministic, no external service).
  let text = '';
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await getDocumentProxy(bytes);
    const out = await extractText(pdf, { mergePages: true });
    text = Array.isArray(out.text) ? out.text.join('\n') : out.text;
  } catch {
    return NextResponse.json(
      { error: 'Could not read the PDF (is it a valid PDF?).' },
      {
        status: 422,
      },
    );
  }
  if (!text.trim()) {
    return NextResponse.json(
      { error: 'The PDF has no extractable text (a scanned image needs OCR).' },
      { status: 422 },
    );
  }

  try {
    const res = await fetch(`${upstream()}/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeader(req) },
      body: JSON.stringify({ text, filename: file.name }),
      signal: req.signal,
    });
    if (res.ok) return NextResponse.json(await res.json());
  } catch {
    /* fall through */
  }
  return NextResponse.json(
    { actions: [], note: 'Founder agent offline (start it on port 8090).' },
    { status: 503 },
  );
}
