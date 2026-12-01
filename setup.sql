-- EcoSort AI database setup / migration
-- Run in Supabase Dashboard > SQL Editor > New query.

create extension if not exists pgcrypto;

create table if not exists public.waste_reports (
  id uuid primary key default gen_random_uuid(),
  category text default 'Waste issue',
  description text not null,
  location text not null,
  image_url text,
  status text not null default 'Pending',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'citizen'
    check (role in ('citizen', 'municipal_officer', 'recycling_partner')),
  created_at timestamptz not null default now()
);

alter table public.waste_reports enable row level security;
alter table public.profiles enable row level security;

grant insert on public.waste_reports to anon;
grant select, update on public.waste_reports to authenticated;
grant select on public.profiles to authenticated;

-- Public visitors can submit a report, but cannot read citizen reports.
drop policy if exists "Allow public waste reports" on public.waste_reports;
create policy "Allow public waste reports"
on public.waste_reports for insert to anon, authenticated
with check (true);

-- Each signed-in user can read only their own role profile.
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
on public.profiles for select to authenticated
using (auth.uid() = id);

-- Only users whose profile role is municipal_officer can view/update reports.
drop policy if exists "Officers can view waste reports" on public.waste_reports;
create policy "Officers can view waste reports"
on public.waste_reports for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'municipal_officer'));

drop policy if exists "Officers can update waste reports" on public.waste_reports;
create policy "Officers can update waste reports"
on public.waste_reports for update to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'municipal_officer'))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'municipal_officer'));

-- Storage bucket is private. Citizens can upload; only officers can read via signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('waste-images', 'waste-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Allow public image uploads" on storage.objects;
create policy "Allow public image uploads"
on storage.objects for insert to anon, authenticated
with check (bucket_id = 'waste-images');

drop policy if exists "Officers can view waste images" on storage.objects;
create policy "Officers can view waste images"
on storage.objects for select to authenticated
using (bucket_id = 'waste-images' and exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'municipal_officer'
));

-- IMPORTANT: After creating the officer in Authentication > Users, run this
-- separately after replacing the placeholder with that user's Auth UID:
-- insert into public.profiles (id, role)
-- values ('PASTE_AUTH_USER_UID_HERE', 'municipal_officer')
-- on conflict (id) do update set role = 'municipal_officer';
