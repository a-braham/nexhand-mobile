/**
 * Direct-to-storage uploads (API-M0.md / API-M1.md, POST /v1/uploads):
 * read the final bytes, ask the API for a presigned URL signed for exactly that
 * size and content type, PUT those bytes there, return the public URL.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { api } from './api';
import type { UploadContentType, UploadPurpose, UploadResponse } from './types';

const ALLOWED: UploadContentType[] = ['image/jpeg', 'image/png', 'image/webp'];

/** Longest edge of item photos after compression (SPEC.md §10: compress before upload). */
export const PHOTO_MAX_EDGE = 1600;
const JPEG_QUALITY = 0.7;

export function toUploadContentType(mimeType?: string | null): UploadContentType {
  return ALLOWED.find((type) => type === mimeType) ?? 'image/jpeg';
}

export type CompressedPhoto = { uri: string; width: number; height: number };

/**
 * Resize so the longest edge is at most PHOTO_MAX_EDGE and re-encode as JPEG.
 * Works on iOS, Android and web (canvas).
 */
export async function compressPhoto(
  uri: string,
  width: number,
  height: number,
  maxEdge = PHOTO_MAX_EDGE
): Promise<CompressedPhoto> {
  if (!width || !height) {
    // Some pickers (web) may not report the size: decode once to read it.
    const probe = await ImageManipulator.manipulate(uri).renderAsync();
    width = probe.width;
    height = probe.height;
  }
  const context = ImageManipulator.manipulate(uri);
  if (width > maxEdge || height > maxEdge) {
    // Both dimensions explicitly: the web implementation doesn't derive a missing one.
    const scale = maxEdge / Math.max(width, height);
    context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  }
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return { uri: result.uri, width: result.width, height: result.height };
}

/** The exact bytes that will be uploaded (file://, blob: or data: URIs). */
async function readBlob(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  return res.blob();
}

/** PUT with upload progress (fetch has no upload progress events). */
function put(
  url: string,
  headers: Record<string, string>,
  body: Blob,
  onProgress?: (fraction: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Upload failed (network)'));
    xhr.send(body);
  });
}

export async function uploadImage(
  uri: string,
  purpose: UploadPurpose,
  mimeType?: string | null,
  onProgress?: (fraction: number) => void
): Promise<string> {
  const body = await readBlob(uri);
  const contentType = toUploadContentType(mimeType ?? body.type);
  const target = await api.post<UploadResponse>('/v1/uploads', {
    purpose,
    content_type: contentType,
    size_bytes: body.size,
  });
  // The signed Content-Type must match; the returned headers carry it.
  await put(target.upload_url, { 'Content-Type': contentType, ...target.headers }, body, onProgress);
  return target.public_url;
}

/** Compress an item photo and upload it. */
export async function uploadItemPhoto(
  source: { uri: string; width: number; height: number },
  onProgress?: (fraction: number) => void
): Promise<{ url: string; width: number; height: number }> {
  const photo = await compressPhoto(source.uri, source.width, source.height);
  const url = await uploadImage(photo.uri, 'item_photo', 'image/jpeg', onProgress);
  return { url, width: photo.width, height: photo.height };
}
