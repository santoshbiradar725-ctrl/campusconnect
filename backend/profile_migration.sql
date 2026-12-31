-- CampusConnect student profile fields and public anonymous profile images.
-- This app has no authenticated identity, so these objects are not private.

alter table public.users
  add column if not exists name text,
  add column if not exists student_id text,
  add column if not exists department text,
  add column if not exists college_name text,
  add column if not exists phone text,
  add column if not exists bio text,
  add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-images',
  'profile-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read CampusConnect profile images" on storage.objects;
create policy "Public can read CampusConnect profile images"
on storage.objects for select to anon, authenticated
using (bucket_id = 'profile-images');

drop policy if exists "Public can upload CampusConnect profile images" on storage.objects;
create policy "Public can upload CampusConnect profile images"
on storage.objects for insert to anon, authenticated
with check (
  bucket_id = 'profile-images'
  and (storage.foldername(name))[1] = 'profiles'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);

notify pgrst, 'reload schema';
