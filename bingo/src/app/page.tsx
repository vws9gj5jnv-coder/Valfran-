import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { LocationControl } from '@/components/location/LocationControl';
import { HeroAnnonce } from '@/components/requests/HeroAnnonce';
import { RequestEntry } from '@/components/requests/RequestEntry';
import { CATEGORIES } from '@/lib/categories';
import { getVisitorPlace, searchRequests, type RequestSummary } from '@/lib/data/requests';
import { PHOTOS, credit, hasSpecificPhoto, photoFor } from '@/lib/photos';

const NEARBY_RADIUS = 50;

function pickFeatured(items: RequestSummary[]): RequestSummary | null {
  return items.find((r) => hasSpecificPhoto(r.title)) ?? items[0] ?? null;
}

export default async function HomePage() {
  const place = await getVisitorPlace();
  const nearby = await searchRequests({ place, radiusKm: place ? NEARBY_RADIUS : null, sort: 'recent', limit: 9 });
  const fallback = place && nearby.items.length === 0 ? await searchRequests({ sort: 'recent', limit: 6 }) : null;

  const featured = pickFeatured(nearby.items) ?? pickFeatured(fallback?.items ?? []);
  const photo = featured ? photoFor(featured.title, featured.category) : PHOTOS.boulonneuse;
  const list = nearby.items.length ? nearby.items : (fallback?.items ?? []);
  const exploreHref = place ? `/explorer?ou=${place.insee}&rayon=${NEARBY_RADIUS}` : '/explorer';

  return (
    <>
      {/* ── Première section : asymétrique, deux actions, une petite annonce dans la photo ── */}
      <section className="container-page grid gap-8 pt-8 md:pt-12 lg:grid-cols-12 lg:gap-12 lg:pt-16">
        <div className="flex flex-col justify-center lg:col-span-5 lg:pb-10">
          <h1 className="font-display text-[clamp(2.6rem,9.5vw,5.75rem)] font-extrabold leading-[0.94] tracking-[-0.04em]">
            Qui cherche ce que vous avez&nbsp;?
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-encre-2 md:mt-7 md:text-xl">
            Découvrez les objets recherchés près de chez vous et proposez le vôtre.
          </p>
          <div className="mt-7 grid grid-cols-1 gap-3 xs:grid-cols-2 sm:flex sm:flex-wrap md:mt-9">
            <Link href="/proposer" className="btn btn-primary px-6 text-[1.0625rem]">
              <Icon name="camera" className="size-5" />
              J’ai un objet
            </Link>
            <Link href="/chercher" className="btn btn-secondary px-6 text-[1.0625rem]">
              Je cherche un objet
            </Link>
          </div>
        </div>

        <div className="relative lg:col-span-7">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[2px] bg-creme sm:aspect-[3/2] lg:aspect-[5/4]">
            <Image
              src={photo.src}
              alt={photo.alt}
              fill
              priority
              quality={80}
              sizes="(min-width: 1024px) 58vw, 100vw"
              className="object-cover"
              style={{ objectPosition: photo.position ?? '50% 50%' }}
            />
            <p className="absolute right-2 top-2 rounded-[2px] bg-encre/70 px-1.5 py-0.5 text-[0.6875rem] text-papier">{credit(photo)}</p>
          </div>
          <HeroAnnonce
            r={featured}
            className="relative z-10 mx-3 -mt-14 sm:absolute sm:bottom-6 sm:left-6 sm:mx-0 sm:mt-0 sm:w-[21rem] lg:-left-14 lg:bottom-8 lg:-rotate-[1.2deg]"
          />
        </div>
      </section>

      {/* ── Recherchés autour de vous ── */}
      <section className="container-page mt-14 md:mt-20" aria-labelledby="autour">
        <div className="flex flex-col gap-4 border-b-[1.5px] border-encre pb-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="autour" className="font-display text-[2rem] font-bold leading-tight md:text-[2.5rem]">
              Recherchés autour de vous
            </h2>
            <p className="mt-1 text-encre-2">Des personnes cherchent ces objets. Le prix indiqué est leur budget.</p>
          </div>
          <LocationControl place={place} />
        </div>

        {place && nearby.items.length === 0 ? (
          <div className="notice mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <strong>Aucune demande à moins de {NEARBY_RADIUS} km</strong> de {place.name} pour l’instant.
              {list.length ? ' Voici les plus récentes en France.' : ''}
            </p>
            <Link href={`/explorer?ou=${place.insee}&rayon=100`} className="btn btn-secondary btn-sm">
              Élargir à 100 km
            </Link>
          </div>
        ) : null}

        {list.length ? (
          <div className="mt-6 columns-1 gap-10 md:columns-2 lg:columns-3 [column-rule:1px_solid_var(--color-trait)]">
            {list.map((r) => (
              <RequestEntry key={r.id} r={r} />
            ))}
          </div>
        ) : !place ? (
          <p className="mt-6 text-encre-2">Aucune demande publiée pour l’instant. Soyez la première personne à dire ce que vous cherchez.</p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href={exploreHref} className="btn btn-secondary">
            Voir toutes les demandes
            <Icon name="arrowRight" className="size-4" />
          </Link>
          <Link href="/chercher" className="btn-quiet">
            Publier ce que je cherche
          </Link>
        </div>
      </section>

      {/* ── Le moment Bingo ── */}
      <section className="container-page mt-20 grid gap-10 md:mt-28 lg:grid-cols-12" aria-labelledby="moment">
        <div className="relative order-2 aspect-[4/3] overflow-hidden rounded-[2px] bg-creme lg:order-1 lg:col-span-6">
          <Image src={PHOTOS.visseuse.src} alt={PHOTOS.visseuse.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" style={{ objectPosition: PHOTOS.visseuse.position }} />
          <p className="absolute right-2 top-2 rounded-[2px] bg-encre/70 px-1.5 py-0.5 text-[0.6875rem] text-papier">{credit(PHOTOS.visseuse)}</p>
        </div>
        <div className="order-1 flex flex-col justify-center lg:order-2 lg:col-span-6 lg:pl-6">
          <p className="kicker text-encre-3">Dans votre garage, en moins d’une minute</p>
          <h2 id="moment" className="mt-3 font-display text-[2.25rem] font-bold leading-[1.02] md:text-[3rem]">
            Photographiez la référence. Voyez qui la cherche.
          </h2>
          <ol className="mt-8 space-y-6">
            {[
              ['Photographiez ou saisissez', 'La référence figure souvent sur l’étiquette, sous l’appareil. Une photo suffit, un nom aussi.'],
              ['Voyez les demandes compatibles', 'Bingo explique chaque résultat : « Référence exacte · À 18 km · Batterie facultative ».'],
              ['Proposez le vôtre', 'Votre état réel, votre prix, un créneau de retrait. Le règlement se fait lors de la remise en main propre.'],
            ].map(([title, text], i) => (
              <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-x-3">
                <span className="font-display text-3xl font-extrabold leading-none text-sapin tabular">{i + 1}</span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="mt-1 text-encre-2">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-8">
            <Link href="/proposer" className="btn btn-primary">
              <Icon name="camera" className="size-5" />
              J’ai un objet
            </Link>
          </div>
        </div>
      </section>

      {/* ── Placard privé ── */}
      <section className="container-page mt-20 md:mt-28" aria-labelledby="placard">
        <div className="grid gap-8 border-y-[1.5px] border-encre py-10 md:grid-cols-12 md:py-14">
          <div className="md:col-span-5">
            <p className="kicker text-encre-3">Mon placard privé</p>
            <h2 id="placard" className="mt-3 font-display text-[2rem] font-bold leading-[1.05] md:text-[2.5rem]">
              Pas pressé de vendre&nbsp;? Rangez-le dans votre placard.
            </h2>
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <p className="text-lg leading-relaxed text-encre-2">
              Enregistrez un objet que vous seriez prêt à céder un jour, avec un prix minimum que vous seul connaissez. Quand une
              demande correspond, Bingo vous prévient. Vous décidez alors de répondre, ou pas.
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm text-encre-3">
              <Icon name="lock" className="size-4" />
              Personne d’autre ne voit votre placard, vos photos ni votre prix minimum.
            </p>
            <Link href="/espace/placard/nouveau" className="btn btn-secondary mt-6">
              Ranger un objet
            </Link>
          </div>
        </div>
      </section>

      {/* ── Catégories ── */}
      <section className="container-page mt-16 md:mt-20" aria-labelledby="categories">
        <h2 id="categories" className="kicker text-encre-3">
          L’outillage d’abord, et bien plus
        </h2>
        <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
          {CATEGORIES.filter((c) => c.id !== 'autre').map((c) => (
            <li key={c.id}>
              <Link href={`/explorer?cat=${c.id}`} className="font-display text-[1.75rem] font-semibold leading-tight tracking-tight hover:text-sapin md:text-[2.25rem]">
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
