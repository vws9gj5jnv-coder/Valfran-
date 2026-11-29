-- ════════════════════════════════════════════════════════════════════
--  Bingo — fondations : extensions, normalisation, distances, communes
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Schéma interne : fonctions et déclencheurs jamais exposés par l'API REST.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ────────────────────────────────────────────────────────────────────
--  Normalisation du texte et des références
-- ────────────────────────────────────────────────────────────────────

-- unaccent n'est pas IMMUTABLE par défaut : enveloppe nécessaire pour les colonnes générées.
create or replace function public.f_unaccent(t text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, t) $$;

-- Texte de recherche : minuscules, sans accents, ponctuation remplacée par des espaces.
create or replace function public.norm_text(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(lower(public.f_unaccent(coalesce(t, ''))), '[^a-z0-9]+', ' ', 'g'))
$$;

-- Référence normalisée : « DTW 285 », « dtw-285 » et « DTW.285 » deviennent « dtw285 ».
-- Les lettres et chiffres sont conservés tels quels : deux modèles différents restent distincts.
create or replace function public.normalize_ref(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(regexp_replace(lower(public.f_unaccent(coalesce(t, ''))), '[^a-z0-9]', '', 'g'), '')
$$;

-- Références candidates repérées dans un texte libre (« Boulonneuse Makita DTW 285 18V »).
-- On assemble jusqu'à trois mots consécutifs pour retrouver « dtw285 » même saisi avec une espace,
-- sans jamais découper un mot : « DTW2850 » ne devient pas « DTW285 ».
-- Seuls les candidats d'au moins trois caractères contenant un chiffre sont retenus.
create or replace function public.ref_candidates(t text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  with tokens as (
    select tok, ord
    from unnest(regexp_split_to_array(lower(public.f_unaccent(coalesce(t, ''))), '\s+')) with ordinality as x(raw, ord)
    cross join lateral (select regexp_replace(raw, '[^a-z0-9]', '', 'g') as tok) n
    where tok <> ''
  ),
  numbered as (
    select tok, row_number() over (order by ord) as i from tokens
  ),
  grams as (
    select a.tok as g from numbered a
    union
    select a.tok || b.tok from numbered a join numbered b on b.i = a.i + 1
    union
    select a.tok || b.tok || c.tok from numbered a join numbered b on b.i = a.i + 1 join numbered c on c.i = a.i + 2
  )
  select coalesce(array_agg(distinct g order by g), '{}')
  from grams
  where length(g) >= 3 and g ~ '[0-9]'
$$;

-- Relation entre deux références normalisées :
--   'exact'     identiques ;
--   'variant'   même base suivie d'un suffixe de 1 à 3 lettres (« dtw285 » / « dtw285z », kit sans batterie) ;
--   'different' tout le reste (« dtw285 » / « dtw2850 » / « dtw300 »).
create or replace function public.ref_relation(a text, b text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when a is null or b is null then null
    when a = b then 'exact'
    when length(a) >= 4 and length(b) > length(a) and left(b, length(a)) = a
         and right(a, 1) ~ '[0-9]' and substr(b, length(a) + 1) ~ '^[a-z]{1,3}$' then 'variant'
    when length(b) >= 4 and length(a) > length(b) and left(a, length(b)) = b
         and right(b, 1) ~ '[0-9]' and substr(a, length(b) + 1) ~ '^[a-z]{1,3}$' then 'variant'
    else 'different'
  end
$$;

-- Mots significatifs d'un titre (sans mots vides, pluriels simples ramenés au singulier).
create or replace function public.title_tokens(t text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct w), '{}')
  from (
    select case when length(tok) > 4 and tok ~ '[sx]$' then left(tok, length(tok) - 1) else tok end as w
    from unnest(regexp_split_to_array(public.norm_text(t), ' ')) as tok
    where length(tok) >= 3
      and tok !~ '^[0-9]+$'
      and tok not in ('les', 'des', 'une', 'pour', 'avec', 'sans', 'dans', 'sur', 'par', 'aux', 'est',
                      'cherche', 'recherche', 'recherchee', 'achete', 'tres', 'bon', 'etat', 'type',
                      'modele', 'neuf', 'occasion', 'qui', 'que', 'mon', 'mes', 'son', 'ses', 'the', 'and')
  ) s
$$;

-- Distance orthodromique en kilomètres.
create or replace function public.distance_km(lat1 double precision, lon1 double precision,
                                              lat2 double precision, lon2 double precision)
returns double precision
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select 2 * 6371 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)
  )))
$$;

-- ────────────────────────────────────────────────────────────────────
--  Communes (données de référence publiques)
-- ────────────────────────────────────────────────────────────────────

create table public.communes (
  insee text primary key,
  name text not null,
  name_search text generated always as (public.norm_text(name)) stored,
  postal_codes text[] not null default '{}',
  department text not null,
  lat double precision not null,
  lon double precision not null,
  population integer not null default 0
);

comment on table public.communes is 'Communes françaises : nom, codes postaux et centre approximatif. Données ouvertes Etalab / IGN.';

create index communes_name_trgm on public.communes using gin (name_search extensions.gin_trgm_ops);
create index communes_name_prefix on public.communes (name_search text_pattern_ops);
create index communes_postal on public.communes using gin (postal_codes);
create index communes_lat_lon on public.communes (lat, lon);

alter table public.communes enable row level security;
create policy "Les communes sont publiques" on public.communes for select using (true);
revoke insert, update, delete, truncate on public.communes from anon, authenticated;

-- Recherche d'une commune par nom (tolérante aux fautes) ou par code postal.
create or replace function public.search_communes(q text, lim integer default 8)
returns table (insee text, name text, postal_code text, department text, lat double precision, lon double precision)
language plpgsql
stable
set search_path = ''
as $$
declare
  needle text := public.norm_text(q);
begin
  needle := regexp_replace(needle, '(^| )st( |$)', '\1saint\2', 'g');
  needle := regexp_replace(needle, '(^| )ste( |$)', '\1sainte\2', 'g');
  if needle = '' then
    return;
  end if;
  lim := least(greatest(coalesce(lim, 8), 1), 20);

  if needle ~ '^[0-9]{2,5}$' then
    return query
      select c.insee, c.name,
             coalesce((select p from unnest(c.postal_codes) p where p like needle || '%' order by p limit 1), c.postal_codes[1]),
             c.department, c.lat, c.lon
      from public.communes c
      where exists (select 1 from unnest(c.postal_codes) p where p like needle || '%')
      order by c.population desc
      limit lim;
    return;
  end if;

  return query
    with prefix as (
      select c.*, 0 as rank_group, c.population::double precision as rank_value
      from public.communes c
      where c.name_search like needle || '%'
      order by c.population desc
      limit lim
    ),
    fuzzy as (
      select c.*, 1 as rank_group, extensions.similarity(c.name_search, needle) as rank_value
      from public.communes c
      where c.name_search operator(extensions.%) needle
        and not exists (select 1 from prefix p where p.insee = c.insee)
      order by extensions.similarity(c.name_search, needle) desc, c.population desc
      limit lim
    )
    select u.insee, u.name, u.postal_codes[1], u.department, u.lat, u.lon
    from (select * from prefix union all select * from fuzzy) u
    order by u.rank_group, u.rank_value desc
    limit lim;
end;
$$;

-- Commune la plus proche d'un point (bouton « Autour de moi »).
create or replace function public.nearest_commune(p_lat double precision, p_lon double precision)
returns table (insee text, name text, postal_code text, department text, lat double precision, lon double precision, distance_km double precision)
language sql
stable
set search_path = ''
as $$
  select c.insee, c.name, c.postal_codes[1], c.department, c.lat, c.lon,
         public.distance_km(p_lat, p_lon, c.lat, c.lon)
  from public.communes c
  where c.lat between p_lat - 0.35 and p_lat + 0.35
    and c.lon between p_lon - 0.5 and p_lon + 0.5
  order by public.distance_km(p_lat, p_lon, c.lat, c.lon)
  limit 1
$$;

grant execute on function public.search_communes(text, integer) to anon, authenticated;
grant execute on function public.nearest_commune(double precision, double precision) to anon, authenticated;
