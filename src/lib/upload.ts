/**
 * Direct-to-storage uploads (API-M0.md, POST /v1/uploads):
 * ask the API for a presigned URL, PUT the bytes there, return the public URL.
 */
import { api } from './api';
import type { UploadContentType, UploadPurpose, UploadResponse } from './types';

const ALLOWED: UploadContentType[] = ['image/jpeg', 'image/png', 'image/webp'];

export function toUploadContentType(mimeType?: string | null): UploadContentType {
  return ALLOWED.find((type) => type === mimeType) ?? 'image/jpeg';
}

export async function uploadImage(
  uri: string,
  purpose: UploadPurpose,
  mimeType?: string | null
): Promise<string> {
  const contentType = toUploadContentType(mimeType);
  const target = await api.post<UploadResponse>('/v1/uploads', {
    purpose,
    content_type: contentType,
  });

  const file = await fetch(uri);
  const body = await file.blob();
  const put = await fetch(target.upload_url, {
    method: target.method,
    headers: target.headers,
    body,
  });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  return target.public_url;
}
