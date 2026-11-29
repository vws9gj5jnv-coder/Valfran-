-- ════════════════════════════════════════════════════════════════════
--  Bingo — règles d'accès serveur
--  Déclencheurs de cohérence + Row Level Security sur toutes les tables
--  + privilèges explicites (colonne par colonne pour les écritures).
-- ════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────
--  Déclencheurs « avant écriture » (exécutés avec les droits de l'appelant :
--  current_user vaut 'authenticated' pour un appel direct à l'API, ce qui
--  permet de distinguer les écritures directes des fonctions serveur).
-- ────────────────────────────────────────────────────────────────────

create or replace function private.via_api()
returns boolean
language sql
stable
set search_path = ''
as $$ select current_user in ('authenticated', 'anon') $$;
grant usage on schema private to authenticated, anon, service_role;
grant execute on function private.via_api() to authenticated, anon, service_role;

create or replace function private.profiles_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c record;
begin
  if tg_op = 'INSERT' or new.commune_insee is distinct from old.commune_insee then
    if new.commune_insee is null then
      new.commune_name := null;
      new.department := null;
    else
      select name, department into c from public.communes where insee = new.commune_insee;
      if not found then
        raise exception 'Commune inconnue.' using errcode = '22023';
      end if;
      new.commune_name := c.name;
      new.department := c.department;
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_at := old.created_at;
  end if;
  new.display_name := btrim(new.display_name);
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_before_write before insert or update on public.profiles
  for each row execute function private.profiles_before_write();

create or replace function private.requests_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c record;
begin
  if tg_op = 'INSERT' or new.commune_insee is distinct from old.commune_insee then
    select name, department, lat, lon into c from public.communes where insee = new.commune_insee;
    if not found then
      raise exception 'Commune inconnue.' using errcode = '22023';
    end if;
    new.commune_name := c.name;
    new.department := c.department;
    new.lat := c.lat;
    new.lon := c.lon;
  end if;

  new.title := btrim(new.title);
  new.brand := nullif(btrim(coalesce(new.brand, '')), '');
  new.reference := nullif(btrim(coalesce(new.reference, '')), '');

  if exists (
    select 1 from jsonb_array_elements(new.criteria) e
    where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'key') is distinct from 'string'
       or (e ? 'required' and jsonb_typeof(e -> 'required') <> 'boolean')
  ) then
    raise exception 'Critères invalides.' using errcode = '22023';
  end if;

  if private.via_api() then
    if new.photo_path is not null and split_part(new.photo_path, '/', 1) <> new.buyer_id::text then
      raise exception 'Photo invalide.' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' then
      new.status := 'open';
      new.accepted_offer_id := null;
      new.created_at := now();
      if new.expires_at is null or new.expires_at <= now() then
        new.expires_at := now() + interval '30 days';
      end if;
    else
      if old.status in ('reserved', 'fulfilled', 'removed') then
        raise exception 'Cette demande ne peut plus être modifiée.' using errcode = '42501';
      end if;
      new.id := old.id;
      new.buyer_id := old.buyer_id;
      new.created_at := old.created_at;
      new.accepted_offer_id := old.accepted_offer_id;
      if new.status is distinct from old.status and new.status not in ('open', 'closed') then
        raise exception 'Changement de statut non autorisé.' using errcode = '42501';
      end if;
    end if;
    if new.expires_at > now() + interval '91 days' then
      raise exception 'La date de fin doit être dans les 90 prochains jours.' using errcode = '22023';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger requests_before_write before insert or update on public.requests
  for each row execute function private.requests_before_write();

create or replace function private.items_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c record;
  owner_commune text;
begin
  if new.commune_insee is null and (tg_op = 'INSERT' or old.commune_insee is null) then
    select p.commune_insee into owner_commune from public.profiles p where p.id = new.owner_id;
    new.commune_insee := owner_commune;
  end if;
  if tg_op = 'INSERT' or new.commune_insee is distinct from old.commune_insee or new.lat is null then
    if new.commune_insee is null then
      new.commune_name := null;
      new.lat := null;
      new.lon := null;
    else
      select name, lat, lon into c from public.communes where insee = new.commune_insee;
      if not found then
        raise exception 'Commune inconnue.' using errcode = '22023';
      end if;
      new.commune_name := c.name;
      new.lat := c.lat;
      new.lon := c.lon;
    end if;
  end if;

  new.title := btrim(new.title);
  new.brand := nullif(btrim(coalesce(new.brand, '')), '');
  new.reference := nullif(btrim(coalesce(new.reference, '')), '');

  if private.via_api() then
    if exists (select 1 from unnest(new.photo_paths) p where split_part(p, '/', 1) <> new.owner_id::text) then
      raise exception 'Photo invalide.' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' then
      new.status := 'available';
      new.created_at := now();
    else
      new.id := old.id;
      new.owner_id := old.owner_id;
      new.created_at := old.created_at;
      if new.status is distinct from old.status
         and not (old.status in ('available', 'archived') and new.status in ('available', 'archived')) then
        raise exception 'Changement de statut non autorisé.' using errcode = '42501';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger items_before_write before insert or update on public.items
  for each row execute function private.items_before_write();

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger offers_touch before update on public.offers
  for each row execute function private.touch_updated_at();
create trigger member_settings_touch before update on public.member_settings
  for each row execute function private.touch_updated_at();
create trigger closet_matches_touch before update on public.closet_matches
  for each row execute function private.touch_updated_at();

-- Création du profil à l'inscription.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  dn text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  ci text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'commune_insee', '')), '');
begin
  if dn is null then
    dn := initcap(split_part(split_part(coalesce(new.email, ''), '@', 1), '.', 1));
  end if;
  if dn is null or char_length(dn) < 2 then
    dn := 'Membre';
  end if;
  dn := left(dn, 40);
  if ci is not null and not exists (select 1 from public.communes where insee = ci) then
    ci := null;
  end if;
  insert into public.profiles (id, display_name, commune_insee) values (new.id, dn, ci);
  insert into public.member_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ────────────────────────────────────────────────────────────────────
--  Row Level Security
-- ────────────────────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.member_settings enable row level security;
alter table public.admins enable row level security;
alter table public.suspensions enable row level security;
alter table public.requests enable row level security;
alter table public.items enable row level security;
alter table public.offers enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.appointments enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.closet_matches enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

-- Profils : publics en lecture, modifiables par leur titulaire.
create policy "Profils publics" on public.profiles
  for select to anon, authenticated using (true);
create policy "Modifier son profil" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Réglages privés.
create policy "Lire ses réglages" on public.member_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Modifier ses réglages" on public.member_settings
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Administrateurs : aucune politique, donc aucun accès par l'API.

-- Suspensions : la personne concernée et les administrateurs.
create policy "Voir les suspensions" on public.suspensions
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Demandes : publiques sauf retirées par la modération.
create policy "Demandes visibles" on public.requests
  for select to anon, authenticated
  using (status <> 'removed' or buyer_id = (select auth.uid()) or (select public.is_admin()));
create policy "Publier une demande" on public.requests
  for insert to authenticated
  with check (buyer_id = (select auth.uid()) and not public.is_suspended((select auth.uid())));
create policy "Modifier sa demande" on public.requests
  for update to authenticated
  using (buyer_id = (select auth.uid())) with check (buyer_id = (select auth.uid()));

-- Objets et placard : strictement réservés à leur propriétaire.
create policy "Objets : lecture par le propriétaire" on public.items
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Objets : ajout par le propriétaire" on public.items
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_suspended((select auth.uid())));
create policy "Objets : modification par le propriétaire" on public.items
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Objets : suppression par le propriétaire" on public.items
  for delete to authenticated
  using (owner_id = (select auth.uid()) and status in ('available', 'archived'));

-- Offres : visibles par l'acheteur et le vendeur. Écritures par fonctions serveur uniquement.
create policy "Offres : participants" on public.offers
  for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id) or (select public.is_admin()));

-- Conversations, messages, rendez-vous : participants uniquement.
create policy "Conversations : participants" on public.conversations
  for select to authenticated using ((select auth.uid()) in (buyer_id, seller_id));
create policy "Messages : participants" on public.messages
  for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)
  ));
create policy "Rendez-vous : participants" on public.appointments
  for select to authenticated
  using (exists (
    select 1 from public.offers o
    where o.id = appointments.offer_id and (select auth.uid()) in (o.buyer_id, o.seller_id)
  ));

-- Avis : publics.
create policy "Avis publics" on public.reviews
  for select to anon, authenticated using (true);

-- Notifications : personnelles.
create policy "Notifications : lecture" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Notifications : marquer comme lue" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Notifications : suppression" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- Correspondances du placard : propriétaire uniquement.
create policy "Correspondances : propriétaire" on public.closet_matches
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Correspondances : écarter" on public.closet_matches
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Blocages : personnels.
create policy "Blocages : lecture" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "Blocages : ajout" on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "Blocages : retrait" on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- Signalements : leur auteur et les administrateurs.
create policy "Signalements : auteur et modération" on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

-- ────────────────────────────────────────────────────────────────────
--  Privilèges explicites
-- ────────────────────────────────────────────────────────────────────

revoke all on all tables in schema public from anon, authenticated;

grant select on public.communes, public.profiles, public.requests, public.reviews to anon, authenticated;

grant update (display_name, commune_insee, bio) on public.profiles to authenticated;

grant select on public.member_settings to authenticated;
grant update (lat, lon, notify) on public.member_settings to authenticated;

grant select on public.suspensions to authenticated;

grant insert (id, buyer_id, category, title, brand, reference, reference_strict, brand_strict, description, budget_cents,
              commune_insee, radius_km, accepted_conditions, criteria, availability, availability_note,
              photo_path, expires_at)
  on public.requests to authenticated;
grant update (category, title, brand, reference, reference_strict, brand_strict, description, budget_cents,
              commune_insee, radius_km, accepted_conditions, criteria, availability, availability_note,
              photo_path, expires_at, status)
  on public.requests to authenticated;

grant select, delete on public.items to authenticated;
grant insert (id, owner_id, category, title, brand, reference, attributes, condition, description, min_price_cents,
              photo_paths, commune_insee, in_closet, alerts_enabled)
  on public.items to authenticated;
grant update (category, title, brand, reference, attributes, condition, description, min_price_cents,
              photo_paths, commune_insee, in_closet, alerts_enabled, status)
  on public.items to authenticated;

grant select on public.offers, public.conversations, public.messages, public.appointments to authenticated;

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

grant select on public.closet_matches to authenticated;
grant update (dismissed_at) on public.closet_matches to authenticated;

grant select, insert, delete on public.blocks to authenticated;

grant select on public.reports to authenticated;

-- Les fonctions du schéma public sont exécutables par tous par défaut :
-- on retire ce droit, puis chaque fonction exposée est autorisée explicitement.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.f_unaccent(text), public.norm_text(text), public.normalize_ref(text),
  public.ref_candidates(text), public.ref_relation(text, text), public.title_tokens(text),
  public.distance_km(double precision, double precision, double precision, double precision),
  public.search_communes(text, integer), public.nearest_commune(double precision, double precision),
  public.is_admin(), public.is_suspended(uuid), public.is_blocked_between(uuid, uuid)
  to anon, authenticated;

alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Fonctions internes : aucun droit d'exécution par défaut (seuls les déclencheurs et les
-- fonctions serveur les appellent), sauf via_api() utilisée par les déclencheurs d'écriture.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.via_api() to anon, authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
