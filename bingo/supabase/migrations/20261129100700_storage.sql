-- ════════════════════════════════════════════════════════════════════
--  Bingo — stockage des photos
--  request-photos : photos de référence des demandes (publiques, comme les demandes).
--  item-photos    : photos du placard (privées, propriétaire uniquement).
--  offer-photos   : photos jointes à une offre (privées : vendeur et acheteur concerné).
--  Chaque fichier est rangé dans un dossier au nom de son propriétaire : <uuid>/<fichier>.
-- ════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('request-photos', 'request-photos', true, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('item-photos', 'item-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('offer-photos', 'offer-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Photos de référence (bucket public : lecture par URL publique, écriture par le propriétaire).
create policy "Photos de référence : envoi par le propriétaire" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'request-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Photos de référence : suppression par le propriétaire" on storage.objects
  for delete to authenticated
  using (bucket_id = 'request-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Photos du placard : strictement privées.
create policy "Photos du placard : lecture par le propriétaire" on storage.objects
  for select to authenticated
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Photos du placard : envoi par le propriétaire" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Photos du placard : suppression par le propriétaire" on storage.objects
  for delete to authenticated
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Photos d'offre : le vendeur, et l'acheteur de la demande concernée.
create policy "Photos d'offre : envoi par le vendeur" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'offer-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Photos d'offre : lecture par les participants" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'offer-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.offers o
        where o.buyer_id = (select auth.uid()) and storage.objects.name = any (o.photo_paths)
      )
    )
  );
create policy "Photos d'offre : suppression par le vendeur" on storage.objects
  for delete to authenticated
  using (bucket_id = 'offer-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
