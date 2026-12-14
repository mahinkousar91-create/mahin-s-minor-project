-- =====================================================================
-- EcoSort AI – database schema, Row Level Security and Storage policies
-- Run once in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent).
--
-- PREREQUISITE: Authentication -> Sign In / Providers -> enable
--               "Allow anonymous sign-ins". Citizens use an anonymous
--               session so each browser can read ONLY its own reports.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       text not null default 'citizen'
             check (role in ('citizen', 'municipal_officer', 'recycling_partner')),
  created_at timestamptz not null default now()
);

create table if not exists public.waste_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  category    text not null default 'Waste issue',
  description text not null,
  location    text not null,
  -- NOTE: despite the name, this stores the Storage OBJECT PATH
  -- (e.g. "<user_id>/<uuid>.jpg"), never a public URL. Kept as image_url
  -- for compatibility with the original code.
  image_url   text,
  status      text not null default 'Pending',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Upgrade path if the table already existed from an earlier version
alter table public.waste_reports add column if not exists user_id    uuid default auth.uid() references auth.users(id) on delete set null;
alter table public.waste_reports add column if not exists updated_at timestamptz not null default now();
alter table public.waste_reports alter column user_id set default auth.uid();

-- Normalise old status values, then enforce the allowed set
update public.waste_reports set status = 'Pending'
  where status not in ('Pending', 'In Progress', 'Resolved');
alter table public.waste_reports drop constraint if exists waste_reports_status_check;
alter table public.waste_reports add constraint waste_reports_status_check
  check (status in ('Pending', 'In Progress', 'Resolved'));

alter table public.waste_reports drop constraint if exists waste_reports_len_check;
alter table public.waste_reports add constraint waste_reports_len_check
  check (char_length(description) between 3 and 1000 and char_length(location) between 2 and 300);

create index if not exists waste_reports_user_idx    on public.waste_reports (user_id, created_at desc);
create index if not exists waste_reports_created_idx on public.waste_reports (created_at desc);

-- keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists waste_reports_touch on public.waste_reports;
create trigger waste_reports_touch before update on public.waste_reports
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 2. Role helper (SECURITY DEFINER so RLS on profiles cannot recurse)
-- ---------------------------------------------------------------------
create or replace function public.is_officer()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'municipal_officer'
  );
$$;
revoke all on function public.is_officer() from public;
grant execute on function public.is_officer() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.waste_reports enable row level security;

-- Remove ANY older (possibly over-permissive) policies on these tables
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('profiles', 'waste_reports')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- profiles: a user may read ONLY their own row. Nobody can write roles
-- through the API (officers are created by an admin in the SQL editor).
create policy "profiles_read_own" on public.profiles
  for select to authenticated using (id = auth.uid());

-- waste_reports
create policy "reports_insert_own" on public.waste_reports
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'Pending');

create policy "reports_select_own_or_officer" on public.waste_reports
  for select to authenticated
  using (user_id = auth.uid() or public.is_officer());

create policy "reports_update_officer" on public.waste_reports
  for update to authenticated
  using (public.is_officer()) with check (public.is_officer());

-- Table privileges (RLS above still filters every row).
-- Officers may change ONLY the status column.
revoke all on public.waste_reports from anon, authenticated;
revoke all on public.profiles      from anon, authenticated;
grant select, insert        on public.waste_reports to authenticated;
grant update (status)       on public.waste_reports to authenticated;
grant select                on public.profiles      to authenticated;

-- ---------------------------------------------------------------------
-- 4. Realtime (citizens see status changes live; RLS still applies)
-- ---------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.waste_reports;
exception when duplicate_object then null;
         when undefined_object then null;
end $$;

-- ---------------------------------------------------------------------
-- 5. Storage: private bucket, 5 MB limit, images only
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('waste-images', 'waste-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Drop older policies that reference this bucket
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') ilike '%waste-images%' or coalesce(with_check, '') ilike '%waste-images%')
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Users upload only into their own folder: "<auth.uid()>/<file>"
create policy "waste_images_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'waste-images'
              and (storage.foldername(name))[1] = auth.uid()::text);

-- Users read their own files; officers read all (via signed URLs)
create policy "waste_images_select_own_or_officer" on storage.objects
  for select to authenticated
  using (bucket_id = 'waste-images'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_officer()));

-- Users may delete their own upload (used to clean up if the DB insert fails)
create policy "waste_images_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'waste-images'
         and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 6. Creating a Municipal Officer (do this AFTER the SQL above)
--   a) Dashboard -> Authentication -> Users -> Add user (email + password,
--      tick "Auto Confirm User").
--   b) Run, with that user's email:
--
--   insert into public.profiles (id, role)
--   select id, 'municipal_officer' from auth.users where email = 'officer@example.com'
--   on conflict (id) do update set role = 'municipal_officer';
-- ---------------------------------------------------------------------
