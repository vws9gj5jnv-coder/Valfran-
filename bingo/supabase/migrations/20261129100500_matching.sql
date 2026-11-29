-- ════════════════════════════════════════════════════════════════════
--  Bingo — correspondances entre objets et demandes
--  Un seul moteur, utilisé par « J'ai un objet », l'explorateur et les
--  alertes du placard privé. Les explications sont renvoyées sous forme de
--  codes (traduits en français par l'application).
-- ════════════════════════════════════════════════════════════════════

-- Marques courantes, pour reconnaître « Makita » dans « boulonneuse makita 18V ».
create or replace function public.detect_brand(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select b.name
  from (values
    ('Makita'), ('Bosch'), ('DeWalt'), ('Milwaukee'), ('Ryobi'), ('Metabo'), ('Hikoki'), ('Hitachi'), ('Festool'),
    ('Einhell'), ('Parkside'), ('Black+Decker'), ('Stanley'), ('Worx'), ('AEG'), ('Hilti'), ('Facom'), ('Fein'),
    ('Mafell'), ('Stihl'), ('Husqvarna'), ('Karcher'), ('Dremel'), ('Wolfcraft'), ('Silverline'),
    ('Canon'), ('Nikon'), ('Sony'), ('Fujifilm'), ('Olympus'), ('OM System'), ('Panasonic'), ('Lumix'), ('Pentax'),
    ('Leica'), ('Sigma'), ('Tamron'), ('Tokina'), ('Samyang'), ('Zeiss'), ('Voigtlander'), ('Ricoh'), ('Minolta'),
    ('Fender'), ('Gibson'), ('Yamaha'), ('Ibanez'), ('Epiphone'), ('Squier'), ('Roland'), ('Korg'), ('Marshall'),
    ('Boss'), ('Takamine'), ('Martin'), ('Taylor'), ('Cort'), ('Harley Benton'), ('Gretsch'), ('PRS'), ('Vox'),
    ('Levi''s'), ('Dickies'), ('Carhartt'), ('Wrangler'), ('Lee'), ('Uniqlo'), ('Decathlon'), ('Patagonia'),
    ('The North Face'), ('Lafuma'), ('Aigle'), ('Le Laboureur'), ('Armor Lux'), ('Petit Bateau'), ('Kiabi'),
    ('KitchenAid'), ('Moulinex'), ('Seb'), ('Tefal'), ('Dyson'), ('Philips'), ('Singer'), ('Brother'), ('Ikea'),
    ('DeLonghi'), ('Krups'), ('Nespresso'), ('Kenwood'), ('Thermomix'), ('Vorwerk'), ('Le Creuset'), ('Rowenta'),
    ('Miele'), ('Smeg'), ('Magimix'), ('Weber')
  ) as b(name)
  where (' ' || public.norm_text(t) || ' ') like ('% ' || public.norm_text(b.name) || ' %')
  order by length(b.name) desc
  limit 1
$$;

-- Les mentions d'unités (« 18V », « 5Ah », « 50mm ») ne sont pas des références de modèle.
create or replace function public.is_spec_token(g text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select g ~ '^[0-9]+(v|ah|mah|mm|cm|m|w|kw|kg|g|l|ml|nm|bar|bars|rpm|po|pouces|go|to|mo|hz|db|ans|an|eur|e)$'
$$;

-- Groupes de un à trois mots consécutifs d'une saisie libre, avec un indicateur « ressemble à une
-- référence » : au moins un code mêlant lettres et chiffres (« dtw285 »), ou des lettres suivies d'un
-- nombre (« DTW 285 »). Les unités (« 18V 5Ah ») et les mots seuls ne comptent pas.
create or replace function public.ref_grams(t text)
returns table (g text, reflike boolean)
language sql
immutable
parallel safe
set search_path = ''
as $$
  with tokens as (
    select tok, row_number() over (order by ord) as i,
           case
             when public.is_spec_token(tok) then 'spec'
             when tok ~ '^[0-9]+$' then 'num'
             when tok ~ '^[a-z]+$' then 'alpha'
             else 'mixed'
           end as kind
    from unnest(regexp_split_to_array(lower(public.f_unaccent(coalesce(t, ''))), '\s+')) with ordinality as x(raw, ord)
    cross join lateral (select regexp_replace(raw, '[^a-z0-9]', '', 'g') as tok) n
    where tok <> ''
  ),
  grams as (
    select a.tok as g, array[a.kind] as kinds from tokens a
    union all
    select a.tok || b.tok, array[a.kind, b.kind] from tokens a join tokens b on b.i = a.i + 1
    union all
    select a.tok || b.tok || c.tok, array[a.kind, b.kind, c.kind]
    from tokens a join tokens b on b.i = a.i + 1 join tokens c on c.i = a.i + 2
  )
  select g, bool_or('mixed' = any(kinds) or ('alpha' = any(kinds) and 'num' = any(kinds)))
  from grams
  where length(g) >= 3 and g ~ '[0-9]'
  group by g
$$;

-- Toutes les références candidates (pour une égalité stricte avec la référence demandée).
create or replace function public.model_candidates(p_title text, p_reference text, p_brand text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct x), '{}')
  from (
    select g as x from public.ref_grams(coalesce(p_title, '') || ' ' || coalesce(p_reference, '') || ' ' || coalesce(p_brand, ''))
    union
    select public.normalize_ref(p_reference)
  ) s
  where x is not null
$$;

-- Candidats qui ressemblent vraiment à une référence de modèle (pour conclure à un modèle différent).
create or replace function public.model_reflike(p_title text, p_reference text, p_brand text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct x), '{}')
  from (
    select g as x from public.ref_grams(coalesce(p_title, '') || ' ' || coalesce(p_reference, '')) where reflike and length(g) >= 4
    union
    select public.normalize_ref(p_reference) where length(public.normalize_ref(p_reference)) >= 3
  ) s
  where x is not null
$$;

-- Mots trop génériques pour rapprocher seuls deux objets (« fil » dans « sans fil », une couleur, une marque).
create or replace function public.is_weak_word(w text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select w in ('fil', 'electrique', 'outil', 'lot', 'kit', 'pro', 'professionnel', 'professionnelle', 'vintage',
               'ancien', 'ancienne', 'grand', 'grande', 'petit', 'petite', 'noir', 'noire', 'blanc', 'blanche',
               'bleu', 'bleue', 'rouge', 'vert', 'verte', 'gris', 'grise', 'marron', 'beige', 'rose', 'jaune',
               'taille', 'homme', 'femme', 'enfant', 'mixte', 'couleur', 'coffret', 'chargeur', 'batterie',
               'mini', 'maxi', 'usage', 'travail', 'serie', 'version', 'original', 'originale', 'occasion',
               'complet', 'complete', 'housse', 'etui', 'sac', 'accessoire', 'piece', 'pour', 'plus')
      or public.norm_text(public.detect_brand(w)) = w
$$;

-- Compare la valeur demandée et celle de l'objet pour un critère.
-- Résultat : 'ok', 'optional' (l'acheteur n'y tient pas), 'unknown' (à vérifier) ou 'mismatch'.
create or replace function private.compare_criterion(k text, req jsonb, item jsonb, c jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  rv text := req #>> '{}';
  iv text := item #>> '{}';
  tol numeric;
begin
  if k in ('battery', 'charger', 'case') then
    if rv is null or rv = 'indifferent' then
      return 'optional';
    end if;
    if iv is null or iv = '' then
      return 'unknown';
    end if;
    return case when iv = rv then 'ok' else 'mismatch' end;
  end if;

  if rv is null or rv = '' then
    return 'optional';
  end if;
  if iv is null or btrim(iv) = '' then
    return 'unknown';
  end if;

  if k like '%\_cm' or k in ('voltage', 'focal_mm', 'power_w') then
    if replace(rv, ',', '.') !~ '^-?[0-9]+(\.[0-9]+)?$' or replace(iv, ',', '.') !~ '^-?[0-9]+(\.[0-9]+)?$' then
      return 'unknown';
    end if;
    tol := coalesce(nullif(c ->> 'tolerance', '')::numeric, case when k like '%\_cm' then 1 else 0 end);
    return case when abs(replace(rv, ',', '.')::numeric - replace(iv, ',', '.')::numeric) <= tol then 'ok' else 'mismatch' end;
  end if;

  if jsonb_typeof(req) = 'boolean' then
    return case when lower(iv) in ('true', 'oui', '1') = (rv = 'true') then 'ok' else 'mismatch' end;
  end if;

  if public.normalize_ref(rv) = public.normalize_ref(iv) then
    return 'ok';
  end if;
  if k not in ('mount', 'size_label') and extensions.similarity(public.norm_text(rv), public.norm_text(iv)) >= 0.6 then
    return 'ok';
  end if;
  return 'mismatch';
end;
$$;

-- Évalue un objet (ou une simple saisie) face à une demande.
-- « relevant » : la demande concerne visiblement cet objet (référence ou mots du titre) ;
-- « eligible » : aucun critère exigé n'est contredit. Null si la catégorie diffère.
create or replace function private.evaluate_match(
  r public.requests,
  p_category text,
  p_title text,
  p_brand text,
  p_reference text,
  p_attributes jsonb,
  p_condition text,
  p_lat double precision,
  p_lon double precision
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  criteria jsonb := '[]'::jsonb;
  cands text[] := public.model_candidates(p_title, p_reference, p_brand);
  ref_like text[];
  item_words text[] := public.title_tokens(coalesce(p_title, '') || ' ' || coalesce(p_brand, ''));
  ref_status text;
  ref_detail text;
  relevant boolean := false;
  eligible boolean := true;
  score numeric := 50;
  overlap integer := 0;
  strong integer := 0;
  d double precision;
  c jsonb;
  k text;
  required boolean;
  st text;
  rb text;
  ib text;
  unknown_required integer := 0;
begin
  if p_category is not null and p_category <> r.category::text then
    return null;
  end if;
  p_attributes := coalesce(p_attributes, '{}'::jsonb);

  -- Référence du modèle
  if r.reference_norm is not null then
    ref_like := public.model_reflike(p_title, p_reference, p_brand);
    if r.reference_norm = any(cands) then
      ref_status := 'ok'; ref_detail := 'exact'; score := score + 40; relevant := true;
    elsif exists (select 1 from unnest(cands) x where public.ref_relation(r.reference_norm, x) = 'variant') then
      ref_status := 'unknown'; ref_detail := 'variant'; score := score + 15; relevant := true;
    elsif cardinality(ref_like) > 0 then
      ref_status := 'mismatch'; ref_detail := 'different';
      if r.reference_strict then
        eligible := false;
      else
        score := score - 15;
      end if;
    else
      ref_status := 'unknown'; ref_detail := 'missing';
      if r.reference_strict then
        unknown_required := unknown_required + 1;
      end if;
      score := score - 5;
    end if;
    criteria := criteria || jsonb_build_object('key', 'reference', 'status', ref_status, 'detail', ref_detail,
                                               'required', r.reference_strict, 'value', r.reference);
  end if;

  -- Mots du titre (au moins un mot significatif en commun pour rapprocher les deux objets)
  if cardinality(r.title_words) > 0 and cardinality(item_words) > 0 then
    select count(*), count(*) filter (where not public.is_weak_word(rw)) into overlap, strong
    from unnest(r.title_words) rw
    where exists (
      select 1 from unnest(item_words) iw
      where iw = rw
         or (length(rw) >= 5 and length(iw) >= 5 and (left(iw, length(rw)) = rw or left(rw, length(iw)) = iw))
         or (length(rw) >= 6 and length(iw) >= 6 and extensions.similarity(rw, iw) >= 0.5)
    );
  end if;
  if strong > 0 then
    relevant := true;
  end if;
  if overlap > 0 then
    score := score + least(30, 30.0 * overlap / greatest(cardinality(r.title_words), 1));
  end if;

  -- Marque
  if r.brand is not null then
    rb := public.normalize_ref(r.brand);
    ib := coalesce(public.normalize_ref(p_brand), public.normalize_ref(public.detect_brand(p_title)));
    if ib is null then
      st := case when ref_detail = 'exact' then 'ok' else 'unknown' end;
    elsif ib = rb then
      st := 'ok'; score := score + 5;
    else
      st := 'mismatch';
      if r.brand_strict then eligible := false; else score := score - 10; end if;
    end if;
    if st = 'unknown' and r.brand_strict then
      unknown_required := unknown_required + 1;
    end if;
    criteria := criteria || jsonb_build_object('key', 'brand', 'status', st, 'required', r.brand_strict, 'value', r.brand);
  end if;

  -- Distance (centre des communes)
  if p_lat is not null and p_lon is not null then
    d := public.distance_km(r.lat, r.lon, p_lat, p_lon);
    criteria := criteria || jsonb_build_object('key', 'distance',
                                               'status', case when d <= r.radius_km then 'ok' else 'unknown' end,
                                               'value', round(d::numeric, 1), 'radius', r.radius_km, 'required', false);
    score := score - least(20, d / 5);
  end if;

  -- Critères propres à la catégorie
  for c in select value from jsonb_array_elements(r.criteria) loop
    k := c ->> 'key';
    required := coalesce((c ->> 'required')::boolean, false);
    st := private.compare_criterion(k, c -> 'value', p_attributes -> k, c);
    if st = 'mismatch' then
      if required then eligible := false; else score := score - 10; end if;
    elsif st = 'unknown' then
      if required then unknown_required := unknown_required + 1; score := score - 4; end if;
    elsif st = 'ok' then
      score := score + case when required then 5 else 2 end;
    end if;
    criteria := criteria || jsonb_build_object('key', k, 'status', st, 'required', required, 'value', c -> 'value',
                                               'item_value', p_attributes -> k);
  end loop;

  -- État de l'objet
  if p_condition is not null then
    st := case when p_condition = any(r.accepted_conditions) then 'ok' else 'mismatch' end;
    if st = 'mismatch' then eligible := false; end if;
    criteria := criteria || jsonb_build_object('key', 'condition', 'status', st, 'required', true, 'value', p_condition);
  end if;

  -- Fraîcheur : une demande récente remonte légèrement.
  score := score + greatest(0, 5 - extract(epoch from (now() - r.created_at)) / 86400 / 3);

  return jsonb_build_object(
    'relevant', relevant,
    'eligible', eligible,
    'score', round(score, 1),
    'distance_km', case when d is null then null else round(d::numeric, 1) end,
    'unknown_required', unknown_required,
    'criteria', criteria
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  « J'ai un objet » : qui cherche ce que j'ai ?
--  Accessible sans compte : seules des informations publiques sont renvoyées.
-- ────────────────────────────────────────────────────────────────────

create or replace function public.match_requests(
  p_title text,
  p_reference text default null,
  p_brand text default null,
  p_category text default null,
  p_attributes jsonb default '{}'::jsonb,
  p_condition text default null,
  p_lat double precision default null,
  p_lon double precision default null,
  p_radius_km integer default 20,
  p_limit integer default 30
)
returns table (
  id uuid,
  category text,
  title text,
  brand text,
  reference text,
  budget_cents integer,
  commune_name text,
  department text,
  photo_path text,
  created_at timestamptz,
  expires_at timestamptz,
  radius_km integer,
  buyer_name text,
  distance_km real,
  score real,
  evaluation jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cands text[] := public.model_candidates(p_title, p_reference, p_brand);
  words text[] := public.title_tokens(coalesce(p_title, '') || ' ' || coalesce(p_brand, ''));
  radius integer := least(greatest(coalesce(p_radius_km, 20), 1), 1000);
  lat_d double precision := radius / 111.0;
  lon_d double precision;
begin
  if coalesce(btrim(p_title), '') = '' and coalesce(btrim(p_reference), '') = '' then
    return;
  end if;
  if p_category is not null and p_category not in ('outillage', 'musique', 'vetements', 'photo', 'maison', 'autre') then
    p_category := null;
  end if;
  if p_lat is not null then
    lon_d := radius / (111.0 * greatest(cos(radians(p_lat)), 0.2));
  end if;

  return query
  select ev.id, ev.category::text, ev.title, ev.brand, ev.reference, ev.budget_cents, ev.commune_name, ev.department,
         ev.photo_path, ev.created_at, ev.expires_at, ev.radius_km, p.display_name,
         (ev.e ->> 'distance_km')::real, (ev.e ->> 'score')::real, ev.e
  from (
    select r.id, r.category, r.title, r.brand, r.reference, r.budget_cents, r.commune_name, r.department,
           r.photo_path, r.created_at, r.expires_at, r.radius_km, r.buyer_id,
           private.evaluate_match(r, p_category, p_title, p_brand, p_reference, p_attributes, p_condition, p_lat, p_lon) as e
    from public.requests r
    where r.status = 'open'
      and r.expires_at > now()
      and (p_category is null or r.category = p_category)
      and (me is null or r.buyer_id <> me)
      and (me is null or not public.is_blocked_between(me, r.buyer_id))
      and not exists (select 1 from public.suspensions s where s.user_id = r.buyer_id)
      and (p_lat is null or (r.lat between p_lat - lat_d and p_lat + lat_d and r.lon between p_lon - lon_d and p_lon + lon_d))
      and (
        r.reference_norm = any(cands)
        or r.title_words && words
        or (r.reference_norm is not null and exists (select 1 from unnest(cands) x where public.ref_relation(r.reference_norm, x) = 'variant'))
        or exists (select 1 from unnest(words) w where length(w) >= 6 and r.search_text operator(extensions.%>) w)
      )
    order by (r.reference_norm = any(cands)) desc, r.created_at desc
    limit 400
  ) ev
  join public.profiles p on p.id = ev.buyer_id
  where ev.e is not null
    and (ev.e ->> 'relevant')::boolean
    and (ev.e ->> 'eligible')::boolean
    and (p_lat is null or (ev.e ->> 'distance_km')::real <= radius)
  order by (ev.e ->> 'score')::real desc, (ev.e ->> 'distance_km')::real nulls last
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Explorer : recherche par mot ou référence, filtres, tri, pagination
-- ────────────────────────────────────────────────────────────────────

create or replace function public.search_requests(
  p_q text default null,
  p_category text default null,
  p_budget_min integer default null,
  p_budget_max integer default null,
  p_lat double precision default null,
  p_lon double precision default null,
  p_radius_km integer default null,
  p_sort text default 'recent',
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (
  id uuid,
  category text,
  title text,
  brand text,
  reference text,
  budget_cents integer,
  commune_name text,
  department text,
  photo_path text,
  created_at timestamptz,
  expires_at timestamptz,
  buyer_id uuid,
  buyer_name text,
  distance_km real,
  relevance real,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  qn text := public.norm_text(p_q);
  words text[] := public.title_tokens(p_q);
  cands text[] := public.model_candidates(p_q, null, null);
  radius integer := case when p_radius_km is null then null else least(greatest(p_radius_km, 1), 1000) end;
  lat_d double precision;
  lon_d double precision;
begin
  if p_category is not null and p_category not in ('outillage', 'musique', 'vetements', 'photo', 'maison', 'autre') then
    p_category := null;
  end if;
  if qn = '' then
    qn := null;
  end if;
  if p_lat is not null and radius is not null then
    lat_d := radius / 111.0;
    lon_d := radius / (111.0 * greatest(cos(radians(p_lat)), 0.2));
  end if;

  return query
  with base as (
    select r.*,
           case when p_lat is null then null else public.distance_km(p_lat, p_lon, r.lat, r.lon) end as dist,
           case
             when qn is null then 0
             when r.reference_norm = any(cands) or r.reference_norm = public.normalize_ref(p_q) then 100
             when r.reference_norm is not null
                  and exists (select 1 from unnest(cands) x where public.ref_relation(r.reference_norm, x) = 'variant') then 70
             else 0
           end as refrel,
           case
             when qn is null or cardinality(words) = 0 then 0
             else (
               select count(*)::integer
               from unnest(words) w
               where exists (
                 select 1 from unnest(r.title_words) tw
                 where tw = w
                    or (length(w) >= 3 and left(tw, length(w)) = w)
                    or (length(w) >= 6 and length(tw) >= 6 and extensions.similarity(tw, w) >= 0.5)
               )
             )
           end as mw,
           (qn is not null and r.search_text like '%' || qn || '%') as phrase
    from public.requests r
    where r.status = 'open'
      and r.expires_at > now()
      and (p_category is null or r.category = p_category)
      and (p_budget_min is null or r.budget_cents >= p_budget_min)
      and (p_budget_max is null or r.budget_cents <= p_budget_max)
      and (lat_d is null or (r.lat between p_lat - lat_d and p_lat + lat_d and r.lon between p_lon - lon_d and p_lon + lon_d))
      and not exists (select 1 from public.suspensions s where s.user_id = r.buyer_id)
  ),
  filtered as (
    select b.*,
           b.refrel + 40.0 * b.mw / greatest(cardinality(words), 1) + case when b.phrase then 20 else 0 end as rel
    from base b
    where (radius is null or b.dist is null or b.dist <= radius)
      and (
        qn is null
        or b.refrel > 0
        or b.phrase
        or (cardinality(words) > 0 and b.mw >= case when cardinality(words) <= 2 then cardinality(words) else cardinality(words) - 1 end)
      )
  )
  select f.id, f.category::text, f.title, f.brand, f.reference, f.budget_cents, f.commune_name, f.department,
         f.photo_path, f.created_at, f.expires_at, f.buyer_id, p.display_name,
         round(f.dist::numeric, 1)::real, f.rel::real, count(*) over ()
  from filtered f
  join public.profiles p on p.id = f.buyer_id
  order by
    case when p_sort = 'pertinence' then f.rel end desc nulls last,
    case when p_sort = 'proche' then f.dist end asc nulls last,
    case when p_sort = 'budget' then f.budget_cents end desc nulls last,
    f.created_at desc
  limit least(greatest(coalesce(p_limit, 24), 1), 96)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Notifications (regroupées : une ligne non lue par sujet)
-- ────────────────────────────────────────────────────────────────────

create or replace function private.notify(
  p_user uuid,
  p_type text,
  p_group text,
  p_title text,
  p_title_multi text,
  p_body text,
  p_link text,
  p_link_multi text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefs jsonb;
begin
  if p_user is null then
    return;
  end if;
  select s.notify into prefs from public.member_settings s where s.user_id = p_user;
  if prefs is not null and prefs ? p_type and (prefs ->> p_type) = 'false' then
    return;
  end if;
  insert into public.notifications as n (user_id, type, group_key, title, body, link)
  values (p_user, p_type, p_group, p_title, p_body, p_link)
  on conflict (user_id, group_key) where read_at is null
  do update set
    count = n.count + 1,
    title = coalesce(replace(p_title_multi, '{n}', (n.count + 1)::text), excluded.title),
    body = excluded.body,
    link = coalesce(p_link_multi, excluded.link),
    updated_at = now();
end;
$$;

create or replace function private.euros(cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when cents % 100 = 0 then (cents / 100)::text else replace(to_char(cents / 100.0, 'FM999999990.00'), '.', ',') end || ' €'
$$;

-- ────────────────────────────────────────────────────────────────────
--  Placard privé : alertes quand une demande correspond
-- ────────────────────────────────────────────────────────────────────

-- Une alerte interrompt le membre : on ne l'envoie que si rien ne contredit la demande
-- (aucune différence, même sur une préférence comme la marque ou la référence).
create or replace function private.alert_worthy(e jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select e is not null
     and coalesce((e ->> 'relevant')::boolean, false)
     and coalesce((e ->> 'eligible')::boolean, false)
     and not exists (select 1 from jsonb_array_elements(coalesce(e -> 'criteria', '[]'::jsonb)) c where c ->> 'status' = 'mismatch')
$$;

create or replace function private.refresh_closet_matches_for_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requests;
  it public.items;
  e jsonb;
  kept uuid[] := '{}';
  lat_d double precision;
  lon_d double precision;
  was_new boolean;
begin
  select * into r from public.requests where id = p_request_id;
  if not found or r.status <> 'open' or r.expires_at <= now() or public.is_suspended(r.buyer_id) then
    delete from public.closet_matches where request_id = p_request_id;
    return;
  end if;

  lat_d := r.radius_km / 111.0;
  lon_d := r.radius_km / (111.0 * greatest(cos(radians(r.lat)), 0.2));

  for it in
    select i.*
    from public.items i
    where i.in_closet
      and i.alerts_enabled
      and i.status = 'available'
      and i.owner_id <> r.buyer_id
      and (i.category is null or i.category = r.category)
      and i.lat is not null
      and i.lat between r.lat - lat_d and r.lat + lat_d
      and i.lon between r.lon - lon_d and r.lon + lon_d
      and (
        r.reference_norm = any(i.ref_candidates)
        or i.title_words && r.title_words
        or (r.reference_norm is not null and exists (
              select 1 from unnest(i.ref_candidates) x where public.ref_relation(r.reference_norm, x) = 'variant'))
      )
      and not public.is_blocked_between(i.owner_id, r.buyer_id)
      and not public.is_suspended(i.owner_id)
  loop
    e := private.evaluate_match(r, it.category, it.title, it.brand, it.reference, it.attributes, it.condition, it.lat, it.lon);
    if private.alert_worthy(e)
       and (e ->> 'distance_km')::real <= r.radius_km
       and (it.min_price_cents is null or it.min_price_cents <= r.budget_cents) then
      insert into public.closet_matches (item_id, request_id, owner_id, score, distance_km, evaluation)
      values (it.id, r.id, it.owner_id, (e ->> 'score')::real, (e ->> 'distance_km')::real, e)
      on conflict (item_id, request_id) do update
        set score = excluded.score, distance_km = excluded.distance_km, evaluation = excluded.evaluation;

      update public.closet_matches
        set notified_at = now()
        where item_id = it.id and request_id = r.id and notified_at is null;
      was_new := found;
      if was_new then
        perform private.notify(
          it.owner_id, 'closet_match', 'closet:' || it.id::text,
          'Quelqu''un cherche votre ' || it.title,
          '{n} demandes correspondent à votre ' || it.title,
          r.title || ' · budget ' || private.euros(r.budget_cents) || ' · ' || r.commune_name
            || case when (e ->> 'distance_km')::numeric < 1 then ''
                    else ' (' || round((e ->> 'distance_km')::numeric)::text || ' km)' end,
          '/demandes/' || r.id::text || '?objet=' || it.id::text,
          '/espace/placard/' || it.id::text
        );
      end if;
      kept := kept || it.id;
    end if;
  end loop;

  delete from public.closet_matches cm
  where cm.request_id = r.id and not (cm.item_id = any(kept));
end;
$$;

create or replace function private.refresh_closet_matches_for_item(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.items;
  r public.requests;
  e jsonb;
  kept uuid[] := '{}';
begin
  select * into it from public.items where id = p_item_id;
  if not found or not it.in_closet or not it.alerts_enabled or it.status <> 'available' or it.lat is null then
    delete from public.closet_matches where item_id = p_item_id;
    return;
  end if;

  for r in
    select q.*
    from public.requests q
    where q.status = 'open'
      and q.expires_at > now()
      and q.buyer_id <> it.owner_id
      and (it.category is null or q.category = it.category)
      and public.distance_km(q.lat, q.lon, it.lat, it.lon) <= q.radius_km
      and (
        q.reference_norm = any(it.ref_candidates)
        or q.title_words && it.title_words
        or (q.reference_norm is not null and exists (
              select 1 from unnest(it.ref_candidates) x where public.ref_relation(q.reference_norm, x) = 'variant'))
      )
      and not public.is_blocked_between(it.owner_id, q.buyer_id)
      and not public.is_suspended(q.buyer_id)
    limit 200
  loop
    e := private.evaluate_match(r, it.category, it.title, it.brand, it.reference, it.attributes, it.condition, it.lat, it.lon);
    if private.alert_worthy(e)
       and (it.min_price_cents is null or it.min_price_cents <= r.budget_cents) then
      -- Correspondances déjà affichées à l'écran lors de l'ajout : pas de nouvelle alerte.
      insert into public.closet_matches (item_id, request_id, owner_id, score, distance_km, evaluation, notified_at)
      values (it.id, r.id, it.owner_id, (e ->> 'score')::real, (e ->> 'distance_km')::real, e, now())
      on conflict (item_id, request_id) do update
        set score = excluded.score, distance_km = excluded.distance_km, evaluation = excluded.evaluation;
      kept := kept || r.id;
    end if;
  end loop;

  delete from public.closet_matches cm
  where cm.item_id = it.id and not (cm.request_id = any(kept));
end;
$$;

create or replace function private.requests_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or (new.title, new.brand, new.reference, new.reference_strict, new.brand_strict, new.category, new.criteria,
         new.commune_insee, new.radius_km, new.status, new.expires_at, new.budget_cents, new.accepted_conditions)
        is distinct from
        (old.title, old.brand, old.reference, old.reference_strict, old.brand_strict, old.category, old.criteria,
         old.commune_insee, old.radius_km, old.status, old.expires_at, old.budget_cents, old.accepted_conditions) then
    perform private.refresh_closet_matches_for_request(new.id);
  end if;
  return null;
end;
$$;

create trigger requests_after_write after insert or update on public.requests
  for each row execute function private.requests_after_write();

create or replace function private.items_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or (new.title, new.brand, new.reference, new.category, new.attributes, new.condition, new.lat, new.lon,
         new.in_closet, new.alerts_enabled, new.status, new.min_price_cents)
        is distinct from
        (old.title, old.brand, old.reference, old.category, old.attributes, old.condition, old.lat, old.lon,
         old.in_closet, old.alerts_enabled, old.status, old.min_price_cents) then
    perform private.refresh_closet_matches_for_item(new.id);
  end if;
  return null;
end;
$$;

create trigger items_after_write after insert or update on public.items
  for each row execute function private.items_after_write();

-- Exposition des fonctions publiques de lecture.
grant execute on function public.detect_brand(text), public.is_spec_token(text), public.ref_grams(text), public.is_weak_word(text),
  public.model_candidates(text, text, text), public.model_reflike(text, text, text) to anon, authenticated;
grant execute on function public.match_requests(text, text, text, text, jsonb, text, double precision, double precision, integer, integer)
  to anon, authenticated;
grant execute on function public.search_requests(text, text, integer, integer, double precision, double precision, integer, text, integer, integer)
  to anon, authenticated;
