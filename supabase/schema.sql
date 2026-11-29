-- Mavis' Miniatures - Supabase Schema, Contributor Approval & Storage Setup (Idempotent)
-- Run this script in your Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Contributor Profiles Table (Admin-Approved Access)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  email text,
  approved boolean not null default false,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Security-definer helpers prevent recursive RLS lookups on public.profiles
create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and approved = true
  );
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_admin = true
  );
$$;

-- Automatically create a profile row on sign-up.
-- The very first user in public.profiles is promoted to approved admin automatically;
-- all subsequent sign-ups start with approved = false until an admin grants access.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  derived_username text;
  is_first_user boolean;
begin
  derived_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adventurer'
  );

  select not exists (select 1 from public.profiles) into is_first_user;

  insert into public.profiles (id, username, email, approved, is_admin)
  values (new.id, derived_username, new.email, is_first_user, is_first_user)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Backfill any existing auth.users rows created before this schema update
insert into public.profiles (id, username, email, approved, is_admin)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Adventurer'
  ),
  u.email,
  false,
  false
from auth.users u
on conflict (id) do nothing;

-- Helper: to manually promote a user to approved admin in SQL Editor, run:
-- update public.profiles set approved = true, is_admin = true where email = 'mavis@mavis.local';

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile or admins view all" on public.profiles;
create policy "Users can view own profile or admins view all"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id or public.is_admin_user());

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
  on public.profiles
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- 2. Miniatures Table
create table if not exists public.miniatures (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner text not null,
  creature_type text,
  size text,
  subtitle text,
  quantity integer not null default 1 check (quantity >= 1),
  tags text[] not null default '{}',
  notes text,
  image_url text not null,
  image_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_miniatures_owner on public.miniatures (owner);
create index if not exists idx_miniatures_tags on public.miniatures using gin (tags);
create index if not exists idx_miniatures_creature_type on public.miniatures (creature_type);

-- Keep updated_at current on every update
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_miniatures_updated_at on public.miniatures;
create trigger trg_miniatures_updated_at
  before update on public.miniatures
  for each row
  execute function public.set_updated_at();

-- Row Level Security (RLS) on public.miniatures
alter table public.miniatures enable row level security;

drop policy if exists "Public can view miniatures" on public.miniatures;
create policy "Public can view miniatures"
  on public.miniatures
  for select
  using (true);

drop policy if exists "Authenticated users can add miniatures" on public.miniatures;
drop policy if exists "Approved users can add miniatures" on public.miniatures;
create policy "Approved users can add miniatures"
  on public.miniatures
  for insert
  with check (public.is_approved_user());

drop policy if exists "Authenticated users can update miniatures" on public.miniatures;
drop policy if exists "Approved users can update miniatures" on public.miniatures;
create policy "Approved users can update miniatures"
  on public.miniatures
  for update
  using (public.is_approved_user())
  with check (public.is_approved_user());

drop policy if exists "Authenticated users can delete miniatures" on public.miniatures;
drop policy if exists "Approved users can delete miniatures" on public.miniatures;
create policy "Approved users can delete miniatures"
  on public.miniatures
  for delete
  using (public.is_approved_user());

-- Optional stricter alternative (only creator or admin can edit/delete):
-- Replace the UPDATE and DELETE policies above with:
--   using (public.is_approved_user() and (auth.uid() = created_by or public.is_admin_user()))
--   with check (public.is_approved_user() and (auth.uid() = created_by or public.is_admin_user()))

-- 3. Public Storage Bucket for Uploaded Miniature Photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'miniature-images',
  'miniature-images',
  true,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "Public can view miniature images" on storage.objects;
create policy "Public can view miniature images"
  on storage.objects
  for select
  using (bucket_id = 'miniature-images');

drop policy if exists "Authenticated users can upload miniature images" on storage.objects;
drop policy if exists "Approved users can upload miniature images" on storage.objects;
create policy "Approved users can upload miniature images"
  on storage.objects
  for insert
  with check (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
  );

drop policy if exists "Authenticated users can update miniature images" on storage.objects;
drop policy if exists "Approved users can update miniature images" on storage.objects;
create policy "Approved users can update miniature images"
  on storage.objects
  for update
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
  );

drop policy if exists "Authenticated users can delete miniature images" on storage.objects;
drop policy if exists "Approved users can delete miniature images" on storage.objects;
create policy "Approved users can delete miniature images"
  on storage.objects
  for delete
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
  );

-- 4. Explicit Role Grants & Schema Cache Reload
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.miniatures to anon, authenticated;
grant insert, update, delete on public.miniatures to authenticated;
grant execute on function public.is_approved_user(), public.is_admin_user() to anon, authenticated;

notify pgrst, 'reload schema';
