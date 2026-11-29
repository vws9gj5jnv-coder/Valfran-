-- ════════════════════════════════════════════════════════════════════
--  Bingo — fonctions serveur transactionnelles
--  Toutes les écritures sensibles passent par ces fonctions : contrôles
--  d'identité, verrous de ligne dans un ordre constant (demande → objet →
--  offre) pour empêcher les doubles réservations, messages système et
--  notifications.
-- ════════════════════════════════════════════════════════════════════

create or replace function private.require_member()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Connectez-vous pour continuer.' using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;
  if public.is_suspended(me) then
    raise exception 'Votre compte est suspendu. Contactez la modération.' using errcode = '42501', hint = 'SUSPENDED';
  end if;
  return me;
end;
$$;

create or replace function private.condition_label(c text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case c
    when 'neuf' then 'neuf, jamais servi'
    when 'tres_bon' then 'très bon état'
    when 'bon' then 'bon état'
    when 'correct' then 'état correct'
    when 'pieces' then 'pour pièces'
    else c
  end
$$;

create or replace function private.fr_datetime(t timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select (array['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'])[extract(dow from lt)::integer + 1]
         || ' ' || case when extract(day from lt) = 1 then '1er' else extract(day from lt)::integer::text end
         || ' ' || (array['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre',
                          'octobre', 'novembre', 'décembre'])[extract(month from lt)::integer]
         || ' à ' || extract(hour from lt)::integer::text || ' h'
         || case when extract(minute from lt) > 0 then ' ' || to_char(lt, 'MI') else '' end
  from (select t at time zone 'Europe/Paris' as lt) s
$$;

create or replace function private.display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select display_name from public.profiles where id = p_user), 'Un membre') $$;

create or replace function private.system_message(p_offer_id uuid, p_body text, p_kind text default 'system',
                                                  p_sender uuid default null, p_appointment uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  conv uuid;
begin
  select id into conv from public.conversations where offer_id = p_offer_id;
  if conv is null then
    return;
  end if;
  insert into public.messages (conversation_id, sender_id, kind, body, appointment_id)
  values (conv, p_sender, p_kind, p_body, p_appointment);
  update public.conversations set last_message_at = now() where id = conv;
end;
$$;

create or replace function private.conversation_link(p_offer_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select '/messages/' || coalesce((select id::text from public.conversations where offer_id = p_offer_id), '') $$;

-- ────────────────────────────────────────────────────────────────────
--  Envoyer une offre
--  p_item  : { title, brand, reference, category, attributes, description, commune_insee }
--  p_offer : { condition, price_cents, message, answers, photo_paths, proposed_slots }
--  p_client_token rend l'envoi idempotent (connexion interrompue, double clic).
-- ────────────────────────────────────────────────────────────────────

create or replace function public.create_offer(
  p_request_id uuid,
  p_client_token uuid,
  p_item_id uuid default null,
  p_item jsonb default '{}'::jsonb,
  p_offer jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  existing uuid;
  r public.requests;
  it public.items;
  v_offer_id uuid := gen_random_uuid();
  v_conv uuid;
  v_condition text := p_offer ->> 'condition';
  v_price integer;
  v_photos text[];
  v_slots jsonb := coalesce(p_offer -> 'proposed_slots', '[]'::jsonb);
  v_answers jsonb := coalesce(p_offer -> 'answers', '{}'::jsonb);
  v_message text := nullif(btrim(coalesce(p_offer ->> 'message', '')), '');
  v_title text;
  ev jsonb;
begin
  if p_client_token is null then
    raise exception 'Requête invalide.' using errcode = '22023', hint = 'CLIENT_TOKEN';
  end if;
  p_item := coalesce(p_item, '{}'::jsonb);
  p_offer := coalesce(p_offer, '{}'::jsonb);

  if coalesce(p_offer ->> 'price_cents', '') !~ '^[0-9]{1,8}$' then
    raise exception 'Indiquez votre prix en euros.' using errcode = '22023', hint = 'PRICE_INVALID';
  end if;
  v_price := (p_offer ->> 'price_cents')::integer;
  if jsonb_typeof(coalesce(p_offer -> 'photo_paths', '[]'::jsonb)) <> 'array' then
    raise exception 'Photos invalides.' using errcode = '22023', hint = 'PHOTO_INVALID';
  end if;
  v_photos := array(select jsonb_array_elements_text(coalesce(p_offer -> 'photo_paths', '[]'::jsonb)));

  select * into r from public.requests where id = p_request_id for update;
  if not found or r.status = 'removed' then
    raise exception 'Cette demande n''existe plus.' using errcode = 'P0002', hint = 'REQUEST_NOT_FOUND';
  end if;

  -- Après le verrou : un second envoi identique renvoie l'offre déjà créée.
  select id into existing from public.offers where seller_id = me and client_token = p_client_token;
  if existing is not null then
    return existing;
  end if;

  if r.buyer_id = me then
    raise exception 'Vous ne pouvez pas répondre à votre propre demande.' using errcode = '42501', hint = 'OWN_REQUEST';
  end if;
  if r.status <> 'open' or r.expires_at <= now() or public.is_suspended(r.buyer_id) then
    raise exception 'Cette demande n''accepte plus d''offres.' using errcode = '55000', hint = 'REQUEST_NOT_OPEN';
  end if;
  if public.is_blocked_between(me, r.buyer_id) then
    raise exception 'Vous ne pouvez pas faire d''offre à ce membre.' using errcode = '42501', hint = 'BLOCKED';
  end if;
  if exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = me
             and o.status in ('pending', 'on_hold', 'accepted')) then
    raise exception 'Vous avez déjà fait une offre pour cette demande.' using errcode = '23505', hint = 'ALREADY_OFFERED';
  end if;

  if v_condition is null or v_condition not in ('neuf', 'tres_bon', 'bon', 'correct', 'pieces') then
    raise exception 'Indiquez l''état de votre objet.' using errcode = '22023', hint = 'CONDITION_REQUIRED';
  end if;
  if not (v_condition = any(r.accepted_conditions)) then
    raise exception 'L''acheteur n''accepte pas un objet %.', private.condition_label(v_condition)
      using errcode = '22023', hint = 'CONDITION_NOT_ACCEPTED';
  end if;
  if v_price < 100 or v_price > 5000000 then
    raise exception 'Indiquez un prix entre 1 € et 50 000 €.' using errcode = '22023', hint = 'PRICE_INVALID';
  end if;
  if cardinality(v_photos) > 6 then
    raise exception 'Six photos au maximum.' using errcode = '22023', hint = 'TOO_MANY_PHOTOS';
  end if;
  if exists (select 1 from unnest(v_photos) p where split_part(p, '/', 1) <> me::text or p !~ '^[0-9a-f-]+/[A-Za-z0-9._-]+$') then
    raise exception 'Photo invalide.' using errcode = '42501', hint = 'PHOTO_INVALID';
  end if;
  if jsonb_typeof(v_slots) <> 'array' or jsonb_array_length(v_slots) > 3 then
    raise exception 'Trois créneaux au maximum.' using errcode = '22023', hint = 'SLOT_INVALID';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_slots) s
    where coalesce(s ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}T' or coalesce(s ->> 'end', '') !~ '^\d{4}-\d{2}-\d{2}T'
  ) then
    raise exception 'Ce créneau n''est pas valable.' using errcode = '22023', hint = 'SLOT_INVALID';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_slots) s
    where (s ->> 'end')::timestamptz <= (s ->> 'start')::timestamptz
       or (s ->> 'start')::timestamptz < now() - interval '1 hour'
       or (s ->> 'start')::timestamptz > now() + interval '90 days'
       or (s ->> 'end')::timestamptz - (s ->> 'start')::timestamptz > interval '12 hours'
  ) then
    raise exception 'Ce créneau n''est pas valable.' using errcode = '22023', hint = 'SLOT_INVALID';
  end if;
  if v_message is not null and char_length(v_message) > 1000 then
    raise exception 'Votre message est trop long (1 000 caractères au maximum).' using errcode = '22023', hint = 'MESSAGE_TOO_LONG';
  end if;
  if jsonb_typeof(v_answers) <> 'object' then
    v_answers := '{}'::jsonb;
  end if;

  if p_item_id is not null then
    select * into it from public.items where id = p_item_id and owner_id = me for update;
    if not found then
      raise exception 'Objet introuvable.' using errcode = 'P0002', hint = 'ITEM_NOT_FOUND';
    end if;
    if it.status <> 'available' then
      raise exception 'Cet objet est déjà réservé ou vendu.' using errcode = '55000', hint = 'ITEM_UNAVAILABLE';
    end if;
    update public.items
      set attributes = it.attributes || v_answers, condition = v_condition
      where id = it.id
      returning * into it;
  else
    v_title := nullif(btrim(coalesce(p_item ->> 'title', '')), '');
    if v_title is null or char_length(v_title) < 2 then
      raise exception 'Indiquez le nom de votre objet.' using errcode = '22023', hint = 'TITLE_REQUIRED';
    end if;
    insert into public.items (owner_id, category, title, brand, reference, attributes, condition, description, commune_insee)
    values (
      me,
      coalesce(nullif(p_item ->> 'category', ''), r.category::text)::public.category,
      left(v_title, 90),
      left(nullif(btrim(coalesce(p_item ->> 'brand', '')), ''), 60),
      left(nullif(btrim(coalesce(p_item ->> 'reference', '')), ''), 60),
      coalesce(case when jsonb_typeof(p_item -> 'attributes') = 'object' then p_item -> 'attributes' end, '{}'::jsonb) || v_answers,
      v_condition,
      left(nullif(btrim(coalesce(p_item ->> 'description', '')), ''), 1200),
      nullif(p_item ->> 'commune_insee', '')
    )
    returning * into it;
  end if;

  ev := private.evaluate_match(r, null, it.title, it.brand, it.reference, it.attributes, v_condition, it.lat, it.lon);
  if ev is not null and not (ev ->> 'eligible')::boolean then
    raise exception 'Votre objet ne remplit pas une exigence de l''acheteur.' using errcode = '22023', hint = 'REQUIREMENT_MISMATCH';
  end if;

  insert into public.offers (id, request_id, buyer_id, seller_id, item_id, title, brand, reference, condition,
                             price_cents, message, answers, photo_paths, proposed_slots, distance_km, match, client_token)
  values (v_offer_id, r.id, r.buyer_id, me, it.id, it.title, it.brand, it.reference, v_condition,
          v_price, v_message, v_answers, v_photos, v_slots, (ev ->> 'distance_km')::real, coalesce(ev, '{}'::jsonb), p_client_token);

  insert into public.conversations (offer_id, request_id, buyer_id, seller_id, seller_last_read_at)
  values (v_offer_id, r.id, r.buyer_id, me, now())
  returning id into v_conv;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conv, null, 'system',
          'Offre envoyée : ' || it.title || ' · ' || private.euros(v_price) || ' · ' || private.condition_label(v_condition) || '.');
  if v_message is not null then
    insert into public.messages (conversation_id, sender_id, kind, body) values (v_conv, me, 'text', v_message);
  end if;

  delete from public.closet_matches where item_id = it.id and request_id = r.id;

  perform private.notify(
    r.buyer_id, 'offer_received', 'offers:' || r.id::text,
    'Nouvelle offre pour « ' || r.title || ' »',
    '{n} offres pour « ' || r.title || ' »',
    private.display_name(me) || ' propose ' || private.euros(v_price) || ' · ' || private.condition_label(v_condition),
    '/espace/demandes/' || r.id::text
  );

  return v_offer_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Accepter une offre : réserve la demande ET l'objet
-- ────────────────────────────────────────────────────────────────────

create or replace function public.accept_offer(p_offer_id uuid, p_slot_index integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  o public.offers;
  r public.requests;
  it public.items;
  other record;
  slot jsonb;
  appt uuid;
begin
  select * into o from public.offers where id = p_offer_id;
  if not found or o.buyer_id <> me then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;

  -- Verrous dans un ordre constant pour éviter les interblocages.
  select * into r from public.requests where id = o.request_id for update;
  select * into it from public.items where id = o.item_id for update;
  select * into o from public.offers where id = p_offer_id for update;

  if o.status = 'on_hold' and it.status <> 'available' then
    raise exception 'Cet objet vient d''être réservé par une autre personne.' using errcode = '55000', hint = 'ITEM_UNAVAILABLE';
  end if;
  if o.status not in ('pending', 'on_hold') then
    raise exception 'Cette offre n''est plus disponible.' using errcode = '55000', hint = 'OFFER_NOT_PENDING';
  end if;
  if r.status <> 'open' then
    raise exception 'Vous avez déjà réservé un objet pour cette demande.' using errcode = '55000', hint = 'REQUEST_NOT_OPEN';
  end if;
  if r.expires_at <= now() then
    raise exception 'Votre recherche est terminée. Prolongez-la pour accepter cette offre.' using errcode = '55000', hint = 'REQUEST_EXPIRED';
  end if;
  if it.status <> 'available' then
    raise exception 'Cet objet vient d''être réservé par une autre personne.' using errcode = '55000', hint = 'ITEM_UNAVAILABLE';
  end if;
  if public.is_blocked_between(o.buyer_id, o.seller_id) or public.is_suspended(o.seller_id) then
    raise exception 'Cette offre ne peut pas être acceptée.' using errcode = '42501', hint = 'BLOCKED';
  end if;

  update public.offers set status = 'accepted', accepted_at = now(), decided_at = now(), status_reason = null where id = o.id;
  update public.requests set status = 'reserved', accepted_offer_id = o.id where id = r.id;
  update public.items set status = 'reserved' where id = it.id;

  perform private.system_message(o.id, 'Offre acceptée : l''objet et la demande sont réservés. Convenez d''un créneau de remise.');

  if p_slot_index is not null and p_slot_index >= 0 then
    slot := o.proposed_slots -> p_slot_index;
    if slot is not null and (slot ->> 'start')::timestamptz > now() then
      insert into public.appointments (offer_id, proposed_by, starts_at, ends_at, status, responded_at)
      values (o.id, o.seller_id, (slot ->> 'start')::timestamptz, (slot ->> 'end')::timestamptz, 'confirmed', now())
      returning id into appt;
      perform private.system_message(o.id, 'Rendez-vous confirmé : ' || private.fr_datetime((slot ->> 'start')::timestamptz) || '.', 'slot', null, appt);
    end if;
  end if;

  perform private.notify(
    o.seller_id, 'offer_update', 'offer:' || o.id::text,
    'Offre acceptée : ' || o.title, null,
    private.display_name(me) || ' a accepté votre offre à ' || private.euros(o.price_cents)
      || case when appt is null then '. Convenez d''un créneau.' else '. Rendez-vous confirmé.' end,
    private.conversation_link(o.id)
  );

  -- Les autres offres sur cette demande, et celles qui utilisent le même objet, sont mises en attente.
  for other in
    update public.offers set status = 'on_hold', status_reason = 'request_reserved'
    where request_id = r.id and id <> o.id and status = 'pending'
    returning id, seller_id, title
  loop
    perform private.system_message(other.id, 'L''acheteur a réservé un autre objet. Votre offre reste en attente au cas où la remise serait annulée.');
    perform private.notify(other.seller_id, 'offer_update', 'offer:' || other.id::text,
      'Offre en attente : ' || other.title, null,
      'L''acheteur a réservé un autre objet. Votre offre redeviendra active si la remise est annulée.',
      private.conversation_link(other.id));
  end loop;

  for other in
    update public.offers set status = 'on_hold', status_reason = 'item_reserved'
    where item_id = it.id and id <> o.id and status = 'pending'
    returning id, buyer_id, title
  loop
    perform private.system_message(other.id, 'Cet objet est réservé pour une autre remise. L''offre est en attente.');
  end loop;
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Refuser, retirer, annuler et remettre à disposition
-- ────────────────────────────────────────────────────────────────────

create or replace function public.decline_offer(p_offer_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  o public.offers;
begin
  select * into o from public.offers where id = p_offer_id for update;
  if not found or o.buyer_id <> me then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;
  if o.status not in ('pending', 'on_hold') then
    raise exception 'Cette offre n''est plus en attente de réponse.' using errcode = '55000', hint = 'OFFER_NOT_PENDING';
  end if;
  update public.offers
    set status = 'declined', decided_at = now(), status_reason = left(nullif(btrim(coalesce(p_reason, '')), ''), 200)
    where id = o.id;
  perform private.system_message(o.id, 'Offre déclinée par l''acheteur.'
    || coalesce(' Motif : ' || left(nullif(btrim(coalesce(p_reason, '')), ''), 200), ''));
  perform private.notify(o.seller_id, 'offer_update', 'offer:' || o.id::text,
    'Offre déclinée : ' || o.title, null,
    'L''acheteur a décliné votre offre. Votre objet reste disponible pour d''autres demandes.',
    private.conversation_link(o.id));
end;
$$;

create or replace function public.withdraw_offer(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  o public.offers;
begin
  if me is null then
    raise exception 'Connectez-vous pour continuer.' using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;
  select * into o from public.offers where id = p_offer_id for update;
  if not found or o.seller_id <> me then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;
  if o.status not in ('pending', 'on_hold') then
    raise exception 'Cette offre ne peut plus être retirée. Annulez la remise depuis la conversation.' using errcode = '55000', hint = 'OFFER_NOT_PENDING';
  end if;
  update public.offers set status = 'withdrawn', decided_at = now() where id = o.id;
  perform private.system_message(o.id, 'Offre retirée par le vendeur.');
  perform private.notify(o.buyer_id, 'offer_update', 'offers:' || o.request_id::text || ':update',
    'Une offre a été retirée', '{n} offres ont été retirées',
    private.display_name(me) || ' a retiré son offre (' || o.title || ').',
    '/espace/demandes/' || o.request_id::text);
end;
$$;

create or replace function public.cancel_deal(p_offer_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  o public.offers;
  r public.requests;
  it public.items;
  other record;
  other_party uuid;
  reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 200);
begin
  if me is null then
    raise exception 'Connectez-vous pour continuer.' using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;
  select * into o from public.offers where id = p_offer_id;
  if not found or me not in (o.buyer_id, o.seller_id) then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;

  select * into r from public.requests where id = o.request_id for update;
  select * into it from public.items where id = o.item_id for update;
  select * into o from public.offers where id = p_offer_id for update;
  if o.status <> 'accepted' then
    raise exception 'Il n''y a pas de remise en cours à annuler.' using errcode = '55000', hint = 'NOT_ACCEPTED';
  end if;

  update public.offers
    set status = 'cancelled', cancelled_at = now(), cancelled_by = me, status_reason = reason,
        buyer_confirmed_at = null, seller_confirmed_at = null
    where id = o.id;
  update public.appointments set status = 'cancelled' where offer_id = o.id and status in ('proposed', 'confirmed');

  -- Remise à disposition de la demande et de l'objet.
  if r.accepted_offer_id = o.id then
    update public.requests set status = 'open', accepted_offer_id = null where id = r.id;
  end if;
  update public.items set status = 'available' where id = it.id and status = 'reserved';

  other_party := case when me = o.buyer_id then o.seller_id else o.buyer_id end;
  perform private.system_message(o.id, 'Remise annulée par ' || private.display_name(me) || '.'
    || coalesce(' Motif : ' || reason, '') || ' La demande et l''objet sont de nouveau disponibles.');
  perform private.notify(other_party, 'offer_update', 'offer:' || o.id::text,
    'Remise annulée : ' || o.title, null,
    private.display_name(me) || ' a annulé la remise.' || coalesce(' Motif : ' || reason, ''),
    private.conversation_link(o.id));

  -- Les offres mises en attente redeviennent actives si leur objet est libre.
  for other in
    update public.offers o2 set status = 'pending', status_reason = null
    where o2.request_id = r.id and o2.status = 'on_hold'
      and exists (select 1 from public.items i where i.id = o2.item_id and i.status = 'available')
    returning o2.id, o2.seller_id, o2.title
  loop
    perform private.system_message(other.id, 'La demande est de nouveau disponible : votre offre est réactivée.');
    perform private.notify(other.seller_id, 'offer_update', 'offer:' || other.id::text,
      'Offre réactivée : ' || other.title, null,
      'La demande est de nouveau disponible. L''acheteur peut accepter votre offre.',
      private.conversation_link(other.id));
  end loop;

  update public.offers o2 set status = 'pending', status_reason = null
  where o2.item_id = it.id and o2.status = 'on_hold' and o2.id <> o.id
    and exists (select 1 from public.requests q where q.id = o2.request_id and q.status = 'open');
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Créneaux de remise
-- ────────────────────────────────────────────────────────────────────

create or replace function public.propose_slot(p_offer_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_place text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  o public.offers;
  appt uuid;
  place text := left(nullif(btrim(coalesce(p_place, '')), ''), 200);
begin
  select * into o from public.offers where id = p_offer_id for update;
  if not found or me not in (o.buyer_id, o.seller_id) then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;
  if o.status <> 'accepted' then
    raise exception 'Le créneau se fixe une fois l''offre acceptée.' using errcode = '55000', hint = 'NOT_ACCEPTED';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Indiquez une heure de fin après l''heure de début.' using errcode = '22023', hint = 'SLOT_INVALID';
  end if;
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'Choisissez un créneau à venir.' using errcode = '22023', hint = 'SLOT_PAST';
  end if;
  if p_starts_at > now() + interval '90 days' or p_ends_at - p_starts_at > interval '12 hours' then
    raise exception 'Ce créneau n''est pas valable.' using errcode = '22023', hint = 'SLOT_INVALID';
  end if;
  if public.is_blocked_between(o.buyer_id, o.seller_id) then
    raise exception 'Action impossible avec ce membre.' using errcode = '42501', hint = 'BLOCKED';
  end if;

  update public.appointments set status = 'replaced' where offer_id = o.id and status = 'proposed';
  insert into public.appointments (offer_id, proposed_by, starts_at, ends_at, place)
  values (o.id, me, p_starts_at, p_ends_at, place)
  returning id into appt;

  perform private.system_message(o.id, private.display_name(me) || ' propose un rendez-vous : '
    || private.fr_datetime(p_starts_at) || coalesce(' · ' || place, '') || '.', 'slot', me, appt);
  perform private.notify(case when me = o.buyer_id then o.seller_id else o.buyer_id end,
    'appointment', 'appt:' || o.id::text,
    'Rendez-vous proposé : ' || private.fr_datetime(p_starts_at), null,
    private.display_name(me) || ' propose un créneau pour ' || o.title || '.',
    private.conversation_link(o.id));
  return appt;
end;
$$;

create or replace function public.respond_slot(p_appointment_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  a public.appointments;
  o public.offers;
begin
  select * into a from public.appointments where id = p_appointment_id;
  if not found then
    raise exception 'Rendez-vous introuvable.' using errcode = 'P0002', hint = 'APPOINTMENT_NOT_FOUND';
  end if;
  select * into o from public.offers where id = a.offer_id for update;
  select * into a from public.appointments where id = p_appointment_id for update;
  if me not in (o.buyer_id, o.seller_id) then
    raise exception 'Rendez-vous introuvable.' using errcode = 'P0002', hint = 'APPOINTMENT_NOT_FOUND';
  end if;
  if a.proposed_by = me then
    raise exception 'C''est à l''autre participant de répondre.' using errcode = '42501', hint = 'OWN_PROPOSAL';
  end if;
  if a.status <> 'proposed' or o.status <> 'accepted' then
    raise exception 'Ce créneau n''attend plus de réponse.' using errcode = '55000', hint = 'APPOINTMENT_NOT_PENDING';
  end if;

  if p_accept then
    update public.appointments set status = 'replaced' where offer_id = o.id and status = 'confirmed';
    update public.appointments set status = 'confirmed', responded_at = now() where id = a.id;
    perform private.system_message(o.id, 'Rendez-vous confirmé : ' || private.fr_datetime(a.starts_at)
      || coalesce(' · ' || a.place, '') || '.', 'slot', null, a.id);
  else
    update public.appointments set status = 'declined', responded_at = now() where id = a.id;
    perform private.system_message(o.id, 'Créneau refusé. Proposez-en un autre dans la conversation.');
  end if;
  perform private.notify(a.proposed_by, 'appointment', 'appt:' || o.id::text,
    case when p_accept then 'Rendez-vous confirmé : ' else 'Créneau refusé : ' end || private.fr_datetime(a.starts_at), null,
    private.display_name(me) || case when p_accept then ' a confirmé le rendez-vous.' else ' a refusé ce créneau.' end,
    private.conversation_link(o.id));
end;
$$;

create or replace function public.cancel_appointment(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  a public.appointments;
  o public.offers;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Rendez-vous introuvable.' using errcode = 'P0002', hint = 'APPOINTMENT_NOT_FOUND';
  end if;
  select * into o from public.offers where id = a.offer_id;
  if me not in (o.buyer_id, o.seller_id) then
    raise exception 'Rendez-vous introuvable.' using errcode = 'P0002', hint = 'APPOINTMENT_NOT_FOUND';
  end if;
  if a.status not in ('proposed', 'confirmed') then
    raise exception 'Ce rendez-vous n''est plus actif.' using errcode = '55000', hint = 'APPOINTMENT_NOT_PENDING';
  end if;
  update public.appointments set status = 'cancelled', responded_at = now() where id = a.id;
  perform private.system_message(o.id, 'Rendez-vous du ' || private.fr_datetime(a.starts_at) || ' annulé par '
    || private.display_name(me) || '. Proposez un nouveau créneau.');
  perform private.notify(case when me = o.buyer_id then o.seller_id else o.buyer_id end,
    'appointment', 'appt:' || o.id::text,
    'Rendez-vous annulé : ' || private.fr_datetime(a.starts_at), null,
    private.display_name(me) || ' a annulé le rendez-vous pour ' || o.title || '.',
    private.conversation_link(o.id));
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Remise en main propre confirmée par les deux participants
-- ────────────────────────────────────────────────────────────────────

create or replace function public.confirm_handover(p_offer_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  o public.offers;
  r public.requests;
  it public.items;
  other_party uuid;
begin
  select * into o from public.offers where id = p_offer_id;
  if not found or me not in (o.buyer_id, o.seller_id) then
    raise exception 'Offre introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;
  select * into r from public.requests where id = o.request_id for update;
  select * into it from public.items where id = o.item_id for update;
  select * into o from public.offers where id = p_offer_id for update;

  if o.status = 'completed' then
    return 'completed';
  end if;
  if o.status <> 'accepted' then
    raise exception 'La remise ne peut être confirmée qu''après acceptation de l''offre.' using errcode = '55000', hint = 'NOT_ACCEPTED';
  end if;

  if me = o.buyer_id then
    update public.offers set buyer_confirmed_at = coalesce(buyer_confirmed_at, now()) where id = o.id returning * into o;
  else
    update public.offers set seller_confirmed_at = coalesce(seller_confirmed_at, now()) where id = o.id returning * into o;
  end if;
  other_party := case when me = o.buyer_id then o.seller_id else o.buyer_id end;

  if o.buyer_confirmed_at is null or o.seller_confirmed_at is null then
    perform private.system_message(o.id, private.display_name(me) || ' a confirmé la remise. En attente de la confirmation de '
      || private.display_name(other_party) || '.');
    perform private.notify(other_party, 'offer_update', 'offer:' || o.id::text,
      'Confirmez la remise : ' || o.title, null,
      private.display_name(me) || ' a confirmé la remise de l''objet. Confirmez de votre côté.',
      private.conversation_link(o.id));
    return 'waiting';
  end if;

  update public.offers set status = 'completed', completed_at = now() where id = o.id;
  update public.requests set status = 'fulfilled' where id = r.id;
  update public.items set status = 'sold', in_closet = false where id = it.id;
  update public.appointments set status = 'done' where offer_id = o.id and status = 'confirmed';
  update public.appointments set status = 'cancelled' where offer_id = o.id and status = 'proposed';

  update public.offers set status = 'declined', decided_at = now(), status_reason = 'request_fulfilled'
    where request_id = r.id and id <> o.id and status in ('pending', 'on_hold');
  update public.offers set status = 'withdrawn', decided_at = now(), status_reason = 'item_sold'
    where item_id = it.id and id <> o.id and status in ('pending', 'on_hold');

  perform private.system_message(o.id, 'Remise confirmée par les deux participants. Merci ! Vous pouvez laisser un avis.');
  perform private.notify(other_party, 'offer_update', 'offer:' || o.id::text,
    'Remise terminée : ' || o.title, null, 'La transaction est terminée. Laissez un avis sur cet échange.',
    private.conversation_link(o.id));
  return 'completed';
end;
$$;

create or replace function public.leave_review(p_offer_id uuid, p_rating integer, p_comment text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  o public.offers;
  target uuid;
  rid uuid;
begin
  select * into o from public.offers where id = p_offer_id;
  if not found or me not in (o.buyer_id, o.seller_id) then
    raise exception 'Transaction introuvable.' using errcode = 'P0002', hint = 'OFFER_NOT_FOUND';
  end if;
  if o.status <> 'completed' then
    raise exception 'Un avis se laisse après une remise terminée.' using errcode = '55000', hint = 'NOT_COMPLETED';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Choisissez une note de 1 à 5.' using errcode = '22023', hint = 'RATING_INVALID';
  end if;
  target := case when me = o.buyer_id then o.seller_id else o.buyer_id end;
  insert into public.reviews (offer_id, author_id, target_id, rating, comment)
  values (o.id, me, target, p_rating, left(nullif(btrim(coalesce(p_comment, '')), ''), 600))
  on conflict (offer_id, author_id) do nothing
  returning id into rid;
  if rid is null then
    raise exception 'Vous avez déjà laissé un avis pour cet échange.' using errcode = '23505', hint = 'ALREADY_REVIEWED';
  end if;
  perform private.notify(target, 'review', 'review:' || o.id::text,
    private.display_name(me) || ' vous a laissé un avis', null,
    p_rating::text || '/5 · ' || o.title, '/membres/' || target::text);
  return rid;
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Messagerie
-- ────────────────────────────────────────────────────────────────────

create or replace function public.send_message(p_conversation_id uuid, p_body text, p_kind text default 'text')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_member();
  c public.conversations;
  body text := btrim(coalesce(p_body, ''));
  mid uuid;
  other_party uuid;
  me_name text;
begin
  select * into c from public.conversations where id = p_conversation_id;
  if not found or me not in (c.buyer_id, c.seller_id) then
    raise exception 'Conversation introuvable.' using errcode = 'P0002', hint = 'CONVERSATION_NOT_FOUND';
  end if;
  if p_kind not in ('text', 'address') then
    raise exception 'Type de message invalide.' using errcode = '22023', hint = 'KIND_INVALID';
  end if;
  if body = '' then
    raise exception 'Écrivez votre message.' using errcode = '22023', hint = 'EMPTY';
  end if;
  if char_length(body) > 2000 then
    raise exception 'Votre message est trop long (2 000 caractères au maximum).' using errcode = '22023', hint = 'MESSAGE_TOO_LONG';
  end if;
  other_party := case when me = c.buyer_id then c.seller_id else c.buyer_id end;
  if public.is_blocked_between(me, other_party) then
    raise exception 'Vous ne pouvez plus écrire à ce membre.' using errcode = '42501', hint = 'BLOCKED';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body) values (c.id, me, p_kind, body) returning id into mid;
  update public.conversations
    set last_message_at = now(),
        buyer_last_read_at = case when me = buyer_id then now() else buyer_last_read_at end,
        seller_last_read_at = case when me = seller_id then now() else seller_last_read_at end
    where id = c.id;

  me_name := private.display_name(me);
  perform private.notify(other_party, 'message', 'conv:' || c.id::text,
    'Nouveau message de ' || me_name, '{n} nouveaux messages de ' || me_name,
    case when p_kind = 'address' then me_name || ' vous a transmis une adresse en privé.' else left(body, 140) end,
    '/messages/' || c.id::text);
  return mid;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    return;
  end if;
  update public.conversations
    set buyer_last_read_at = case when me = buyer_id then now() else buyer_last_read_at end,
        seller_last_read_at = case when me = seller_id then now() else seller_last_read_at end
    where id = p_conversation_id and me in (buyer_id, seller_id);
  update public.notifications set read_at = now()
    where user_id = me and group_key = 'conv:' || p_conversation_id::text and read_at is null;
end;
$$;

create or replace function public.my_counters()
returns table (notifications integer, unread_conversations integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.notifications n where n.user_id = (select auth.uid()) and n.read_at is null),
    (select count(*)::integer from public.conversations c
      where (select auth.uid()) in (c.buyer_id, c.seller_id)
        and exists (
          select 1 from public.messages m
          where m.conversation_id = c.id
            and (m.sender_id is null or m.sender_id <> (select auth.uid()))
            and m.created_at > coalesce(case when c.buyer_id = (select auth.uid()) then c.buyer_last_read_at else c.seller_last_read_at end, '-infinity'::timestamptz)
        ))
$$;

-- ────────────────────────────────────────────────────────────────────
--  Profil public limité
-- ────────────────────────────────────────────────────────────────────

create or replace function public.get_public_profile(p_user_id uuid)
returns table (
  id uuid,
  display_name text,
  commune_name text,
  department text,
  bio text,
  member_since timestamptz,
  deals_count integer,
  rating_avg numeric,
  rating_count integer,
  suspended boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.commune_name, p.department, p.bio, p.created_at,
         (select count(*)::integer from public.offers o where o.status = 'completed' and p.id in (o.buyer_id, o.seller_id)),
         (select round(avg(rv.rating)::numeric, 1) from public.reviews rv where rv.target_id = p.id),
         (select count(*)::integer from public.reviews rv where rv.target_id = p.id),
         public.is_suspended(p.id)
  from public.profiles p
  where p.id = p_user_id
$$;

-- ────────────────────────────────────────────────────────────────────
--  Blocage et signalement
-- ────────────────────────────────────────────────────────────────────

create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Connectez-vous pour continuer.' using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;
  if p_user_id is null or p_user_id = me then
    raise exception 'Action impossible.' using errcode = '22023', hint = 'INVALID';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_user_id) on conflict do nothing;
  update public.offers set status = 'declined', decided_at = now(), status_reason = 'blocked'
    where buyer_id = me and seller_id = p_user_id and status in ('pending', 'on_hold');
  update public.offers set status = 'withdrawn', decided_at = now(), status_reason = 'blocked'
    where seller_id = me and buyer_id = p_user_id and status in ('pending', 'on_hold');
end;
$$;

create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  snap jsonb;
  target_user uuid;
  rid uuid;
  details text := left(nullif(btrim(coalesce(p_details, '')), ''), 1000);
begin
  if me is null then
    raise exception 'Connectez-vous pour signaler un contenu.' using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;
  if p_reason not in ('arnaque', 'contenu_inapproprie', 'objet_interdit', 'harcelement', 'faux_profil', 'autre') then
    raise exception 'Choisissez un motif.' using errcode = '22023', hint = 'REASON_INVALID';
  end if;

  if p_target_type = 'request' then
    select jsonb_build_object('title', r.title, 'description', r.description, 'budget_cents', r.budget_cents,
                              'commune', r.commune_name, 'author', p.display_name), r.buyer_id
      into snap, target_user
      from public.requests r join public.profiles p on p.id = r.buyer_id
      where r.id = p_target_id and r.status <> 'removed';
  elsif p_target_type = 'offer' then
    select jsonb_build_object('title', o.title, 'message', o.message, 'price_cents', o.price_cents,
                              'author', private.display_name(o.seller_id)),
           case when me = o.buyer_id then o.seller_id else o.buyer_id end
      into snap, target_user
      from public.offers o
      where o.id = p_target_id and me in (o.buyer_id, o.seller_id);
  elsif p_target_type = 'message' then
    select jsonb_build_object('body', m.body, 'kind', m.kind, 'sent_at', m.created_at,
                              'author', private.display_name(m.sender_id), 'conversation_id', m.conversation_id),
           m.sender_id
      into snap, target_user
      from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.id = p_target_id and me in (c.buyer_id, c.seller_id) and m.sender_id is not null and m.sender_id <> me;
  elsif p_target_type = 'profile' then
    select jsonb_build_object('display_name', p.display_name, 'bio', p.bio, 'commune', p.commune_name), p.id
      into snap, target_user
      from public.profiles p
      where p.id = p_target_id and p.id <> me;
  else
    raise exception 'Type de contenu invalide.' using errcode = '22023', hint = 'TARGET_INVALID';
  end if;

  if snap is null then
    raise exception 'Contenu introuvable.' using errcode = 'P0002', hint = 'TARGET_NOT_FOUND';
  end if;

  insert into public.reports as rp (reporter_id, target_type, target_id, target_user_id, reason, details, snapshot)
  values (me, p_target_type, p_target_id, target_user, p_reason, details, snap)
  on conflict (reporter_id, target_type, target_id) where status = 'open'
  do update set details = coalesce(excluded.details, rp.details), reason = excluded.reason
  returning id into rid;
  return rid;
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Modération (administrateurs)
-- ────────────────────────────────────────────────────────────────────

create or replace function public.admin_resolve_report(p_report_id uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  rep public.reports;
  note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à la modération.' using errcode = '42501', hint = 'ADMIN_ONLY';
  end if;
  select * into rep from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'Signalement introuvable.' using errcode = 'P0002', hint = 'REPORT_NOT_FOUND';
  end if;
  if p_action not in ('dismiss', 'resolve', 'remove_content', 'suspend_user') then
    raise exception 'Action inconnue.' using errcode = '22023', hint = 'ACTION_INVALID';
  end if;

  if p_action = 'remove_content' then
    if rep.target_type = 'request' then
      update public.requests set status = 'removed' where id = rep.target_id;
      update public.offers set status = 'declined', decided_at = now(), status_reason = 'moderation'
        where request_id = rep.target_id and status in ('pending', 'on_hold');
    elsif rep.target_type = 'message' then
      update public.messages set body = 'Message retiré par la modération.', kind = 'system', sender_id = null
        where id = rep.target_id;
    elsif rep.target_type = 'offer' then
      update public.offers set status = 'withdrawn', decided_at = now(), status_reason = 'moderation'
        where id = rep.target_id and status in ('pending', 'on_hold');
    elsif rep.target_type = 'profile' then
      update public.profiles set bio = null where id = rep.target_id;
    end if;
    if rep.target_user_id is not null then
      perform private.notify(rep.target_user_id, 'moderation', 'moderation:' || rep.id::text,
        'Un de vos contenus a été retiré', null,
        coalesce(note, 'Il ne respectait pas les règles de Bingo.'), '/espace');
    end if;
  elsif p_action = 'suspend_user' then
    if rep.target_user_id is null then
      raise exception 'Aucun membre associé à ce signalement.' using errcode = '22023', hint = 'NO_TARGET_USER';
    end if;
    insert into public.suspensions (user_id, reason, created_by)
    values (rep.target_user_id, coalesce(note, 'Signalement ' || rep.reason), me)
    on conflict (user_id) do nothing;
    update public.requests set status = 'closed' where buyer_id = rep.target_user_id and status = 'open';
    update public.offers set status = 'withdrawn', decided_at = now(), status_reason = 'moderation'
      where seller_id = rep.target_user_id and status in ('pending', 'on_hold');
  end if;

  update public.reports
    set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
        resolution = coalesce(note, p_action), handled_by = me, handled_at = now()
    where id = rep.id;
end;
$$;

create or replace function public.admin_lift_suspension(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à la modération.' using errcode = '42501', hint = 'ADMIN_ONLY';
  end if;
  delete from public.suspensions where user_id = p_user_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────
--  Droits d'exécution
-- ────────────────────────────────────────────────────────────────────

grant execute on function
  public.create_offer(uuid, uuid, uuid, jsonb, jsonb),
  public.accept_offer(uuid, integer),
  public.decline_offer(uuid, text),
  public.withdraw_offer(uuid),
  public.cancel_deal(uuid, text),
  public.propose_slot(uuid, timestamptz, timestamptz, text),
  public.respond_slot(uuid, boolean),
  public.cancel_appointment(uuid),
  public.confirm_handover(uuid),
  public.leave_review(uuid, integer, text),
  public.send_message(uuid, text, text),
  public.mark_conversation_read(uuid),
  public.my_counters(),
  public.block_user(uuid),
  public.report_content(text, uuid, text, text),
  public.admin_resolve_report(uuid, text, text),
  public.admin_lift_suspension(uuid)
  to authenticated;

grant execute on function public.get_public_profile(uuid) to anon, authenticated;
