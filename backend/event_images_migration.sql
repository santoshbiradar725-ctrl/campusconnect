-- Add event discovery metadata and a public, size-limited image bucket.
-- Uploads are anonymous because this demo has no sign-in system. Do not use
-- this policy as authorization for a public production application.
alter table public.events add column if not exists category text;
alter table public.events add column if not exists image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-images',
  'event-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

drop policy if exists "CampusConnect event images are publicly readable" on storage.objects;
create policy "CampusConnect event images are publicly readable"
on storage.objects for select to anon
using (bucket_id = 'event-images');

drop policy if exists "CampusConnect demo can upload event images" on storage.objects;
create policy "CampusConnect demo can upload event images"
on storage.objects for insert to anon
with check (bucket_id = 'event-images' and name like 'events/%');

notify pgrst, 'reload schema';
