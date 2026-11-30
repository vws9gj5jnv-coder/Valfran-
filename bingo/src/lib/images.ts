'use client';

import { newId } from '@/lib/uuid';

/**
 * Préparation des photos dans le navigateur : orientation corrigée, redimensionnement
 * (1 800 px maximum), compression JPEG et suppression des métadonnées (dont la position GPS).
 */

export class PhotoError extends Error {
  constructor(public kind: 'format' | 'size' | 'read', message: string) {
    super(message);
  }
}

export type PreparedPhoto = {
  blob: Blob;
  width: number;
  height: number;
  originalBytes: number;
  bytes: number;
};

const MAX_INPUT_BYTES = 40 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 6 * 1024 * 1024;

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Repli sur l'élément <img> (anciens Safari).
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new PhotoError('format', 'Ce format de photo n’est pas pris en charge. Essayez une image JPEG ou PNG.'));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoError('read', 'Impossible de préparer la photo.'))), 'image/jpeg', quality),
  );
}

export async function preparePhoto(file: File, maxDim = 1800): Promise<PreparedPhoto> {
  if (file.size > MAX_INPUT_BYTES) {
    throw new PhotoError('size', `Cette photo est trop lourde (${Math.round(file.size / 1048576)} Mo). Choisissez une image de moins de 40 Mo.`);
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new PhotoError('format', 'Ce fichier n’est pas une image.');
  }
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError('format', 'Ce format de photo n’est pas pris en charge. Essayez une image JPEG ou PNG.');
  }
  const w0 = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const h0 = 'naturalHeight' in source ? source.naturalHeight : source.height;
  if (!w0 || !h0) throw new PhotoError('format', 'Cette image semble vide ou endommagée.');
  const ratio = Math.min(1, maxDim / Math.max(w0, h0));
  const width = Math.max(1, Math.round(w0 * ratio));
  const height = Math.max(1, Math.round(h0 * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('read', 'Impossible de préparer la photo sur cet appareil.');
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source && typeof source.close === 'function') source.close();
  let quality = 0.84;
  let blob = await toBlob(canvas, quality);
  while (blob.size > MAX_OUTPUT_BYTES && quality > 0.5) {
    quality -= 0.12;
    blob = await toBlob(canvas, quality);
  }
  if (blob.size > MAX_OUTPUT_BYTES) {
    throw new PhotoError('size', 'Cette photo reste trop lourde après réduction. Choisissez une autre image.');
  }
  return { blob, width, height, originalBytes: file.size, bytes: blob.size };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / 1048576).toFixed(1).replace('.', ',')} Mo`;
}

/** Nom de fichier aléatoire rangé dans le dossier du propriétaire : « <uuid>/<uuid>.jpg ». */
export function photoPath(userId: string): string {
  return `${userId}/${newId()}.jpg`;
}
