import path from 'path';
import fs from 'fs/promises';

/**
 * Image storage. Uses Supabase Storage (public bucket) when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are set; otherwise falls back to the local
 * `server/uploads` folder (local dev only — Render's disk is wiped on deploy).
 *
 * Talks to the Storage REST API with fetch so we don't need @supabase/supabase-js.
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'uploads';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const LOCAL_UPLOADS_DIR = path.join(__dirname, '../../uploads');

export function isCloudStorageEnabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function authHeaders(): Record<string, string> {
  // New-style keys (sb_secret_...) are not JWTs: send them only as `apikey` and the
  // Supabase gateway mints a service_role token. Legacy service_role keys are JWTs
  // and also go in Authorization.
  const headers: Record<string, string> = { apikey: SUPABASE_KEY };
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  return headers;
}

async function storageError(res: Response, what: string): Promise<Error> {
  const body = await res.text().catch(() => '');
  return new Error(`Supabase Storage ${what} failed (${res.status}): ${body.slice(0, 300)}`);
}

let bucketReady: Promise<void> | null = null;

/** Creates the public bucket once per process if it doesn't exist yet. */
function ensureBucket(): Promise<void> {
  if (!bucketReady) {
    bucketReady = (async () => {
      const existing = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${encodeURIComponent(BUCKET)}`, {
        headers: authHeaders(),
      });
      if (existing.ok) return;

      const created = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: BUCKET,
          name: BUCKET,
          public: true,
          file_size_limit: MAX_FILE_BYTES,
          allowed_mime_types: ALLOWED_MIME_TYPES,
        }),
      });
      if (created.ok) {
        console.log(`[storage] Created public bucket "${BUCKET}"`);
        return;
      }
      const text = await created.text().catch(() => '');
      // Another instance may have created it between our GET and POST.
      if (/already exists|duplicate/i.test(text)) return;
      throw new Error(`Supabase Storage create bucket failed (${created.status}): ${text.slice(0, 300)}`);
    })().catch((err) => {
      bucketReady = null; // retry on the next upload
      throw err;
    });
  }
  return bucketReady;
}

export interface StoredFile {
  /** Public URL the app can load directly. */
  url: string;
  /** Object key inside the bucket (or file name in the local folder). */
  key: string;
}

/**
 * Stores one image and returns its public URL.
 * `localBaseUrl` is only used by the disk fallback (e.g. "http://localhost:4000").
 */
export async function storeImage(
  buffer: Buffer,
  key: string,
  contentType: string,
  localBaseUrl: string
): Promise<StoredFile> {
  if (!isCloudStorageEnabled()) {
    await fs.mkdir(LOCAL_UPLOADS_DIR, { recursive: true });
    await fs.writeFile(path.join(LOCAL_UPLOADS_DIR, key), buffer);
    return { url: `${localBaseUrl}/uploads/${key}`, key };
  }

  await ensureBucket();
  const objectPath = `${encodeURIComponent(BUCKET)}/${encodeURIComponent(key)}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${objectPath}`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': contentType,
      'cache-control': 'max-age=31536000',
      'x-upsert': 'false',
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) throw await storageError(res, 'upload');

  return { url: `${SUPABASE_URL}/storage/v1/object/public/${objectPath}`, key };
}

/** Best-effort delete, used to clean up a half-finished batch upload. Never throws. */
export async function deleteImages(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    if (!isCloudStorageEnabled()) {
      await Promise.all(keys.map((k) => fs.unlink(path.join(LOCAL_UPLOADS_DIR, k)).catch(() => undefined)));
      return;
    }
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}`, {
      method: 'DELETE',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: keys }),
    });
    if (!res.ok) console.error(String(await storageError(res, 'delete')));
  } catch (err) {
    console.error('[storage] cleanup failed:', err);
  }
}
