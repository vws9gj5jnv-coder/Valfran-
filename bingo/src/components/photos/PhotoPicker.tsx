'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { formatBytes, PhotoError, preparePhoto } from '@/lib/images';
import { newId } from '@/lib/uuid';

export type PickedPhoto = { id: string; blob: Blob; width: number; height: number; note?: string; uploadedPath?: string };

/**
 * Ajout de photos : appareil photo ou galerie. Les images sont réduites et nettoyées
 * (orientation, métadonnées GPS) avant d'être conservées dans le brouillon.
 */
export function PhotoPicker({
  photos,
  onChange,
  max = 6,
  label,
  help,
  showCamera = true,
  cameraLabel = 'Prendre une photo',
  galleryLabel = 'Choisir dans la galerie',
}: {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  max?: number;
  label?: string;
  help?: string;
  showCamera?: boolean;
  cameraLabel?: string;
  galleryLabel?: string;
}) {
  const id = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const urls = useMemo(() => photos.map((p) => ({ id: p.id, url: URL.createObjectURL(p.blob) })), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u.url)), [urls]);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = max - photos.length;
    if (room <= 0) {
      setMessage({ tone: 'error', text: `${max} photos au maximum.` });
      return;
    }
    setBusy(true);
    setMessage(null);
    const next = [...photos];
    const notes: string[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      try {
        const p = await preparePhoto(file);
        if (p.originalBytes > 3 * 1024 * 1024) notes.push(`Photo réduite automatiquement : ${formatBytes(p.originalBytes)} → ${formatBytes(p.bytes)}.`);
        next.push({ id: newId(), blob: p.blob, width: p.width, height: p.height });
      } catch (e) {
        setMessage({ tone: 'error', text: e instanceof PhotoError ? e.message : 'Impossible d’ajouter cette photo. Essayez-en une autre.' });
      }
    }
    if (files.length > room) notes.push(`${max} photos au maximum : les suivantes n’ont pas été ajoutées.`);
    if (notes.length) setMessage((m) => m ?? { tone: 'info', text: notes.join(' ') });
    onChange(next);
    setBusy(false);
    if (cameraRef.current) cameraRef.current.value = '';
    if (galleryRef.current) galleryRef.current.value = '';
  }

  return (
    <div>
      {label ? <p className="field-label">{label}</p> : null}
      {help ? <p className="-mt-1 mb-3 text-sm text-encre-3">{help}</p> : null}
      {photos.length ? (
        <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {urls.map((u, i) => (
            <li key={u.id} className="relative aspect-square overflow-hidden rounded-md bg-creme">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u.url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                onClick={() => onChange(photos.filter((p) => p.id !== u.id))}
                className="absolute right-1 top-1 inline-flex size-9 items-center justify-center rounded-full bg-encre/80 text-papier"
                aria-label={`Retirer la photo ${i + 1}`}
              >
                <Icon name="x" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {photos.length < max ? (
        <div className="flex flex-wrap gap-2">
          {showCamera ? (
            <>
              <input ref={cameraRef} id={`${id}-camera`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => add(e.target.files)} />
              <label htmlFor={`${id}-camera`} className="btn btn-secondary btn-sm cursor-pointer" aria-disabled={busy}>
                <Icon name="camera" className="size-5" />
                {cameraLabel}
              </label>
            </>
          ) : null}
          <input ref={galleryRef} id={`${id}-galerie`} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*" multiple={max > 1} className="sr-only" onChange={(e) => add(e.target.files)} />
          <label htmlFor={`${id}-galerie`} className="btn btn-secondary btn-sm cursor-pointer" aria-disabled={busy}>
            <Icon name="image" className="size-5" />
            {galleryLabel}
          </label>
        </div>
      ) : null}
      <p className={`mt-2 min-h-5 text-sm ${message?.tone === 'error' ? 'font-medium text-brique' : 'text-encre-3'}`} role="status" aria-live="polite">
        {busy ? 'Préparation de la photo…' : message?.text}
      </p>
    </div>
  );
}
