import { put, del } from '@vercel/blob';
import { env } from '../config/env.js';

export interface StoredFileResult {
  url: string;
  data: Buffer | null;
}

/**
 * Stores a binary file in Vercel Blob when BLOB_READ_WRITE_TOKEN is configured,
 * otherwise returns the Buffer so the caller can persist it in PostgreSQL bytea.
 */
export async function storeFile(
  pathname: string,
  buffer: Buffer,
  contentType: string
): Promise<StoredFileResult> {
  if (env.BLOB_READ_WRITE_TOKEN) {
    try {
      const blob = await put(pathname, buffer, {
        access: 'public',
        contentType,
        token: env.BLOB_READ_WRITE_TOKEN,
      });
      return { url: blob.url, data: null };
    } catch (err) {
      console.warn('Vercel Blob upload failed, falling back to PostgreSQL bytea:', err);
    }
  }
  return { url: '', data: buffer };
}

export async function deleteStoredFile(url: string): Promise<void> {
  if (url && env.BLOB_READ_WRITE_TOKEN && url.includes('vercel-storage.com')) {
    try {
      await del(url, { token: env.BLOB_READ_WRITE_TOKEN });
    } catch (err) {
      console.warn('Vercel Blob delete failed:', err);
    }
  }
}

export async function fetchStoredFileBuffer(url: string, dbBuffer: Buffer | Uint8Array | null): Promise<Buffer | null> {
  if (dbBuffer && dbBuffer.length > 0) {
    return Buffer.from(dbBuffer);
  }
  if (url) {
    const res = await fetch(url);
    if (res.ok) {
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    }
  }
  return null;
}
