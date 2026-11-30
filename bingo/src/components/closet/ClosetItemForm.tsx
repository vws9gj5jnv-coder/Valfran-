'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { CommuneInput } from '@/components/location/CommuneInput';
import { PhotoPicker, type PickedPhoto } from '@/components/photos/PhotoPicker';
import { CATEGORIES, CONDITIONS, CRITERIA, detectCategory, type CategoryId } from '@/lib/categories';
import { clearDraft, loadDraft, saveDraft } from '@/lib/drafts';
import { frenchError, isNetworkError, OFFLINE_MESSAGE } from '@/lib/errors';
import { centsToInput, parseEurosToCents } from '@/lib/format';
import type { Place } from '@/lib/location';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { newId } from '@/lib/uuid';

export type ClosetItemInitial = {
  id: string;
  title: string;
  brand: string | null;
  reference: string | null;
  category: CategoryId | null;
  attributes: Record<string, unknown>;
  condition: string | null;
  description: string | null;
  min_price_cents: number | null;
  alerts_enabled: boolean;
  photos: { path: string; url: string }[];
};

type Draft = {
  id: string;
  title: string;
  brand: string;
  reference: string;
  category: CategoryId | null;
  attributes: Record<string, string>;
  condition: string;
  description: string;
  minPrice: string;
  alerts: boolean;
  photos: PickedPhoto[];
  keptPaths: string[];
  place: Place | null;
};

export function ClosetItemForm({ viewerId, defaultPlace, initial }: { viewerId: string; defaultPlace: Place | null; initial?: ClosetItemInitial }) {
  const router = useRouter();
  const key = initial ? `placard:${initial.id}` : 'placard:nouveau';
  const [d, setD] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadDraft<Draft>(key).then((saved) => {
      if (!alive) return;
      if (saved?.id && !initial) return setD(saved);
      setD({
        id: initial?.id ?? newId(),
        title: initial?.title ?? '',
        brand: initial?.brand ?? '',
        reference: initial?.reference ?? '',
        category: initial?.category ?? null,
        attributes: Object.fromEntries(Object.entries(initial?.attributes ?? {}).map(([k, v]) => [k, String(v)])),
        condition: initial?.condition ?? '',
        description: initial?.description ?? '',
        minPrice: centsToInput(initial?.min_price_cents),
        alerts: initial?.alerts_enabled ?? true,
        photos: [],
        keptPaths: initial?.photos.map((p) => p.path) ?? [],
        place: defaultPlace,
      });
    });
    return () => {
      alive = false;
    };
  }, [key, initial, defaultPlace]);

  useEffect(() => {
    if (!d || initial) return;
    const t = setTimeout(() => saveDraft(key, d), 300);
    return () => clearTimeout(t);
  }, [d, key, initial]);

  if (!d) return <p className="py-6 text-encre-3">Chargement…</p>;
  const update = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));
  const criteria = d.category ? CRITERIA[d.category] : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!d) return;
    if (d.title.trim().length < 2) return setError('Indiquez le nom de l’objet.');
    const minCents = d.minPrice.trim() ? parseEurosToCents(d.minPrice) : null;
    if (d.minPrice.trim() && minCents == null) return setError('Indiquez le prix minimum en euros, par exemple 60.');
    setBusy(true);
    setError(null);
    const supabase = getBrowserSupabase();
    try {
      const paths = [...d.keptPaths];
      for (const p of d.photos) {
        const path = p.uploadedPath ?? `${viewerId}/${d.id}-${p.id.slice(0, 8)}.jpg`;
        if (!p.uploadedPath) {
          const { error: upErr } = await supabase.storage.from('item-photos').upload(path, p.blob, { contentType: 'image/jpeg' });
          if (upErr && !/exist|duplicate/i.test(upErr.message)) throw upErr;
        }
        paths.push(path);
      }
      const attributes: Record<string, unknown> = {};
      for (const def of criteria) {
        const v = d.attributes[def.key];
        if (!v) continue;
        attributes[def.key] = def.kind === 'number' ? Number(v.replace(',', '.')) : def.kind === 'boolean' ? v === 'true' : v;
      }
      const row = {
        title: d.title.trim(),
        brand: d.brand.trim() || null,
        reference: d.reference.trim() || null,
        category: d.category,
        attributes,
        condition: d.condition || null,
        description: d.description.trim() || null,
        min_price_cents: minCents,
        alerts_enabled: d.alerts,
        photo_paths: paths.slice(0, 8),
        commune_insee: d.place?.insee ?? null,
        in_closet: true,
      };
      if (initial) {
        const removed = initial.photos.map((p) => p.path).filter((p) => !d.keptPaths.includes(p));
        const { error: upd } = await supabase.from('items').update(row).eq('id', d.id);
        if (upd) throw upd;
        if (removed.length) await supabase.storage.from('item-photos').remove(removed);
      } else {
        const { error: ins } = await supabase.from('items').insert({ ...row, id: d.id, owner_id: viewerId });
        if (ins && ins.code !== '23505') throw ins;
        await clearDraft(key);
      }
      router.push(`/espace/placard/${d.id}${initial ? '?modifie=1' : '?ajoute=1'}`);
      router.refresh();
    } catch (err) {
      setError(isNetworkError(err) ? OFFLINE_MESSAGE : frenchError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-2xl space-y-7" noValidate>
      <PhotoPicker
        label="Photos (privées)"
        help="Elles restent visibles par vous seul. Vous choisirez lesquelles joindre à une offre."
        photos={d.photos}
        onChange={(photos) => update({ photos })}
        max={Math.max(0, 8 - d.keptPaths.length)}
      />
      {initial?.photos.length ? (
        <ul className="grid grid-cols-4 gap-2">
          {initial.photos.map((p) => {
            const kept = d.keptPaths.includes(p.path);
            return (
              <li key={p.path} className={`relative aspect-square overflow-hidden rounded-md ${kept ? '' : 'opacity-40'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="Photo du placard" className="size-full object-cover" />
                <button
                  type="button"
                  className="absolute right-1 top-1 inline-flex size-9 items-center justify-center rounded-full bg-encre/80 text-papier"
                  onClick={() => update({ keptPaths: kept ? d.keptPaths.filter((x) => x !== p.path) : [...d.keptPaths, p.path] })}
                  aria-label={kept ? 'Retirer cette photo' : 'Garder cette photo'}
                >
                  <Icon name={kept ? 'x' : 'plus'} className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="c-titre" className="field-label">
            Nom de l’objet
          </label>
          <input
            id="c-titre"
            className="input"
            value={d.title}
            maxLength={90}
            placeholder="Ex. Perceuse-visseuse Makita"
            onChange={(e) => update({ title: e.target.value, ...(d.category ? {} : { category: detectCategory(e.target.value) }) })}
          />
        </div>
        <div>
          <label htmlFor="c-marque" className="field-label">
            Marque
          </label>
          <input id="c-marque" className="input" value={d.brand} maxLength={60} onChange={(e) => update({ brand: e.target.value })} />
        </div>
        <div>
          <label htmlFor="c-ref" className="field-label">
            Référence
          </label>
          <input id="c-ref" className="input" value={d.reference} maxLength={60} placeholder="Sur l’étiquette" onChange={(e) => update({ reference: e.target.value })} />
        </div>
      </div>

      <fieldset>
        <legend className="field-label">Catégorie</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="choice">
              <input type="radio" name="c-cat" checked={d.category === c.id} onChange={() => update({ category: c.id })} />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      {criteria.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {criteria.map((def) => (
            <div key={def.key}>
              <label htmlFor={`c-${def.key}`} className="field-label">
                {def.label}
                {def.unit ? <span className="font-normal text-encre-3"> ({def.unit})</span> : null}
              </label>
              {def.kind === 'tri' || def.kind === 'boolean' || def.kind === 'select' ? (
                <select id={`c-${def.key}`} className="input" value={d.attributes[def.key] ?? ''} onChange={(e) => update({ attributes: { ...d.attributes, [def.key]: e.target.value } })}>
                  <option value="">Non précisé</option>
                  {def.kind === 'tri' ? (
                    <>
                      <option value="avec">Avec {def.label.toLowerCase()}</option>
                      <option value="sans">Sans {def.label.toLowerCase()}</option>
                    </>
                  ) : def.kind === 'boolean' ? (
                    <>
                      <option value="true">Oui</option>
                      <option value="false">Non</option>
                    </>
                  ) : (
                    def.options!.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <input
                  id={`c-${def.key}`}
                  className="input"
                  inputMode={def.kind === 'number' ? 'decimal' : undefined}
                  placeholder={def.placeholder}
                  value={d.attributes[def.key] ?? ''}
                  onChange={(e) => update({ attributes: { ...d.attributes, [def.key]: e.target.value } })}
                />
              )}
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="c-etat" className="field-label">
            État
          </label>
          <select id="c-etat" className="input" value={d.condition} onChange={(e) => update({ condition: e.target.value })}>
            <option value="">À préciser plus tard</option>
            {CONDITIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="c-min" className="field-label">
            Prix minimum <span className="font-normal text-encre-3">(confidentiel)</span>
          </label>
          <div className="relative">
            <input id="c-min" className="input pr-10 tabular" inputMode="decimal" placeholder="Ex. 60" value={d.minPrice} onChange={(e) => update({ minPrice: e.target.value.replace(/[^\d,.\s]/g, '') })} />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-encre-3">€</span>
          </div>
          <p className="field-help flex items-start gap-1.5">
            <Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />
            Visible par vous seul. Les demandes sous ce montant ne vous alertent pas.
          </p>
        </div>
      </div>

      <CommuneInput value={d.place} onChange={(p) => update({ place: p })} label="Où se trouve l’objet ?" />

      <div>
        <label htmlFor="c-desc" className="field-label">
          Notes <span className="font-normal text-encre-3">(privées)</span>
        </label>
        <textarea id="c-desc" className="input" maxLength={1200} value={d.description} onChange={(e) => update({ description: e.target.value })} />
      </div>

      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-0.5 size-5 accent-[var(--color-sapin)]" checked={d.alerts} onChange={(e) => update({ alerts: e.target.checked })} />
        <span>
          <span className="block font-medium">Me prévenir quand une demande correspond</span>
          <span className="block text-sm text-encre-3">Vous déciderez alors de répondre ou non.</span>
        </span>
      </label>

      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Enregistrement…' : initial ? 'Enregistrer' : 'Ranger dans mon placard'}
      </button>
    </form>
  );
}
