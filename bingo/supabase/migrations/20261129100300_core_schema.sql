-- ════════════════════════════════════════════════════════════════════
--  Bingo — schéma principal
--  Membres, demandes (ce que les acheteurs recherchent), objets des membres
--  (placard privé), offres, conversations, rendez-vous, avis,
--  notifications, blocages, signalements.
-- ════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────
--  Membres
-- ────────────────────────────────────────────────────────────────────

-- Profil public limité : prénom ou pseudo, commune, ancienneté.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 40),
  commune_insee text references public.communes (insee),
  commune_name text,
  department text,
  bio text check (bio is null or char_length(bio) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Réglages privés : position par défaut et préférences de notification.
create table public.member_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  lat double precision,
  lon double precision,
  notify jsonb not null default jsonb_build_object(
    'offer_received', true,
    'offer_update', true,
    'message', true,
    'appointment', true,
    'closet_match', true
  ),
  updated_at timestamptz not null default now()
);

-- Administrateurs (géré uniquement en SQL ou par la clé secrète).
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.suspensions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = (select auth.uid())) $$;

create or replace function public.is_suspended(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.suspensions s where s.user_id = p_user) $$;

-- ────────────────────────────────────────────────────────────────────
--  Catégories, états
-- ────────────────────────────────────────────────────────────────────

create domain public.category as text
  check (value in ('outillage', 'musique', 'vetements', 'photo', 'maison', 'autre'));

create domain public.item_condition as text
  check (value in ('neuf', 'tres_bon', 'bon', 'correct', 'pieces'));

-- ────────────────────────────────────────────────────────────────────
--  Demandes : ce que les acheteurs recherchent
-- ────────────────────────────────────────────────────────────────────

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  category public.category not null,
  title text not null check (char_length(btrim(title)) between 3 and 90),
  brand text check (brand is null or char_length(brand) <= 60),
  reference text check (reference is null or char_length(reference) <= 60),
  reference_norm text generated always as (public.normalize_ref(reference)) stored,
  -- true : ce modèle précisément (exigence) ; false : modèle équivalent accepté (préférence).
  reference_strict boolean not null default true,
  -- true : cette marque uniquement ; false : la marque est une préférence.
  brand_strict boolean not null default false,
  description text check (description is null or char_length(description) <= 1200),
  budget_cents integer not null check (budget_cents between 100 and 5000000),
  commune_insee text not null references public.communes (insee),
  commune_name text not null default '',
  department text not null default '',
  lat double precision not null default 0,
  lon double precision not null default 0,
  radius_km integer not null default 30 check (radius_km between 1 and 200),
  accepted_conditions text[] not null default array['neuf', 'tres_bon', 'bon', 'correct']
    check (accepted_conditions <@ array['neuf', 'tres_bon', 'bon', 'correct', 'pieces'] and cardinality(accepted_conditions) > 0),
  -- Critères propres à la catégorie : [{ "key": "battery", "value": "indifferent", "required": false }, …]
  criteria jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria) = 'array' and jsonb_array_length(criteria) <= 12),
  availability text[] not null default '{}'
    check (availability <@ array['semaine_journee', 'semaine_soir', 'samedi', 'dimanche']),
  availability_note text check (availability_note is null or char_length(availability_note) <= 200),
  photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  status text not null default 'open' check (status in ('open', 'reserved', 'fulfilled', 'closed', 'removed')),
  accepted_offer_id uuid,
  expires_at timestamptz not null default (now() + interval '30 days'),
  search_text text generated always as (public.norm_text(title || ' ' || coalesce(brand, '') || ' ' || coalesce(reference, ''))) stored,
  title_words text[] generated always as (public.title_tokens(title || ' ' || coalesce(brand, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.requests.budget_cents is 'Budget maximum de l''acheteur, en centimes d''euro.';
comment on column public.requests.lat is 'Centre de la commune (position approximative, jamais l''adresse).';

create index requests_open_idx on public.requests (status, expires_at desc, created_at desc);
create index requests_category_idx on public.requests (category, status);
create index requests_ref_idx on public.requests (reference_norm) where reference_norm is not null;
create index requests_geo_idx on public.requests (lat, lon);
create index requests_search_trgm on public.requests using gin (search_text extensions.gin_trgm_ops);
create index requests_words_idx on public.requests using gin (title_words);
create index requests_buyer_idx on public.requests (buyer_id, created_at desc);

-- ────────────────────────────────────────────────────────────────────
--  Objets des membres : placard privé et objets proposés
--  Strictement privés : jamais visibles par les autres membres.
-- ────────────────────────────────────────────────────────────────────

create table public.items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  category public.category,
  title text not null check (char_length(btrim(title)) between 2 and 90),
  brand text check (brand is null or char_length(brand) <= 60),
  reference text check (reference is null or char_length(reference) <= 60),
  reference_norm text generated always as (public.normalize_ref(reference)) stored,
  ref_candidates text[] generated always as (
    public.ref_candidates(title || ' ' || coalesce(reference, '') || ' ' || coalesce(brand, ''))
  ) stored,
  title_words text[] generated always as (public.title_tokens(title || ' ' || coalesce(brand, ''))) stored,
  attributes jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  condition public.item_condition,
  description text check (description is null or char_length(description) <= 1200),
  -- Prix minimum confidentiel : seul le propriétaire le voit.
  min_price_cents integer check (min_price_cents is null or min_price_cents between 0 and 5000000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 8),
  commune_insee text references public.communes (insee),
  commune_name text,
  lat double precision,
  lon double precision,
  in_closet boolean not null default false,
  alerts_enabled boolean not null default true,
  status text not null default 'available' check (status in ('available', 'reserved', 'sold', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index items_owner_idx on public.items (owner_id, created_at desc);
create index items_closet_idx on public.items (category, status) where in_closet and alerts_enabled;
create index items_ref_idx on public.items (reference_norm) where reference_norm is not null;
create index items_candidates_idx on public.items using gin (ref_candidates);
create index items_words_idx on public.items using gin (title_words);

-- ────────────────────────────────────────────────────────────────────
--  Offres : un vendeur propose son objet à une demande
-- ────────────────────────────────────────────────────────────────────

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  -- Pas de suppression en cascade : un objet lié à une offre est archivé, jamais effacé.
  item_id uuid not null references public.items (id),
  title text not null check (char_length(btrim(title)) between 2 and 90),
  brand text,
  reference text,
  condition public.item_condition not null,
  price_cents integer not null check (price_cents between 100 and 5000000),
  message text check (message is null or char_length(message) <= 1000),
  -- Réponses du vendeur aux critères de l'acheteur : { "battery": "avec", "waist_cm": 84 }
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 6),
  -- Créneaux facultatifs proposés avec l'offre : [{ "start": "…", "end": "…" }]
  proposed_slots jsonb not null default '[]'::jsonb check (jsonb_typeof(proposed_slots) = 'array' and jsonb_array_length(proposed_slots) <= 3),
  distance_km real,
  match jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'on_hold', 'accepted', 'declined', 'withdrawn', 'cancelled', 'completed')),
  status_reason text,
  client_token uuid not null,
  accepted_at timestamptz,
  decided_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  buyer_confirmed_at timestamptz,
  seller_confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_id, client_token),
  check (buyer_id <> seller_id)
);

-- Garde-fous contre les doubles réservations, même en cas d'appels simultanés.
create unique index offers_one_active_per_seller on public.offers (request_id, seller_id)
  where status in ('pending', 'on_hold', 'accepted');
create unique index offers_one_deal_per_request on public.offers (request_id)
  where status in ('accepted', 'completed');
create unique index offers_one_deal_per_item on public.offers (item_id)
  where status in ('accepted', 'completed');

create index offers_request_idx on public.offers (request_id, status);
create index offers_seller_idx on public.offers (seller_id, created_at desc);
create index offers_buyer_idx on public.offers (buyer_id, created_at desc);
create index offers_item_idx on public.offers (item_id, status);

alter table public.requests
  add constraint requests_accepted_offer_fk foreign key (accepted_offer_id) references public.offers (id) on delete set null;

-- ────────────────────────────────────────────────────────────────────
--  Messagerie privée : une conversation par offre
-- ────────────────────────────────────────────────────────────────────

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null unique references public.offers (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  last_message_at timestamptz not null default now(),
  buyer_last_read_at timestamptz,
  seller_last_read_at timestamptz,
  created_at timestamptz not null default now()
);

create index conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);
create index conversations_seller_idx on public.conversations (seller_id, last_message_at desc);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  proposed_by uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  place text check (place is null or char_length(place) <= 200),
  status text not null default 'proposed' check (status in ('proposed', 'confirmed', 'declined', 'cancelled', 'replaced', 'done')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '12 hours')
);

create unique index appointments_one_confirmed on public.appointments (offer_id) where status = 'confirmed';
create index appointments_offer_idx on public.appointments (offer_id, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'address', 'slot', 'system')),
  body text not null check (char_length(body) between 1 and 2000),
  appointment_id uuid references public.appointments (id) on delete set null,
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

-- ────────────────────────────────────────────────────────────────────
--  Avis liés à une transaction terminée
-- ────────────────────────────────────────────────────────────────────

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 600),
  created_at timestamptz not null default now(),
  unique (offer_id, author_id),
  check (author_id <> target_id)
);

create index reviews_target_idx on public.reviews (target_id, created_at desc);

-- ────────────────────────────────────────────────────────────────────
--  Notifications (doublons regroupés : une ligne non lue par sujet)
-- ────────────────────────────────────────────────────────────────────

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('offer_received', 'offer_update', 'message', 'appointment', 'closet_match', 'review', 'moderation')),
  group_key text not null,
  title text not null,
  body text,
  link text,
  count integer not null default 1,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index notifications_unread_group on public.notifications (user_id, group_key) where read_at is null;
create index notifications_user_idx on public.notifications (user_id, updated_at desc);

-- ────────────────────────────────────────────────────────────────────
--  Correspondances entre le placard et les demandes (privées)
-- ────────────────────────────────────────────────────────────────────

create table public.closet_matches (
  item_id uuid not null references public.items (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  score real not null default 0,
  distance_km real,
  evaluation jsonb not null default '{}'::jsonb,
  notified_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (item_id, request_id)
);

create index closet_matches_owner_idx on public.closet_matches (owner_id, created_at desc);
create index closet_matches_request_idx on public.closet_matches (request_id);

-- ────────────────────────────────────────────────────────────────────
--  Blocages et signalements
-- ────────────────────────────────────────────────────────────────────

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null check (target_type in ('request', 'offer', 'message', 'profile')),
  target_id uuid not null,
  target_user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('arnaque', 'contenu_inapproprie', 'objet_interdit', 'harcelement', 'faux_profil', 'autre')),
  details text check (details is null or char_length(details) <= 1000),
  snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution text,
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index reports_status_idx on public.reports (status, created_at desc);
create unique index reports_one_open_per_reporter on public.reports (reporter_id, target_type, target_id) where status = 'open';

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks k
    where (k.blocker_id = a and k.blocked_id = b) or (k.blocker_id = b and k.blocked_id = a)
  )
$$;
