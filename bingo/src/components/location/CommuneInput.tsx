'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { Place } from '@/lib/location';
import { getBrowserSupabase } from '@/lib/supabase/client';

type Suggestion = { insee: string; name: string; postal_code: string | null; department: string; lat: number; lon: number };

/**
 * Saisie d'une commune avec suggestions (nom ou code postal), utilisable au clavier
 * (motif ARIA « combobox »). Aucune géolocalisation ici : voir LocateButton.
 */
export function CommuneInput({
  value,
  onChange,
  label = 'Commune',
  hideLabel = false,
  placeholder = 'Nom ou code postal',
  autoFocus = false,
  error,
  id: idProp,
  required = false,
  inputRef,
}: {
  value: Place | null;
  onChange: (place: Place | null) => void;
  label?: string;
  hideLabel?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  error?: string | null;
  id?: string;
  required?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const autoId = useId();
  const id = idProp ?? `commune-${autoId}`;
  const listId = `${id}-liste`;
  const [text, setText] = useState(value ? value.name : '');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const reqId = useRef(0);
  const lastValue = useRef<Place | null>(value);

  useEffect(() => {
    if (value?.insee !== lastValue.current?.insee) {
      lastValue.current = value;
      setText(value ? value.name : '');
    }
  }, [value]);

  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 2 || (value && q === value.name)) {
      setItems([]);
      return;
    }
    const current = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const { data, error: e } = await getBrowserSupabase().rpc('search_communes', { q, lim: 7 });
        if (current !== reqId.current) return;
        if (e) throw e;
        setFailed(false);
        setItems((data ?? []) as Suggestion[]);
        setActive((data ?? []).length ? 0 : -1);
      } catch {
        if (current === reqId.current) {
          setFailed(true);
          setItems([]);
        }
      } finally {
        if (current === reqId.current) setLoading(false);
      }
    }, 160);
    return () => clearTimeout(t);
  }, [text, open, value]);

  function pick(s: Suggestion) {
    const place: Place = { insee: s.insee, name: s.name, department: s.department, lat: s.lat, lon: s.lon, postalCode: s.postal_code };
    lastValue.current = place;
    setText(s.name);
    setOpen(false);
    setItems([]);
    onChange(place);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      if (open && items[active]) {
        e.preventDefault();
        pick(items[active]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const showList = open && (items.length > 0 || (text.trim().length >= 2 && !loading && !(value && text === value.name)));
  const describedBy = [error ? `${id}-erreur` : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="relative">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'field-label'}>
        {label}
      </label>
      <div className="relative">
        <Icon name="pin" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-encre-3" />
        <input
          ref={inputRef}
          id={id}
          className="input pl-10"
          type="text"
          inputMode="search"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          placeholder={placeholder}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (value && e.target.value !== value.name) onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
        />
      </div>
      {showList ? (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-md border border-trait-fort bg-papier py-1 shadow-[var(--shadow-papier)]">
          {items.map((s, i) => (
            <li
              key={s.insee}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2.5 ${i === active ? 'bg-creme' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="font-medium">{s.name}</span>
              <span className="text-sm text-encre-3 tabular">{s.postal_code ?? s.department}</span>
            </li>
          ))}
          {items.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-encre-3">
              {failed ? 'Recherche indisponible pour le moment. Réessayez.' : 'Aucune commune trouvée. Vérifiez l’orthographe ou saisissez le code postal.'}
            </li>
          ) : null}
        </ul>
      ) : null}
      {error ? (
        <p id={`${id}-erreur`} className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
