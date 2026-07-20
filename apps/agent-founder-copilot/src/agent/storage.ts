/**
 * Image storage — turns an ephemeral provider URL (e.g. Pollinations, which
 * renders on demand) into a durable asset the platform owns.
 *
 * Backends, in order of preference:
 *   1. **GCS** when `GCS_BUCKET_IMAGES`/`GCS_BUCKET_DOCUMENTS` is set — the
 *      production path; uploads and returns a public object URL.
 *   2. **Local disk** (dev default) — writes under `MEDIA_DIR` and returns a
 *      `MEDIA_BASE_URL/media/<key>` URL served by this agent (see the /media
 *      route in main.ts).
 *   3. **Source URL** — graceful fallback if neither can store (feature still
 *      works, just still pointing at the provider).
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export type StorageBackend = 'gcs' | 'local' | 'source';

export interface StoredImage {
  url: string;
  backend: StorageBackend;
}

/** Where local media is written; served back by the agent's /media route. */
export function mediaDir(): string {
  return process.env.MEDIA_DIR ?? join(tmpdir(), 'fundos-media');
}

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB cap — cover images are small.

function extFor(contentType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
  };
  return map[contentType.split(';')[0]?.trim().toLowerCase() ?? ''] ?? 'jpg';
}

/** Fetch the source image with a timeout and a size cap. Throws on non-image. */
async function fetchImage(url: string): Promise<{ bytes: Buffer; contentType: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`source image ${res.status}`);
  const contentType = res.headers.get('content-type') ?? 'image/jpeg';
  if (!contentType.startsWith('image/')) throw new Error(`not an image (${contentType})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) {
    throw new Error(`image size out of range (${buf.byteLength})`);
  }
  return { bytes: buf, contentType };
}

async function uploadToGcs(
  bucketName: string,
  key: string,
  bytes: Buffer,
  contentType: string,
): Promise<StoredImage> {
  // Lazy import so the agent runs even when the SDK isn't installed.
  const { Storage } = await import('@google-cloud/storage');
  const storage = new Storage(
    process.env.GCP_PROJECT_ID ? { projectId: process.env.GCP_PROJECT_ID } : {},
  );
  const file = storage.bucket(bucketName).file(key);
  await file.save(bytes, {
    contentType,
    resumable: false,
    metadata: { cacheControl: 'public, max-age=31536000, immutable' },
  });
  // Best-effort public read (no-op/err under uniform bucket-level access).
  try {
    await file.makePublic();
  } catch {
    // bucket policy governs access
  }
  const base = process.env.GCS_PUBLIC_BASE_URL ?? 'https://storage.googleapis.com';
  return { url: `${base.replace(/\/$/, '')}/${bucketName}/${key}`, backend: 'gcs' };
}

async function writeLocal(key: string, bytes: Buffer): Promise<StoredImage> {
  const dir = mediaDir();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, key), bytes);
  const base = process.env.MEDIA_BASE_URL ?? `http://localhost:${process.env.PORT ?? 8090}`;
  return { url: `${base.replace(/\/$/, '')}/media/${key}`, backend: 'local' };
}

/**
 * Download `sourceUrl` and store it durably; returns the stored URL (or the
 * source URL unchanged if storage isn't available). `keyBase` seeds a stable,
 * collision-resistant object key.
 */
export async function storeImageFromUrl(sourceUrl: string, keyBase: string): Promise<StoredImage> {
  let bytes: Buffer;
  let contentType: string;
  try {
    ({ bytes, contentType } = await fetchImage(sourceUrl));
  } catch {
    // Can't fetch the source → keep the original URL (feature still works).
    return { url: sourceUrl, backend: 'source' };
  }

  const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 16);
  const safeBase = keyBase.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'cover';
  const key = `covers/${safeBase}-${hash}.${extFor(contentType)}`;

  const bucket = process.env.GCS_BUCKET_IMAGES ?? process.env.GCS_BUCKET_DOCUMENTS;
  if (bucket) {
    try {
      return await uploadToGcs(bucket, key, bytes, contentType);
    } catch {
      // fall through to local / source
    }
  }
  try {
    return await writeLocal(key.replace(/\//g, '_'), bytes);
  } catch {
    return { url: sourceUrl, backend: 'source' };
  }
}
