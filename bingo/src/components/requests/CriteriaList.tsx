import { Icon } from '@/components/Icon';
import { conditionLabel, criterionValueLabel, DEFAULT_CONDITIONS, type RequestCriterion } from '@/lib/categories';
import type { RequestDetail } from '@/lib/data/requests';

type Line = { label: string; note?: string };

/** Sépare clairement ce que l'acheteur exige de ce qu'il préfère. */
export function splitCriteria(r: Pick<RequestDetail, 'category' | 'reference' | 'reference_strict' | 'brand' | 'brand_strict' | 'criteria' | 'accepted_conditions'>) {
  const required: Line[] = [];
  const preferred: Line[] = [];
  if (r.reference) {
    (r.reference_strict ? required : preferred).push({
      label: `Référence ${r.reference}`,
      note: r.reference_strict ? 'Ce modèle précisément' : 'Un modèle équivalent convient',
    });
  }
  if (r.brand) {
    (r.brand_strict ? required : preferred).push({ label: `Marque ${r.brand}` });
  }
  for (const c of (r.criteria ?? []) as RequestCriterion[]) {
    if (c.value === 'indifferent') continue;
    (c.required ? required : preferred).push({ label: criterionValueLabel(r.category, c) });
  }
  const accepted = r.accepted_conditions ?? [];
  const isDefault = accepted.length === DEFAULT_CONDITIONS.length && DEFAULT_CONDITIONS.every((c) => accepted.includes(c));
  if (accepted.length && !isDefault) {
    required.push({ label: `État : ${accepted.map((c) => conditionLabel(c).toLowerCase()).join(', ')}` });
  }
  const optional = (r.criteria ?? []).filter((c) => c.value === 'indifferent').map((c) => criterionValueLabel(r.category, c));
  return { required, preferred, optional };
}

export function CriteriaList({ r }: { r: RequestDetail }) {
  const { required, preferred, optional } = splitCriteria(r);
  if (!required.length && !preferred.length && !optional.length) return null;
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {required.length ? (
        <section aria-labelledby="exigences">
          <h2 id="exigences" className="kicker text-encre">
            Exigences
          </h2>
          <ul className="mt-3 space-y-2.5">
            {required.map((l) => (
              <li key={l.label} className="flex gap-2.5">
                <Icon name="check" className="mt-0.5 size-5 shrink-0 text-sapin" strokeWidth={2} />
                <span>
                  <span className="font-medium">{l.label}</span>
                  {l.note ? <span className="block text-sm text-encre-3">{l.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {preferred.length || optional.length ? (
        <section aria-labelledby="preferences">
          <h2 id="preferences" className="kicker text-encre-3">
            Préférences
          </h2>
          <ul className="mt-3 space-y-2.5">
            {preferred.map((l) => (
              <li key={l.label} className="flex gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-encre-3" aria-hidden="true" />
                <span>
                  <span>{l.label}</span>
                  {l.note ? <span className="block text-sm text-encre-3">{l.note}</span> : null}
                </span>
              </li>
            ))}
            {optional.map((label) => (
              <li key={label} className="flex gap-2.5 text-encre-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-trait-fort" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
