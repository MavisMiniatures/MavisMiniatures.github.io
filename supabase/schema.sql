-- Mavis' Miniatures - Supabase Schema, Contributor Approval & Storage Setup (Idempotent)
-- Reference snapshot of the initial schema. Ongoing schema changes are tracked as
-- timestamped migrations under `supabase/migrations/` and auto-deployed to Supabase
-- by GitHub Actions on push to `master` (see `SETUP.md` Step 6).

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_real_email(raw_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    coalesce(btrim(raw_email), '') <> ''
    and position('@' in btrim(raw_email)) > 1
    and lower(btrim(raw_email)) !~ '@mavis\.local$';
$$;

revoke execute on function private.is_real_email(text) from public, anon, authenticated;

-- 1. Contributor Profiles Table (Admin-Approved Access)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  email text,
  email_confirmed_at timestamptz,
  pending_email text,
  notify_borrow_requests boolean not null default true,
  notify_admin_approvals boolean not null default true,
  approved boolean not null default false,
  is_admin boolean not null default false,
  location_country text,
  location_region text,
  location_city text,
  pickup_hubs text,
  exchange_preferences text[] not null default '{}',
  bio text,
  favorite_systems text[] not null default '{}',
  specialties text[] not null default '{}',
  badges text[] not null default '{}',
  avatar_url text,
  avatar_path text,
  avatar_miniature_id uuid,
  avatar_frame text not null default 'none',
  profile_backdrop text not null default 'parchment_classic',
  profile_theme text not null default 'crimson',
  profile_title text,
  featured_miniature_ids uuid[] not null default '{}',
  featured_badge text,
  role text not null default 'contributor',
  is_blocked boolean not null default false,
  blocked_at timestamptz,
  blocked_by uuid references auth.users(id) on delete set null,
  blocked_reason text,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists email_confirmed_at timestamptz,
  add column if not exists pending_email text,
  add column if not exists notify_borrow_requests boolean not null default true,
  add column if not exists notify_admin_approvals boolean not null default true,
  add column if not exists location_country text,
  add column if not exists location_region text,
  add column if not exists location_city text,
  add column if not exists pickup_hubs text,
  add column if not exists exchange_preferences text[] not null default '{}',
  add column if not exists bio text,
  add column if not exists favorite_systems text[] not null default '{}',
  add column if not exists specialties text[] not null default '{}',
  add column if not exists badges text[] not null default '{}',
  add column if not exists avatar_url text,
  add column if not exists avatar_path text,
  add column if not exists avatar_miniature_id uuid,
  add column if not exists avatar_frame text not null default 'none',
  add column if not exists profile_backdrop text not null default 'parchment_classic',
  add column if not exists profile_theme text not null default 'crimson',
  add column if not exists profile_title text,
  add column if not exists featured_miniature_ids uuid[] not null default '{}',
  add column if not exists featured_badge text,
  add column if not exists role text not null default 'contributor',
  add column if not exists is_blocked boolean not null default false,
  add column if not exists blocked_at timestamptz,
  add column if not exists blocked_by uuid references auth.users(id) on delete set null,
  add column if not exists blocked_reason text;

alter table public.profiles
  drop constraint if exists profiles_avatar_frame_check,
  drop constraint if exists profiles_profile_backdrop_check,
  drop constraint if exists profiles_profile_theme_check,
  drop constraint if exists profiles_profile_title_check,
  drop constraint if exists profiles_featured_badge_len,
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_avatar_frame_check check (
    avatar_frame ~ '^[a-z0-9_]{1,64}$'
  ),
  add constraint profiles_profile_backdrop_check check (
    profile_backdrop ~ '^[a-z0-9_]{1,64}$'
  ),
  add constraint profiles_profile_theme_check check (
    profile_theme ~ '^[a-z0-9_]{1,64}$'
  ),
  add constraint profiles_profile_title_check check (
    profile_title is null or profile_title ~ '^[a-z0-9_]{1,64}$'
  ),
  add constraint profiles_featured_badge_len check (
    featured_badge is null or length(btrim(featured_badge)) between 1 and 64
  ),
  add constraint profiles_role_check check (role in ('contributor', 'community_admin', 'admin'));

update public.profiles
set role = 'admin'
where is_admin = true
  and role <> 'admin';

alter table public.profiles
  drop constraint if exists profiles_contact_email_format;

alter table public.profiles
  drop column if exists contact_email;

alter table public.profiles
  drop constraint if exists profiles_pending_email_format;

alter table public.profiles
  add constraint profiles_pending_email_format
  check (
    pending_email is null
    or (
      length(pending_email) <= 254
      and pending_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  );

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(btrim(username)));

create index if not exists idx_profiles_approved_created_at
  on public.profiles (approved, created_at desc);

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
    where id = (select auth.uid())
      and approved = true
      and is_blocked = false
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
    where id = (select auth.uid())
      and (is_admin = true or role = 'admin')
      and is_blocked = false
  );
$$;

create or replace function public.is_community_admin_or_above()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and (is_admin = true or role in ('community_admin', 'admin'))
      and is_blocked = false
  );
$$;

create or replace function public.can_manage_miniature(
  mini_created_by uuid,
  mini_owner text,
  mini_owner_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and approved = true
      and (
        is_admin = true
        or (mini_owner_id is not null and mini_owner_id = (select auth.uid()))
        or (mini_created_by is not null and mini_created_by = (select auth.uid()))
        or (
          mini_owner_id is null
          and mini_owner is not null
          and lower(trim(username)) = lower(trim(mini_owner))
        )
      )
  );
$$;

create or replace function public.can_manage_miniature(mini_created_by uuid, mini_owner text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_manage_miniature(mini_created_by, mini_owner, null::uuid);
$$;

-- Automatically create a profile row on sign-up.
-- The very first user in public.profiles is promoted to approved admin automatically;
-- all subsequent sign-ups start with approved = false until an admin grants access.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived_username text;
  is_first_user boolean;
  v_real_email boolean;
  v_confirmed_at timestamptz;
  v_pending_email text;
begin
  derived_username := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adventurer'
  );

  v_real_email := private.is_real_email(new.email);
  v_confirmed_at := case when v_real_email then new.email_confirmed_at else null end;

  v_pending_email := case
    when private.is_real_email(new.email_change)
      and lower(btrim(new.email_change)) is distinct from lower(btrim(coalesce(new.email, '')))
    then lower(btrim(new.email_change))
    else null
  end;

  select not exists (select 1 from public.profiles) into is_first_user;

  insert into public.profiles (
    id,
    username,
    email,
    email_confirmed_at,
    pending_email,
    approved,
    is_admin
  )
  values (
    new.id,
    derived_username,
    new.email,
    v_confirmed_at,
    v_pending_email,
    is_first_user,
    is_first_user
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

create or replace function private.sync_profile_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_real_email boolean := private.is_real_email(new.email);
  v_confirmed_at timestamptz := case when v_real_email then new.email_confirmed_at else null end;
  v_pending_email text := case
    when private.is_real_email(new.email_change)
      and lower(btrim(new.email_change)) is distinct from lower(btrim(coalesce(new.email, '')))
    then lower(btrim(new.email_change))
    else null
  end;
begin
  update public.profiles
  set
    email = new.email,
    email_confirmed_at = v_confirmed_at,
    pending_email = v_pending_email
  where id = new.id;

  return new;
end;
$$;

revoke execute on function private.sync_profile_auth_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_synced on auth.users;
create trigger on_auth_user_email_synced
  after update of email, email_confirmed_at, email_change on auth.users
  for each row
  execute function private.sync_profile_auth_email();

-- Backfill any existing auth.users rows created before this schema update
insert into public.profiles (id, username, email, email_confirmed_at, pending_email, approved, is_admin)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Adventurer'
  ),
  u.email,
  case when private.is_real_email(u.email) then u.email_confirmed_at else null end,
  case
    when private.is_real_email(u.email_change)
      and lower(btrim(u.email_change)) is distinct from lower(btrim(coalesce(u.email, '')))
    then lower(btrim(u.email_change))
    else null
  end,
  false,
  false
from auth.users u
on conflict (id) do nothing;

update public.profiles p
set
  email = u.email,
  email_confirmed_at = case
    when private.is_real_email(u.email) then u.email_confirmed_at
    else null
  end,
  pending_email = case
    when private.is_real_email(u.email_change)
      and lower(btrim(u.email_change)) is distinct from lower(btrim(coalesce(u.email, '')))
    then lower(btrim(u.email_change))
    else null
  end
from auth.users u
where u.id = p.id;

-- Helper: to manually promote a user to approved admin in SQL Editor, run:
-- update public.profiles set approved = true, is_admin = true where email = 'mavis@mavis.local';

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile or admins view all" on public.profiles;
create policy "Users can view own profile or admins view all"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id or public.is_community_admin_or_above());

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
  on public.profiles
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create or replace function public.update_own_username(new_username text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := btrim(coalesce(new_username, ''));
  v_profile public.profiles;
  v_old_username text;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if length(v_clean) < 2 or length(v_clean) > 40 then
    raise exception 'Username must be between 2 and 40 characters.' using errcode = '22023';
  end if;

  if position('@' in v_clean) > 0 then
    raise exception 'Username cannot contain "@".' using errcode = '22023';
  end if;

  if v_clean ~ '[[:cntrl:]]' then
    raise exception 'Username contains invalid control characters.' using errcode = '22023';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  v_old_username := v_profile.username;

  if v_old_username = v_clean then
    return v_profile;
  end if;

  if exists (
    select 1
    from public.profiles
    where id <> v_uid
      and lower(btrim(username)) = lower(v_clean)
  ) then
    raise exception 'That username is already taken.' using errcode = '23505';
  end if;

  update public.profiles
  set username = v_clean
  where id = v_uid
  returning * into v_profile;

  update public.miniatures
  set owner = v_clean
  where lower(btrim(owner)) = lower(btrim(v_old_username));

  update public.loans
  set borrower_name = v_clean
  where borrower_id = v_uid
     or (borrower_id is null and lower(btrim(borrower_name)) = lower(btrim(v_old_username)));

  return v_profile;
end;
$$;

drop function if exists public.update_own_contact_email(text);

create or replace function public.is_username_available(candidate_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    btrim(coalesce(candidate_username, '')) <> ''
    and not exists (
      select 1
      from public.profiles p
      where lower(btrim(p.username)) = lower(btrim(candidate_username))
    );
$$;

create or replace function public.resolve_login_email(login_identifier text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.email
  from public.profiles p
  where lower(btrim(p.username)) = lower(btrim(coalesce(login_identifier, '')))
    and p.email is not null
  limit 1;
$$;

create or replace function public.resolve_password_reset_email(login_identifier text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id text := lower(btrim(coalesce(login_identifier, '')));
  v_profile public.profiles;
begin
  if v_id = '' then
    return jsonb_build_object('eligible', false, 'reason', 'not_found', 'email', null);
  end if;

  select p.*
  into v_profile
  from public.profiles p
  where lower(btrim(p.username)) = v_id
     or (private.is_real_email(p.email) and lower(btrim(p.email)) = v_id)
  order by case when lower(btrim(p.username)) = v_id then 0 else 1 end
  limit 1;

  if not found then
    return jsonb_build_object('eligible', false, 'reason', 'not_found', 'email', null);
  end if;

  if private.is_real_email(v_profile.email) and v_profile.email_confirmed_at is not null then
    return jsonb_build_object(
      'eligible', true,
      'reason', 'ok',
      'email', lower(btrim(v_profile.email))
    );
  end if;

  return jsonb_build_object('eligible', false, 'reason', 'unconfirmed', 'email', null);
end;
$$;

drop function if exists public.update_own_notification_preferences(boolean, boolean, boolean);

create or replace function public.update_own_notification_preferences(
  p_notify_borrow_requests boolean,
  p_notify_admin_approvals boolean default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.profiles
  set
    notify_borrow_requests = coalesce(p_notify_borrow_requests, notify_borrow_requests),
    notify_admin_approvals = case
      when is_admin = true and p_notify_admin_approvals is not null then p_notify_admin_approvals
      else notify_admin_approvals
    end
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

-- 2. Miniatures Table
create table if not exists public.miniatures (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner text not null,
  creature_type text,
  size text,
  system text,
  subtitle text,
  quantity integer not null default 1 check (quantity >= 1),
  lendable boolean not null default true,
  tags text[] not null default '{}',
  notes text,
  image_url text not null,
  image_path text,
  thumbnail_url text,
  thumbnail_path text,
  owner_id uuid references public.profiles(id) on delete set null,
  location_override text,
  is_active boolean not null default true,
  deactivated_at timestamptz,
  deactivated_by uuid references auth.users(id) on delete set null,
  deactivated_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.miniatures
  add column if not exists system text,
  add column if not exists lendable boolean not null default true,
  add column if not exists thumbnail_url text,
  add column if not exists thumbnail_path text,
  add column if not exists owner_id uuid references public.profiles(id) on delete set null,
  add column if not exists location_override text,
  add column if not exists is_active boolean not null default true,
  add column if not exists deactivated_at timestamptz,
  add column if not exists deactivated_by uuid references auth.users(id) on delete set null,
  add column if not exists deactivated_reason text;

create index if not exists idx_miniatures_is_active
  on public.miniatures (is_active);

create index if not exists idx_miniatures_owner_id
  on public.miniatures (owner_id)
  where owner_id is not null;

create index if not exists idx_miniatures_owner on public.miniatures (owner);
create index if not exists idx_miniatures_owner_lower on public.miniatures (lower(btrim(owner)));
create index if not exists idx_miniatures_created_by on public.miniatures (created_by);
create index if not exists idx_miniatures_name on public.miniatures (name);
create index if not exists idx_miniatures_created_at_desc on public.miniatures (created_at desc);
create index if not exists idx_miniatures_tags on public.miniatures using gin (tags);
create index if not exists idx_miniatures_creature_type on public.miniatures (creature_type);
create index if not exists idx_miniatures_system on public.miniatures (system);
create index if not exists idx_miniatures_name_trgm
  on public.miniatures using gin (name gin_trgm_ops);
create index if not exists idx_miniatures_subtitle_trgm
  on public.miniatures using gin (subtitle gin_trgm_ops)
  where subtitle is not null;
create index if not exists idx_miniatures_notes_trgm
  on public.miniatures using gin (notes gin_trgm_ops)
  where notes is not null;
create index if not exists idx_miniatures_fts
  on public.miniatures using gin (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(owner, '') || ' ' ||
      coalesce(creature_type, '') || ' ' ||
      coalesce(size, '') || ' ' ||
      coalesce(system, '') || ' ' ||
      coalesce(subtitle, '') || ' ' ||
      coalesce(notes, '')
    )
  );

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
  using (
    is_active = true
    or public.is_community_admin_or_above()
    or public.can_manage_miniature(created_by, owner, owner_id)
  );

drop policy if exists "Authenticated users can add miniatures" on public.miniatures;
drop policy if exists "Approved users can add miniatures" on public.miniatures;
create policy "Approved users can add miniatures"
  on public.miniatures
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and (public.is_admin_user() or created_by = (select auth.uid()))
  );

drop policy if exists "Authenticated users can update miniatures" on public.miniatures;
drop policy if exists "Approved users can update miniatures" on public.miniatures;
create policy "Approved users can update miniatures"
  on public.miniatures
  for update
  to authenticated
  using (public.can_manage_miniature(created_by, owner, owner_id))
  with check (public.can_manage_miniature(created_by, owner, owner_id));

drop policy if exists "Authenticated users can delete miniatures" on public.miniatures;
drop policy if exists "Approved users can delete miniatures" on public.miniatures;
create policy "Approved users can delete miniatures"
  on public.miniatures
  for delete
  to authenticated
  using (public.can_manage_miniature(created_by, owner, owner_id));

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
  to authenticated
  with check (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Authenticated users can update miniature images" on storage.objects;
drop policy if exists "Approved users can update miniature images" on storage.objects;
create policy "Approved users can update miniature images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Authenticated users can delete miniature images" on storage.objects;
drop policy if exists "Approved users can delete miniature images" on storage.objects;
create policy "Approved users can delete miniature images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  )
  with check (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

drop policy if exists "Users can delete own avatar" on storage.objects;
create policy "Users can delete own avatar"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

-- 4. Roadmap / Planned Improvements Table (Public Read, Admin-Only Write)
create table if not exists public.roadmap_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  done boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_roadmap_items_updated_at on public.roadmap_items;
create trigger trg_roadmap_items_updated_at
  before update on public.roadmap_items
  for each row
  execute function public.set_updated_at();

alter table public.roadmap_items enable row level security;

drop policy if exists "Public can view roadmap items" on public.roadmap_items;
create policy "Public can view roadmap items"
  on public.roadmap_items
  for select
  using (true);

drop policy if exists "Admins can add roadmap items" on public.roadmap_items;
drop policy if exists "Approved contributors can add roadmap items" on public.roadmap_items;
create policy "Approved contributors can add roadmap items"
  on public.roadmap_items
  for insert
  to authenticated
  with check (public.is_approved_user() and done = false);

drop policy if exists "Admins can update roadmap items" on public.roadmap_items;
create policy "Admins can update roadmap items"
  on public.roadmap_items
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "Admins can delete roadmap items" on public.roadmap_items;
create policy "Admins can delete roadmap items"
  on public.roadmap_items
  for delete
  to authenticated
  using (public.is_admin_user());

-- Seed initial roadmap items once if the table is empty
insert into public.roadmap_items (title, description, done, sort_order)
select v.title, v.description, v.done, v.sort_order
from (
  values
    (
      'Borrow Bag & Notifications',
      'Multi-miniature DM borrow bag and optional Discord webhook notifications for loan requests.',
      false,
      1
    ),
    (
      'AI Tag Suggestions',
      'Add a lightweight vision LLM that analyzes uploaded miniature photos and automatically suggests matching tags.',
      false,
      2
    )
) as v(title, description, done, sort_order)
where not exists (select 1 from public.roadmap_items);

-- 5. Miniature Lending / Loans Table
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  borrower_id uuid references auth.users(id) on delete set null,
  borrower_name text not null,
  quantity integer not null default 1 check (quantity >= 1),
  status text not null default 'pending' check (status in ('pending', 'active', 'returned', 'declined', 'cancelled')),
  note text,
  needed_by date,
  request_group_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  returned_at timestamptz
);

alter table public.loans
  add column if not exists request_group_id uuid;

create index if not exists idx_loans_miniature_id on public.loans (miniature_id);
create index if not exists idx_loans_miniature_id_status on public.loans (miniature_id, status);
create index if not exists idx_loans_borrower_id on public.loans (borrower_id);
create index if not exists idx_loans_borrower_id_status on public.loans (borrower_id, status);
create index if not exists idx_loans_status on public.loans (status);
create index if not exists idx_loans_status_updated_at_desc on public.loans (status, updated_at desc);
create index if not exists idx_loans_request_group_id on public.loans (request_group_id) where request_group_id is not null;

drop trigger if exists trg_loans_updated_at on public.loans;
create trigger trg_loans_updated_at
  before update on public.loans
  for each row
  execute function public.set_updated_at();

create or replace function public.can_manage_loan_miniature(target_miniature_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.miniatures m
    where m.id = target_miniature_id
      and public.can_manage_miniature(m.created_by, m.owner, m.owner_id)
  );
$$;

alter table public.loans enable row level security;

drop policy if exists "Public can view active loans; participants and owners view theirs" on public.loans;
drop policy if exists "Borrowers and owners can view their loans" on public.loans;
create policy "Borrowers and owners can view their loans"
  on public.loans
  for select
  to authenticated
  using (
    borrower_id = (select auth.uid())
    or public.can_manage_loan_miniature(miniature_id)
  );

-- 5b. Public Miniature Availability Summary (No Borrower Info)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.miniature_availability (
  miniature_id uuid primary key references public.miniatures(id) on delete cascade,
  borrowed_quantity integer not null check (borrowed_quantity > 0)
);

alter table public.miniature_availability enable row level security;

drop policy if exists "Public can view miniature availability" on public.miniature_availability;
create policy "Public can view miniature availability"
  on public.miniature_availability
  for select
  to anon, authenticated
  using (true);

create or replace function private.refresh_miniature_availability(target_miniature_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  total_borrowed integer;
begin
  if target_miniature_id is null then
    return;
  end if;

  if not exists (
    select 1
    from public.miniatures
    where id = target_miniature_id
  ) then
    delete from public.miniature_availability
    where miniature_id = target_miniature_id;
    return;
  end if;

  select coalesce(sum(quantity), 0)::integer
  into total_borrowed
  from public.loans
  where miniature_id = target_miniature_id
    and status = 'active';

  if total_borrowed > 0 then
    insert into public.miniature_availability (miniature_id, borrowed_quantity)
    values (target_miniature_id, total_borrowed)
    on conflict (miniature_id) do update
      set borrowed_quantity = excluded.borrowed_quantity;
  else
    delete from public.miniature_availability
    where miniature_id = target_miniature_id;
  end if;
end;
$$;

revoke execute on function private.refresh_miniature_availability(uuid) from public, anon, authenticated;

create or replace function private.trg_sync_miniature_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'active' then
      perform private.refresh_miniature_availability(old.miniature_id);
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'active' then
      perform private.refresh_miniature_availability(new.miniature_id);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'active' or new.status = 'active' then
      if old.miniature_id is distinct from new.miniature_id then
        perform private.refresh_miniature_availability(old.miniature_id);
      end if;
      perform private.refresh_miniature_availability(new.miniature_id);
    end if;
    return new;
  end if;

  return null;
end;
$$;

revoke execute on function private.trg_sync_miniature_availability() from public, anon, authenticated;

drop trigger if exists trg_loans_sync_availability on public.loans;
create trigger trg_loans_sync_availability
  after insert or update or delete on public.loans
  for each row
  execute function private.trg_sync_miniature_availability();

create or replace function private.enforce_loan_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_should_check boolean := false;
begin
  if tg_op = 'INSERT' and new.status in ('pending', 'active') then
    v_should_check := true;
  elsif tg_op = 'UPDATE'
    and new.status = 'active'
    and (
      old.status is distinct from 'active'
      or old.quantity is distinct from new.quantity
      or old.miniature_id is distinct from new.miniature_id
    )
  then
    v_should_check := true;
  end if;

  if not v_should_check then
    return new;
  end if;

  if new.quantity is null or new.quantity < 1 then
    raise exception 'Loan quantity must be at least 1.' using errcode = '22023';
  end if;

  select *
  into v_mini
  from public.miniatures
  where id = new.miniature_id
  for update;

  if not found then
    raise exception 'Miniature not found (%).', new.miniature_id using errcode = '22023';
  end if;

  if v_mini.lendable = false then
    raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
  end if;

  select coalesce(sum(l.quantity), 0)::integer
  into v_borrowed
  from public.loans l
  where l.miniature_id = new.miniature_id
    and l.status = 'active'
    and (tg_op <> 'UPDATE' or l.id <> old.id);

  v_available := greatest(0, v_mini.quantity - v_borrowed);
  if new.quantity > v_available then
    raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_loan_availability() from public, anon, authenticated;

drop trigger if exists trg_loans_enforce_availability on public.loans;
create trigger trg_loans_enforce_availability
  before insert or update of miniature_id, quantity, status on public.loans
  for each row
  execute function private.enforce_loan_availability();

delete from public.miniature_availability;
insert into public.miniature_availability (miniature_id, borrowed_quantity)
select miniature_id, sum(quantity)::integer
from public.loans
where status = 'active'
group by miniature_id
having sum(quantity) > 0;

drop policy if exists "Approved users can request loans and owners can log handoffs" on public.loans;
create policy "Approved users can request loans and owners can log handoffs"
  on public.loans
  for insert
  to authenticated
  with check (
    (
      public.is_approved_user()
      and status = 'pending'
      and borrower_id = (select auth.uid())
    )
    or (
      public.can_manage_loan_miniature(miniature_id)
      and status = 'active'
    )
  );

drop policy if exists "Owners and admins can update loans" on public.loans;
create policy "Owners and admins can update loans"
  on public.loans
  for update
  to authenticated
  using (public.can_manage_loan_miniature(miniature_id))
  with check (public.can_manage_loan_miniature(miniature_id));

drop policy if exists "Borrowers can cancel their pending loan requests" on public.loans;
create policy "Borrowers can cancel their pending loan requests"
  on public.loans
  for update
  to authenticated
  using (borrower_id = (select auth.uid()) and status = 'pending')
  with check (borrower_id = (select auth.uid()) and status = 'cancelled');

drop policy if exists "Admins can delete loans" on public.loans;
create policy "Admins can delete loans"
  on public.loans
  for delete
  to authenticated
  using (public.is_admin_user());

-- 6. Notification Queue & Automatic Triggers
create table if not exists public.notification_queue (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'borrow_requested',
      'borrow_approved',
      'borrow_declined',
      'borrow_returned',
      'account_approved',
      'admin_approval_request'
    )
  ),
  subject text not null,
  body_text text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_notification_queue_pending
  on public.notification_queue (created_at asc)
  where status = 'pending';

alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from public, anon, authenticated;

create or replace function private.enqueue_loan_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mini public.miniatures;
  v_owner_profile public.profiles;
  v_borrower_profile public.profiles;
  v_subject text;
  v_body text;
  v_event text;
begin
  select *
  into v_mini
  from public.miniatures
  where id = new.miniature_id;

  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    if new.request_group_id is not null then
      return new;
    end if;

    select p.*
    into v_owner_profile
    from public.profiles p
    where lower(btrim(p.username)) = lower(btrim(coalesce(v_mini.owner, '')))
       or (v_mini.created_by is not null and p.id = v_mini.created_by)
    order by case
      when lower(btrim(p.username)) = lower(btrim(coalesce(v_mini.owner, ''))) then 0
      else 1
    end
    limit 1;

    if found
      and (new.borrower_id is null or v_owner_profile.id <> new.borrower_id)
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      v_subject := format('Borrow request for %s', v_mini.name);
      v_body := format(
        E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
        v_owner_profile.username,
        new.borrower_name,
        v_mini.name,
        new.quantity,
        case when new.needed_by is not null then format(E'\nNeeded by: %s', new.needed_by) else '' end,
        case when nullif(btrim(coalesce(new.note, '')), '') is not null then format(E'\nNote: %s', btrim(new.note)) else '' end
      );

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'loan_id', new.id,
          'miniature_id', new.miniature_id,
          'miniature_name', v_mini.name,
          'owner_name', v_mini.owner,
          'borrower_name', new.borrower_name,
          'quantity', new.quantity,
          'needed_by', new.needed_by,
          'note', nullif(btrim(coalesce(new.note, '')), '')
        )
      );
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.status is distinct from new.status
    and new.status in ('active', 'declined', 'returned')
    and new.borrower_id is not null
  then
    select p.*
    into v_borrower_profile
    from public.profiles p
    where p.id = new.borrower_id;

    if found
      and private.is_real_email(v_borrower_profile.email)
      and v_borrower_profile.email_confirmed_at is not null
      and v_borrower_profile.notify_borrow_requests = true
    then
      if new.status = 'active' then
        v_event := 'borrow_approved';
        v_subject := format('Borrow request approved: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\nYour request to borrow %s (qty: %s) from %s was approved!\n\nView your borrows:\nhttps://mavisminiatures.github.io/?modal=loans&tab=mine\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity,
          v_mini.owner
        );
      elsif new.status = 'declined' then
        v_event := 'borrow_declined';
        v_subject := format('Borrow request declined: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\nYour request to borrow %s (qty: %s) from %s was declined.\n\nBrowse the compendium:\nhttps://mavisminiatures.github.io/\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity,
          v_mini.owner
        );
      else
        v_event := 'borrow_returned';
        v_subject := format('Miniature marked returned: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\n%s (qty: %s) has been marked as returned.\n\nView your borrows:\nhttps://mavisminiatures.github.io/?modal=loans&tab=mine\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_borrower_profile.id,
        v_event,
        v_subject,
        v_body,
        jsonb_build_object(
          'loan_id', new.id,
          'miniature_id', new.miniature_id,
          'miniature_name', v_mini.name,
          'owner_name', v_mini.owner,
          'status', new.status,
          'quantity', new.quantity,
          'needed_by', new.needed_by,
          'note', nullif(btrim(coalesce(new.note, '')), '')
        )
      );
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_loan_notification() from public, anon, authenticated;

drop trigger if exists trg_loans_enqueue_notification on public.loans;
create trigger trg_loans_enqueue_notification
  after insert or update of status on public.loans
  for each row
  execute function private.enqueue_loan_notification();

create or replace function private.enqueue_profile_approval_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.approved = false
    and new.approved = true
    and private.is_real_email(new.email)
    and new.email_confirmed_at is not null
  then
    insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
    values (
      new.id,
      'account_approved',
      'Your Mavis'' Miniatures contributor access is approved!',
      format(
        E'Hi %s,\n\nAn admin approved your Mavis'' Miniatures account. You can now add miniatures and send borrow requests.\n\nOpen the compendium:\nhttps://mavisminiatures.github.io/\n',
        new.username
      ),
      jsonb_build_object('profile_id', new.id)
    );
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_profile_approval_notification() from public, anon, authenticated;

drop trigger if exists trg_profiles_enqueue_approval on public.profiles;
create trigger trg_profiles_enqueue_approval
  after update of approved on public.profiles
  for each row
  execute function private.enqueue_profile_approval_notification();

create or replace function private.enqueue_admin_approval_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approved = false
    and new.is_admin = false
    and private.is_real_email(new.email)
    and new.email_confirmed_at is not null
    and (tg_op = 'INSERT' or old.email_confirmed_at is null)
  then
    insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
    select
      p.id,
      'admin_approval_request',
      format('New contributor awaiting approval: %s', new.username),
      format(
        E'Hi %s,\n\n%s (%s) confirmed their email and is waiting for contributor approval.\n\nReview contributors:\nhttps://mavisminiatures.github.io/?modal=users\n',
        p.username,
        new.username,
        lower(btrim(new.email))
      ),
      jsonb_build_object(
        'applicant_id', new.id,
        'applicant_name', new.username,
        'applicant_email', lower(btrim(new.email))
      )
    from public.profiles p
    where p.is_admin = true
      and p.approved = true
      and p.id <> new.id
      and private.is_real_email(p.email)
      and p.email_confirmed_at is not null
      and p.notify_admin_approvals = true;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_admin_approval_request() from public, anon, authenticated;

drop trigger if exists trg_profiles_enqueue_admin_approval_request on public.profiles;
create trigger trg_profiles_enqueue_admin_approval_request
  after insert or update of email_confirmed_at on public.profiles
  for each row
  execute function private.enqueue_admin_approval_request();

-- Atomic multi-miniature borrow request RPC grouped per owner with one summary email each.
create or replace function public.request_loan_batch(
  p_items jsonb,
  p_needed_by date default null,
  p_note text default null
)
returns setof public.loans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_item jsonb;
  v_mini_id_text text;
  v_mini_id uuid;
  v_qty integer;
  v_requested jsonb := '{}'::jsonb;
  v_existing_qty integer;
  v_item_count integer;
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_owner_key text;
  v_owner_group record;
  v_group_id uuid;
  v_inserted_loan_id uuid;
  v_inserted_ids uuid[] := array[]::uuid[];
  v_owner_profile public.profiles;
  v_items_payload jsonb;
  v_bullets text;
  v_first_name text;
  v_first_qty integer;
  v_group_count integer;
  v_group_total_qty integer;
  v_subject text;
  v_body text;
  v_req_row record;
  v_owner_label text;
  v_first_created_by uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_approved_user() then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid;

  if not found or not v_profile.approved then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Borrow bag items must be a JSON array.' using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 100 then
    raise exception 'Borrow bag must contain between 1 and 100 items.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each borrow bag entry must be an object.' using errcode = '22023';
    end if;

    v_mini_id_text := btrim(coalesce(v_item ->> 'miniature_id', ''));
    begin
      v_mini_id := v_mini_id_text::uuid;
    exception when others then
      raise exception 'Invalid miniature_id in borrow bag.' using errcode = '22023';
    end;

    begin
      v_qty := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception 'Invalid quantity for miniature %.', v_mini_id using errcode = '22023';
    end;

    if v_qty is null or v_qty < 1 then
      raise exception 'Quantity must be at least 1 for miniature %.', v_mini_id using errcode = '22023';
    end if;

    v_existing_qty := coalesce((v_requested ->> v_mini_id::text)::integer, 0);
    v_requested := jsonb_set(
      v_requested,
      array[v_mini_id::text],
      to_jsonb(v_existing_qty + v_qty),
      true
    );
  end loop;

  create temp table if not exists _borrow_bag_stage (
    owner_key text not null,
    owner_label text not null,
    miniature_id uuid not null,
    miniature_name text not null,
    created_by uuid,
    quantity integer not null
  ) on commit drop;
  truncate table _borrow_bag_stage;

  for v_req_row in
    select key, value
    from jsonb_each_text(v_requested)
    order by key::uuid asc
  loop
    v_mini_id := v_req_row.key::uuid;
    v_qty := v_req_row.value::integer;

    select *
    into v_mini
    from public.miniatures
    where id = v_mini_id
    for update;

    if not found then
      raise exception 'Miniature not found (%).', v_mini_id using errcode = '22023';
    end if;

    if v_mini.lendable = false then
      raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
    end if;

    if (
      lower(btrim(coalesce(v_mini.owner, ''))) = lower(btrim(v_profile.username))
      or (not v_profile.is_admin and v_mini.created_by is not null and v_mini.created_by = v_uid)
    ) then
      raise exception 'You cannot request to borrow your own miniature ("%").', v_mini.name using errcode = '42501';
    end if;

    select coalesce(sum(l.quantity), 0)::integer
    into v_borrowed
    from public.loans l
    where l.miniature_id = v_mini.id
      and l.status = 'active';

    v_available := greatest(0, v_mini.quantity - v_borrowed);
    if v_qty > v_available then
      raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
    end if;

    v_owner_label := coalesce(nullif(btrim(v_mini.owner), ''), 'Unknown');
    v_owner_key := lower(v_owner_label);

    insert into _borrow_bag_stage (
      owner_key,
      owner_label,
      miniature_id,
      miniature_name,
      created_by,
      quantity
    )
    values (
      v_owner_key,
      v_owner_label,
      v_mini.id,
      v_mini.name,
      v_mini.created_by,
      v_qty
    );
  end loop;

  for v_owner_group in
    select s.owner_key
    from _borrow_bag_stage s
    group by s.owner_key
    order by s.owner_key asc
  loop
    v_group_id := gen_random_uuid();
    v_owner_label := null;
    v_first_created_by := null;
    v_first_name := null;
    v_first_qty := 1;
    v_group_count := 0;
    v_group_total_qty := 0;
    v_bullets := '';
    v_items_payload := '[]'::jsonb;

    for v_req_row in
      select *
      from _borrow_bag_stage s
      where s.owner_key = v_owner_group.owner_key
      order by lower(s.miniature_name) asc, s.miniature_name asc
    loop
      if v_owner_label is null then
        v_owner_label := v_req_row.owner_label;
        v_first_created_by := v_req_row.created_by;
        v_first_name := v_req_row.miniature_name;
        v_first_qty := v_req_row.quantity;
      end if;

      insert into public.loans (
        miniature_id,
        borrower_id,
        borrower_name,
        quantity,
        status,
        note,
        needed_by,
        request_group_id
      )
      values (
        v_req_row.miniature_id,
        v_uid,
        v_profile.username,
        v_req_row.quantity,
        'pending',
        v_clean_note,
        p_needed_by,
        v_group_id
      )
      returning id into v_inserted_loan_id;

      v_inserted_ids := array_append(v_inserted_ids, v_inserted_loan_id);
      v_group_count := v_group_count + 1;
      v_group_total_qty := v_group_total_qty + v_req_row.quantity;
      v_bullets := v_bullets || format(E'\n- %s (qty: %s)', v_req_row.miniature_name, v_req_row.quantity);
      v_items_payload := v_items_payload || jsonb_build_array(
        jsonb_build_object(
          'miniature_id', v_req_row.miniature_id,
          'miniature_name', v_req_row.miniature_name,
          'quantity', v_req_row.quantity
        )
      );
    end loop;

    select p.*
    into v_owner_profile
    from public.profiles p
    where lower(btrim(p.username)) = v_owner_group.owner_key
       or (v_first_created_by is not null and p.id = v_first_created_by)
    order by case
      when lower(btrim(p.username)) = v_owner_group.owner_key then 0
      else 1
    end
    limit 1;

    if found
      and v_owner_profile.id <> v_uid
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      if v_group_count = 1 then
        v_subject := format('Borrow request for %s', v_first_name);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_first_name,
          v_first_qty,
          case when p_needed_by is not null then format(E'\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      else
        v_subject := format('Borrow request for %s miniatures from %s', v_group_count, v_profile.username);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s miniatures (%s total):%s%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_group_count,
          v_group_total_qty,
          v_bullets,
          case when p_needed_by is not null then format(E'\n\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'request_group_id', v_group_id,
          'miniature_name', v_first_name,
          'quantity', v_first_qty,
          'owner_name', v_owner_label,
          'borrower_name', v_profile.username,
          'needed_by', p_needed_by,
          'note', v_clean_note,
          'item_count', v_group_count,
          'total_quantity', v_group_total_qty,
          'items', v_items_payload
        )
      );
    end if;
  end loop;

  return query
    select *
    from public.loans
    where id = any(v_inserted_ids)
    order by created_at asc, id asc;
end;
$$;

-- Enable Supabase Realtime on lending tables (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'miniature_availability'
    ) then
      alter publication supabase_realtime add table public.miniature_availability;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'loans'
    ) then
      alter publication supabase_realtime add table public.loans;
    end if;
  end if;
end
$$;

-- Private per-user favourites and custom miniature libraries.
create table if not exists public.user_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, miniature_id)
);

create index if not exists idx_user_favourites_miniature_id
  on public.user_favourites (miniature_id);

alter table public.user_favourites enable row level security;

drop policy if exists "Users can view own favourites" on public.user_favourites;
create policy "Users can view own favourites"
  on public.user_favourites
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can add own favourites" on public.user_favourites;
create policy "Users can add own favourites"
  on public.user_favourites
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can remove own favourites" on public.user_favourites;
create policy "Users can remove own favourites"
  on public.user_favourites
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.user_libraries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_libraries
  add column if not exists is_public boolean not null default false;

create index if not exists idx_user_libraries_user_created_at
  on public.user_libraries (user_id, created_at desc);

drop trigger if exists trg_user_libraries_updated_at on public.user_libraries;
create trigger trg_user_libraries_updated_at
  before update on public.user_libraries
  for each row
  execute function public.set_updated_at();

alter table public.user_libraries enable row level security;

drop policy if exists "Users can view own libraries" on public.user_libraries;
create policy "Users can view own libraries"
  on public.user_libraries
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can create own libraries" on public.user_libraries;
create policy "Users can create own libraries"
  on public.user_libraries
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own libraries" on public.user_libraries;
create policy "Users can update own libraries"
  on public.user_libraries
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can delete own libraries" on public.user_libraries;
create policy "Users can delete own libraries"
  on public.user_libraries
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.user_library_items (
  library_id uuid not null references public.user_libraries(id) on delete cascade,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (library_id, miniature_id)
);

create index if not exists idx_user_library_items_miniature_id
  on public.user_library_items (miniature_id);

alter table public.user_library_items enable row level security;

drop policy if exists "Users can view own library items" on public.user_library_items;
create policy "Users can view own library items"
  on public.user_library_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can add items to own libraries" on public.user_library_items;
create policy "Users can add items to own libraries"
  on public.user_library_items
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can remove items from own libraries" on public.user_library_items;
create policy "Users can remove items from own libraries"
  on public.user_library_items
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

create or replace function public.get_shared_library(p_library_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lib public.user_libraries;
  v_owner_name text;
  v_mini_ids uuid[];
begin
  if p_library_id is null then
    return null;
  end if;

  select *
  into v_lib
  from public.user_libraries
  where id = p_library_id
    and is_public = true;

  if not found then
    return null;
  end if;

  select p.username
  into v_owner_name
  from public.profiles p
  where p.id = v_lib.user_id;

  select array_agg(i.miniature_id order by i.added_at asc)
  into v_mini_ids
  from public.user_library_items i
  where i.library_id = v_lib.id;

  return jsonb_build_object(
    'id', v_lib.id,
    'name', v_lib.name,
    'description', v_lib.description,
    'owner_name', coalesce(v_owner_name, ''),
    'is_public', true,
    'miniature_ids', coalesce(v_mini_ids, array[]::uuid[]),
    'updated_at', v_lib.updated_at
  );
end;
$$;

-- 7. Explicit Role Grants & Schema Cache Reload
grant usage on schema public to anon, authenticated;
grant usage on schema public to service_role;
grant select, update on public.profiles to authenticated;
grant select on public.profiles to service_role;
grant select, insert, update, delete on public.notification_queue to service_role;
grant select on public.miniatures to anon, authenticated;
grant insert, update, delete on public.miniatures to authenticated;
revoke all on public.user_favourites from public, anon;
revoke all on public.user_libraries from public, anon;
revoke all on public.user_library_items from public, anon;
grant select, insert, delete on public.user_favourites to authenticated;
grant select, insert, update, delete on public.user_libraries to authenticated;
grant select, insert, delete on public.user_library_items to authenticated;
revoke all on function public.get_shared_library(uuid) from public, anon, authenticated;
grant execute on function public.get_shared_library(uuid) to anon, authenticated;

create or replace function private.sync_miniature_owner_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_matched_id uuid;
begin
  if tg_op = 'INSERT' and new.owner_id is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.owner is not distinct from new.owner then
    return new;
  end if;

  select p.id
  into v_matched_id
  from public.profiles p
  where lower(btrim(p.username)) = lower(btrim(coalesce(new.owner, '')))
  limit 1;

  new.owner_id := v_matched_id;
  return new;
end;
$$;

revoke execute on function private.sync_miniature_owner_id() from public, anon, authenticated;

drop trigger if exists trg_miniatures_sync_owner_id on public.miniatures;
create trigger trg_miniatures_sync_owner_id
  before insert or update of owner, owner_id on public.miniatures
  for each row
  execute function private.sync_miniature_owner_id();

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_avatar_miniature_id_fkey'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_avatar_miniature_id_fkey
      foreign key (avatar_miniature_id) references public.miniatures(id) on delete set null;
  end if;
end $$;

create or replace function public.update_own_profile_decorations(
  p_avatar_miniature_id uuid default null,
  p_avatar_frame text default 'none',
  p_profile_backdrop text default 'parchment_classic',
  p_profile_theme text default 'crimson',
  p_profile_title text default null,
  p_featured_miniature_ids uuid[] default '{}',
  p_featured_badge text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_frame text := coalesce(nullif(btrim(p_avatar_frame), ''), 'none');
  v_backdrop text := coalesce(nullif(btrim(p_profile_backdrop), ''), 'parchment_classic');
  v_theme text := coalesce(nullif(btrim(p_profile_theme), ''), 'crimson');
  v_title text := nullif(btrim(coalesce(p_profile_title, '')), '');
  v_badge text := nullif(btrim(coalesce(p_featured_badge, '')), '');
  v_featured uuid[];
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_frame !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid avatar frame.' using errcode = '22023';
  end if;

  if v_backdrop !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile backdrop.' using errcode = '22023';
  end if;

  if v_theme !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile theme.' using errcode = '22023';
  end if;

  if v_title is not null and v_title !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile title.' using errcode = '22023';
  end if;

  if v_badge is not null and length(v_badge) > 64 then
    raise exception 'Featured badge ID is too long.' using errcode = '22023';
  end if;

  select coalesce(array_agg(sub.id), '{}')
  into v_featured
  from (
    select distinct unnest(coalesce(p_featured_miniature_ids, '{}')) as id
    limit 3
  ) sub
  where sub.id is not null;

  update public.profiles
  set
    avatar_miniature_id = p_avatar_miniature_id,
    avatar_frame = v_frame,
    profile_backdrop = v_backdrop,
    profile_theme = v_theme,
    profile_title = v_title,
    featured_miniature_ids = v_featured,
    featured_badge = v_badge
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_profile_decorations(uuid, text, text, text, text, uuid[], text) from public, anon, authenticated;
grant execute on function public.update_own_profile_decorations(uuid, text, text, text, text, uuid[], text) to authenticated;

create or replace function public.update_own_avatar(
  p_avatar_url text default null,
  p_avatar_path text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_url text := nullif(btrim(coalesce(p_avatar_url, '')), '');
  v_path text := nullif(btrim(coalesce(p_avatar_path, '')), '');
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_url is not null and (length(v_url) > 1000 or v_url !~* '^https?://') then
    raise exception 'Invalid avatar URL.' using errcode = '22023';
  end if;

  if v_path is not null and (length(v_path) > 300 or left(v_path, length(v_uid::text) + 8) <> (v_uid::text || '/avatar/')) then
    raise exception 'Invalid avatar storage path.' using errcode = '22023';
  end if;

  update public.profiles
  set
    avatar_url = v_url,
    avatar_path = v_path,
    avatar_miniature_id = case when v_url is not null then null else avatar_miniature_id end
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_avatar(text, text) from public, anon, authenticated;
grant execute on function public.update_own_avatar(text, text) to authenticated;

do $$
begin
  if to_regclass('public.feedback_submissions') is not null then
    drop policy if exists "Users see own feedback and admins see all" on public.feedback_submissions;
    create policy "Users see own feedback and admins see all"
      on public.feedback_submissions
      for select
      to authenticated
      using (
        user_id = (select auth.uid())
        or public.is_community_admin_or_above()
      );

    drop policy if exists "Admins can update feedback submissions" on public.feedback_submissions;
    create policy "Admins can update feedback submissions"
      on public.feedback_submissions
      for update
      to authenticated
      using (public.is_community_admin_or_above())
      with check (public.is_community_admin_or_above());
  end if;
end $$;

create or replace function public.moderate_user_account(
  p_profile_id uuid,
  p_approved boolean default null,
  p_is_blocked boolean default null,
  p_blocked_reason text default null,
  p_role text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_super boolean := public.is_admin_user();
  v_is_mod boolean := public.is_community_admin_or_above();
  v_target public.profiles;
  v_clean_reason text := nullif(btrim(coalesce(p_blocked_reason, '')), '');
begin
  if v_uid is null or not v_is_mod then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_profile_id = v_uid then
    raise exception 'You cannot moderate your own account.' using errcode = '22023';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  if (v_target.is_admin or v_target.role = 'admin') and not v_is_super then
    raise exception 'Community Admins cannot modify Super Admins.' using errcode = '42501';
  end if;

  if p_role is not null then
    if not v_is_super then
      raise exception 'Only Super Admins can change user roles.' using errcode = '42501';
    end if;
    if p_role not in ('contributor', 'community_admin', 'admin') then
      raise exception 'Invalid role value.' using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set
    approved = coalesce(p_approved, approved),
    role = coalesce(p_role, role),
    is_admin = case
      when p_role is not null then (p_role = 'admin')
      else is_admin
    end,
    is_blocked = coalesce(p_is_blocked, is_blocked),
    blocked_at = case
      when p_is_blocked = true then now()
      when p_is_blocked = false then null
      else blocked_at
    end,
    blocked_by = case
      when p_is_blocked = true then v_uid
      when p_is_blocked = false then null
      else blocked_by
    end,
    blocked_reason = case
      when p_is_blocked = true then v_clean_reason
      when p_is_blocked = false then null
      else blocked_reason
    end
  where id = p_profile_id
  returning * into v_target;

  return v_target;
end;
$$;

revoke all on function public.moderate_user_account(uuid, boolean, boolean, text, text) from public, anon, authenticated;
grant execute on function public.moderate_user_account(uuid, boolean, boolean, text, text) to authenticated;

create or replace function public.set_miniature_active(
  p_miniature_id uuid,
  p_is_active boolean,
  p_reason text default null
)
returns public.miniatures
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_mini public.miniatures;
begin
  if v_uid is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  update public.miniatures
  set
    is_active = coalesce(p_is_active, is_active),
    deactivated_at = case when p_is_active = false then now() else null end,
    deactivated_by = case when p_is_active = false then v_uid else null end,
    deactivated_reason = case when p_is_active = false then v_clean_reason else null end
  where id = p_miniature_id
  returning * into v_mini;

  if not found then
    raise exception 'Miniature not found.' using errcode = 'P0002';
  end if;

  return v_mini;
end;
$$;

revoke all on function public.set_miniature_active(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.set_miniature_active(uuid, boolean, text) to authenticated;

-- 8. Looking for Group (LFG) & Tabletop Game Board (#49)
create table if not exists public.game_listings (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  game_system text not null check (char_length(btrim(game_system)) between 1 and 80),
  play_format text not null default 'one_shot' check (play_format in ('one_shot', 'campaign')),
  mode text not null default 'in_person' check (mode in ('in_person', 'online', 'hybrid')),
  schedule_text text not null check (char_length(btrim(schedule_text)) between 2 and 120),
  location_text text not null default '' check (char_length(location_text) <= 120),
  open_seats integer not null default 4 check (open_seats between 1 and 20),
  beginner_friendly boolean not null default true,
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open', 'full', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_game_listings_status_created_at
  on public.game_listings (status, created_at desc);

create index if not exists idx_game_listings_host_id
  on public.game_listings (host_id);

drop trigger if exists trg_game_listings_updated_at on public.game_listings;
create trigger trg_game_listings_updated_at
  before update on public.game_listings
  for each row
  execute function public.set_updated_at();

alter table public.game_listings enable row level security;

drop policy if exists "Public can view active game listings" on public.game_listings;
create policy "Public can view active game listings"
  on public.game_listings
  for select
  using (
    status <> 'archived'
    or host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

drop policy if exists "Approved contributors can create game listings" on public.game_listings;
create policy "Approved contributors can create game listings"
  on public.game_listings
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and host_id = (select auth.uid())
  );

drop policy if exists "Hosts and moderators can update game listings" on public.game_listings;
create policy "Hosts and moderators can update game listings"
  on public.game_listings
  for update
  to authenticated
  using (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  )
  with check (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

drop policy if exists "Hosts and moderators can delete game listings" on public.game_listings;
create policy "Hosts and moderators can delete game listings"
  on public.game_listings
  for delete
  to authenticated
  using (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.game_signups (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.game_listings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_name text not null,
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'interested' check (status in ('interested', 'confirmed', 'declined')),
  created_at timestamptz not null default now(),
  unique (listing_id, user_id)
);

create index if not exists idx_game_signups_listing_id
  on public.game_signups (listing_id);

alter table public.game_signups enable row level security;

drop policy if exists "Players hosts and moderators view signups" on public.game_signups;
create policy "Players hosts and moderators view signups"
  on public.game_signups
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
    or exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

drop policy if exists "Approved contributors can express interest in games" on public.game_signups;
create policy "Approved contributors can express interest in games"
  on public.game_signups
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and status = 'interested'
  );

drop policy if exists "Hosts can update signup statuses" on public.game_signups;
create policy "Hosts can update signup statuses"
  on public.game_signups
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

drop policy if exists "Players hosts and moderators can remove signups" on public.game_signups;
create policy "Players hosts and moderators can remove signups"
  on public.game_signups
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
    or exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

revoke all on public.game_listings from public;
grant select on public.game_listings to anon, authenticated;
grant insert, update, delete on public.game_listings to authenticated;
revoke all on public.game_signups from public, anon;
grant select, insert, update, delete on public.game_signups to authenticated;

create or replace function public.update_own_profile_details(
  p_location_country text default null,
  p_location_region text default null,
  p_location_city text default null,
  p_pickup_hubs text default null,
  p_exchange_preferences text[] default '{}',
  p_bio text default null,
  p_favorite_systems text[] default '{}',
  p_specialties text[] default '{}'
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_country text := nullif(btrim(coalesce(p_location_country, '')), '');
  v_region text := nullif(btrim(coalesce(p_location_region, '')), '');
  v_city text := nullif(btrim(coalesce(p_location_city, '')), '');
  v_hubs text := nullif(btrim(coalesce(p_pickup_hubs, '')), '');
  v_bio text := nullif(btrim(coalesce(p_bio, '')), '');
  v_exchange text[];
  v_specialties text[];
  v_systems text[];
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_country is not null and length(v_country) > 60 then
    raise exception 'Country must be 60 characters or fewer.' using errcode = '22023';
  end if;
  if v_region is not null and length(v_region) > 80 then
    raise exception 'Region must be 80 characters or fewer.' using errcode = '22023';
  end if;
  if v_city is not null and length(v_city) > 80 then
    raise exception 'City or postal prefix must be 80 characters or fewer.' using errcode = '22023';
  end if;
  if v_hubs is not null and length(v_hubs) > 160 then
    raise exception 'Pickup hubs must be 160 characters or fewer.' using errcode = '22023';
  end if;
  if v_bio is not null and length(v_bio) > 300 then
    raise exception 'Bio must be 300 characters or fewer.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct val order by val), '{}')
  into v_exchange
  from unnest(coalesce(p_exchange_preferences, '{}')) as val
  where val in ('local_pickup', 'willing_to_ship', 'known_players_only');

  select coalesce(array_agg(distinct val order by val), '{}')
  into v_specialties
  from unnest(coalesce(p_specialties, '{}')) as val
  where val in ('painter', '3d_printer', 'dm', 'terrain_builder', 'sculptor', 'collector');

  select coalesce(array_agg(distinct btrim(val) order by btrim(val)), '{}')
  into v_systems
  from unnest(coalesce(p_favorite_systems, '{}')) as val
  where btrim(coalesce(val, '')) <> ''
    and length(btrim(val)) <= 80;

  update public.profiles
  set
    location_country = v_country,
    location_region = v_region,
    location_city = v_city,
    pickup_hubs = v_hubs,
    exchange_preferences = v_exchange,
    bio = v_bio,
    favorite_systems = v_systems,
    specialties = v_specialties
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_profile_details(text, text, text, text, text[], text, text[], text[]) from public, anon, authenticated;
grant execute on function public.update_own_profile_details(text, text, text, text, text[], text, text[], text[]) to authenticated;
grant select on public.roadmap_items to anon, authenticated;
grant insert, update, delete on public.roadmap_items to authenticated;
grant select on public.loans to anon, authenticated;
grant insert, update, delete on public.loans to authenticated;
revoke all on public.miniature_availability from public, anon, authenticated;
grant select on public.miniature_availability to anon, authenticated;
grant execute on function public.is_approved_user(), public.is_admin_user(), public.is_community_admin_or_above(), public.can_manage_miniature(uuid, text), public.can_manage_miniature(uuid, text, uuid), public.can_manage_loan_miniature(uuid) to anon, authenticated;
revoke all on function public.update_own_username(text) from public, anon, authenticated;
grant execute on function public.update_own_username(text) to authenticated;
revoke all on function public.request_loan_batch(jsonb, date, text) from public, anon, authenticated;
grant execute on function public.request_loan_batch(jsonb, date, text) to authenticated;
revoke all on function public.is_username_available(text) from public, anon, authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;
revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to service_role;
revoke all on function public.resolve_password_reset_email(text) from public, anon, authenticated;
grant execute on function public.resolve_password_reset_email(text) to service_role;
revoke all on function public.update_own_notification_preferences(boolean, boolean) from public, anon, authenticated;
grant execute on function public.update_own_notification_preferences(boolean, boolean) to authenticated;

-- 9. Miniature Painting Contests & Winner Badges (#53)
create table if not exists public.painting_contests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  theme text not null check (char_length(btrim(theme)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open', 'voting', 'completed')),
  badge_id text not null default 'contest_winner' check (char_length(btrim(badge_id)) between 1 and 64),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null,
  winner_entry_id uuid,
  winner_user_id uuid references auth.users(id) on delete set null,
  winner_name text,
  submissions_end_at timestamptz,
  voting_end_at timestamptz,
  winner_display_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_painting_contests_voting_after_submissions check (
    submissions_end_at is null
    or voting_end_at is null
    or voting_end_at >= submissions_end_at
  ),
  constraint chk_painting_contests_winner_after_voting check (
    voting_end_at is null
    or winner_display_until is null
    or winner_display_until >= voting_end_at
  )
);

create index if not exists idx_painting_contests_status_created_at
  on public.painting_contests (status, created_at desc);

drop trigger if exists trg_painting_contests_updated_at on public.painting_contests;
create trigger trg_painting_contests_updated_at
  before update on public.painting_contests
  for each row
  execute function public.set_updated_at();

alter table public.painting_contests enable row level security;

drop policy if exists "Public can view painting contests" on public.painting_contests;
create policy "Public can view painting contests"
  on public.painting_contests
  for select
  using (true);

drop policy if exists "Moderators can create painting contests" on public.painting_contests;
create policy "Moderators can create painting contests"
  on public.painting_contests
  for insert
  to authenticated
  with check (public.is_community_admin_or_above());

drop policy if exists "Moderators can update painting contests" on public.painting_contests;
create policy "Moderators can update painting contests"
  on public.painting_contests
  for update
  to authenticated
  using (public.is_community_admin_or_above())
  with check (public.is_community_admin_or_above());

drop policy if exists "Moderators can delete painting contests" on public.painting_contests;
create policy "Moderators can delete painting contests"
  on public.painting_contests
  for delete
  to authenticated
  using (public.is_community_admin_or_above());

create table if not exists public.painting_contest_entries (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.painting_contests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  miniature_name text not null,
  image_url text not null,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists idx_painting_contest_entries_contest_id
  on public.painting_contest_entries (contest_id);

alter table public.painting_contest_entries enable row level security;

drop policy if exists "Public can view contest entries" on public.painting_contest_entries;
create policy "Public can view contest entries"
  on public.painting_contest_entries
  for select
  using (true);

drop policy if exists "Approved contributors can submit entries to open contests" on public.painting_contest_entries;
create policy "Approved contributors can submit entries to open contests"
  on public.painting_contest_entries
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      where c.id = contest_id
        and c.status = 'open'
        and (c.submissions_end_at is null or now() < c.submissions_end_at)
    )
  );

drop policy if exists "Authors and moderators can delete contest entries" on public.painting_contest_entries;
create policy "Authors and moderators can delete contest entries"
  on public.painting_contest_entries
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.painting_contest_votes (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.painting_contests(id) on delete cascade,
  entry_id uuid not null references public.painting_contest_entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists idx_painting_contest_votes_entry_id
  on public.painting_contest_votes (entry_id);

create index if not exists idx_painting_contest_votes_contest_id
  on public.painting_contest_votes (contest_id);

alter table public.painting_contest_votes enable row level security;

drop policy if exists "Public can view contest votes" on public.painting_contest_votes;
create policy "Public can view contest votes"
  on public.painting_contest_votes
  for select
  using (true);

drop policy if exists "Approved contributors can vote during voting phase" on public.painting_contest_votes;
create policy "Approved contributors can vote during voting phase"
  on public.painting_contest_votes
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      join public.painting_contest_entries e on e.contest_id = c.id
      where c.id = contest_id
        and e.id = entry_id
        and e.user_id <> (select auth.uid())
        and (
          (c.status = 'voting' and (c.voting_end_at is null or now() < c.voting_end_at))
          or (
            c.status = 'open'
            and c.submissions_end_at is not null
            and now() >= c.submissions_end_at
            and (c.voting_end_at is null or now() < c.voting_end_at)
          )
        )
    )
  );

drop policy if exists "Voters can retract vote during voting phase" on public.painting_contest_votes;
create policy "Voters can retract vote during voting phase"
  on public.painting_contest_votes
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      where c.id = contest_id
        and (
          (c.status = 'voting' and (c.voting_end_at is null or now() < c.voting_end_at))
          or (
            c.status = 'open'
            and c.submissions_end_at is not null
            and now() >= c.submissions_end_at
            and (c.voting_end_at is null or now() < c.voting_end_at)
          )
        )
    )
  );

create or replace function public.sync_painting_contest_phases()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer := 0;
  v_row_count integer := 0;
  v_contest record;
  v_winner record;
begin
  update public.painting_contests
  set status = 'voting'
  where status = 'open'
    and submissions_end_at is not null
    and submissions_end_at <= now()
    and (voting_end_at is null or voting_end_at > now());

  get diagnostics v_row_count = row_count;
  v_updated := v_updated + v_row_count;

  for v_contest in
    select id, badge_id, winner_display_until
    from public.painting_contests
    where status in ('open', 'voting')
      and voting_end_at is not null
      and voting_end_at <= now()
    for update skip locked
  loop
    select e.id, e.user_id, e.author_name, count(v.id) as vote_count
    into v_winner
    from public.painting_contest_entries e
    left join public.painting_contest_votes v on v.entry_id = e.id
    where e.contest_id = v_contest.id
    group by e.id, e.user_id, e.author_name, e.created_at
    order by count(v.id) desc, e.created_at asc
    limit 1;

    update public.painting_contests
    set
      status = 'completed',
      winner_entry_id = case when v_winner.id is not null then v_winner.id else null end,
      winner_user_id = case when v_winner.user_id is not null then v_winner.user_id else null end,
      winner_name = case when v_winner.author_name is not null then v_winner.author_name else null end,
      winner_display_until = coalesce(v_contest.winner_display_until, now() + interval '7 days')
    where id = v_contest.id;

    if v_winner.user_id is not null and btrim(coalesce(v_contest.badge_id, '')) <> '' then
      update public.profiles
      set badges = array_append(coalesce(badges, '{}'), btrim(v_contest.badge_id))
      where id = v_winner.user_id
        and not (btrim(v_contest.badge_id) = any(coalesce(badges, '{}')));
    end if;

    v_updated := v_updated + 1;
  end loop;

  return v_updated;
end;
$$;

revoke all on function public.sync_painting_contest_phases() from public, anon, authenticated;
grant execute on function public.sync_painting_contest_phases() to anon, authenticated;

create or replace function public.finalize_painting_contest(p_contest_id uuid)
returns public.painting_contests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_contest public.painting_contests;
  v_winner record;
  v_winner_duration interval := interval '7 days';
  v_new_submissions_end timestamptz;
  v_new_voting_end timestamptz;
  v_new_winner_until timestamptz;
begin
  if v_uid is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  select *
  into v_contest
  from public.painting_contests
  where id = p_contest_id
  for update;

  if not found then
    raise exception 'Contest not found.' using errcode = 'P0002';
  end if;

  v_winner_duration := greatest(
    coalesce(v_contest.winner_display_until - v_contest.voting_end_at, interval '7 days'),
    interval '1 day'
  );

  v_new_submissions_end := case
    when v_contest.submissions_end_at is not null and v_contest.submissions_end_at > now() then now()
    else v_contest.submissions_end_at
  end;

  v_new_voting_end := case
    when v_contest.voting_end_at is not null and v_contest.voting_end_at > now() then now()
    else v_contest.voting_end_at
  end;

  v_new_winner_until := case
    when v_contest.winner_display_until is not null
      and v_contest.winner_display_until > now()
      and (v_contest.voting_end_at is null or v_contest.voting_end_at <= now())
      then v_contest.winner_display_until
    else now() + v_winner_duration
  end;

  select e.id, e.user_id, e.author_name, count(v.id) as vote_count
  into v_winner
  from public.painting_contest_entries e
  left join public.painting_contest_votes v on v.entry_id = e.id
  where e.contest_id = p_contest_id
  group by e.id, e.user_id, e.author_name, e.created_at
  order by count(v.id) desc, e.created_at asc
  limit 1;

  update public.painting_contests
  set
    status = 'completed',
    winner_entry_id = case when v_winner.id is not null then v_winner.id else null end,
    winner_user_id = case when v_winner.user_id is not null then v_winner.user_id else null end,
    winner_name = case when v_winner.author_name is not null then v_winner.author_name else null end,
    submissions_end_at = v_new_submissions_end,
    voting_end_at = v_new_voting_end,
    winner_display_until = v_new_winner_until
  where id = p_contest_id
  returning * into v_contest;

  if v_winner.user_id is not null and btrim(coalesce(v_contest.badge_id, '')) <> '' then
    update public.profiles
    set badges = array_append(coalesce(badges, '{}'), btrim(v_contest.badge_id))
    where id = v_winner.user_id
      and not (btrim(v_contest.badge_id) = any(coalesce(badges, '{}')));
  end if;

  return v_contest;
end;
$$;

revoke all on public.painting_contests from public;
grant select on public.painting_contests to anon, authenticated;
grant insert, update, delete on public.painting_contests to authenticated;
revoke all on public.painting_contest_entries from public;
grant select on public.painting_contest_entries to anon, authenticated;
grant insert, delete on public.painting_contest_entries to authenticated;
revoke all on public.painting_contest_votes from public;
grant select on public.painting_contest_votes to anon, authenticated;
grant insert, delete on public.painting_contest_votes to authenticated;
revoke all on function public.finalize_painting_contest(uuid) from public, anon, authenticated;
grant execute on function public.finalize_painting_contest(uuid) to authenticated;

-- 10. Community Hobby Forum (#48)
create table if not exists public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  category text not null default 'painting' check (category in ('painting', '3d_printing', 'basing_terrain', 'general_qa')),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 5 and 4000),
  miniature_id uuid references public.miniatures(id) on delete set null,
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_forum_posts_pinned_created
  on public.forum_posts (is_pinned desc, created_at desc);

create index if not exists idx_forum_posts_category
  on public.forum_posts (category);

drop trigger if exists trg_forum_posts_updated_at on public.forum_posts;
create trigger trg_forum_posts_updated_at
  before update on public.forum_posts
  for each row
  execute function public.set_updated_at();

alter table public.forum_posts enable row level security;

drop policy if exists "Public can view forum posts" on public.forum_posts;
create policy "Public can view forum posts"
  on public.forum_posts
  for select
  using (true);

drop policy if exists "Approved contributors can create forum posts" on public.forum_posts;
create policy "Approved contributors can create forum posts"
  on public.forum_posts
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and author_id = (select auth.uid())
    and is_pinned = false
    and is_locked = false
  );

drop policy if exists "Authors and moderators can update forum posts" on public.forum_posts;
create policy "Authors and moderators can update forum posts"
  on public.forum_posts
  for update
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  )
  with check (
    public.is_community_admin_or_above()
    or (
      author_id = (select auth.uid())
      and is_pinned = false
      and is_locked = false
    )
  );

drop policy if exists "Authors and moderators can delete forum posts" on public.forum_posts;
create policy "Authors and moderators can delete forum posts"
  on public.forum_posts
  for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.forum_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_forum_comments_post_id
  on public.forum_comments (post_id, created_at asc);

alter table public.forum_comments enable row level security;

drop policy if exists "Public can view forum comments" on public.forum_comments;
create policy "Public can view forum comments"
  on public.forum_comments
  for select
  using (true);

drop policy if exists "Approved contributors can comment on unlocked posts" on public.forum_comments;
create policy "Approved contributors can comment on unlocked posts"
  on public.forum_comments
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and author_id = (select auth.uid())
    and exists (
      select 1
      from public.forum_posts p
      where p.id = post_id
        and p.is_locked = false
    )
  );

drop policy if exists "Authors and moderators can delete forum comments" on public.forum_comments;
create policy "Authors and moderators can delete forum comments"
  on public.forum_comments
  for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

revoke all on public.forum_posts from public;
grant select on public.forum_posts to anon, authenticated;
grant insert, update, delete on public.forum_posts to authenticated;
revoke all on public.forum_comments from public;
grant select on public.forum_comments to anon, authenticated;
grant insert, delete on public.forum_comments to authenticated;

-- 11. Direct Messaging Between Approved Contributors (#47)
create table if not exists public.dm_conversations (
  id uuid primary key default gen_random_uuid(),
  pair_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dm_conversations_updated_at
  on public.dm_conversations (updated_at desc);

create table if not exists public.dm_participants (
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists idx_dm_participants_user_id
  on public.dm_participants (user_id);

create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_dm_messages_conversation_created
  on public.dm_messages (conversation_id, created_at asc);

create or replace function public.is_dm_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.dm_participants p
    where p.conversation_id = p_conversation_id
      and p.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_dm_participant(uuid) from public, anon, authenticated;
grant execute on function public.is_dm_participant(uuid) to authenticated;

create or replace function private.touch_dm_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.dm_conversations
  set updated_at = now()
  where id = new.conversation_id;

  update public.dm_participants
  set last_read_at = now()
  where conversation_id = new.conversation_id
    and user_id = new.sender_id;

  return new;
end;
$$;

revoke execute on function private.touch_dm_conversation() from public, anon, authenticated;

drop trigger if exists trg_dm_messages_touch_conversation on public.dm_messages;
create trigger trg_dm_messages_touch_conversation
  after insert on public.dm_messages
  for each row
  execute function private.touch_dm_conversation();

alter table public.dm_conversations enable row level security;
alter table public.dm_participants enable row level security;
alter table public.dm_messages enable row level security;

drop policy if exists "Participants can view their conversations" on public.dm_conversations;
create policy "Participants can view their conversations"
  on public.dm_conversations
  for select
  to authenticated
  using (public.is_dm_participant(id));

drop policy if exists "Participants can view conversation members" on public.dm_participants;
create policy "Participants can view conversation members"
  on public.dm_participants
  for select
  to authenticated
  using (public.is_dm_participant(conversation_id));

drop policy if exists "Participants can update own read timestamp" on public.dm_participants;
create policy "Participants can update own read timestamp"
  on public.dm_participants
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Participants can view conversation messages" on public.dm_messages;
create policy "Participants can view conversation messages"
  on public.dm_messages
  for select
  to authenticated
  using (public.is_dm_participant(conversation_id));

drop policy if exists "Approved participants can send messages" on public.dm_messages;
create policy "Approved participants can send messages"
  on public.dm_messages
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and sender_id = (select auth.uid())
    and public.is_dm_participant(conversation_id)
  );

create or replace function public.get_or_create_dm_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_other public.profiles;
  v_pair_key text;
  v_conv_id uuid;
begin
  if v_uid is null or not public.is_approved_user() then
    raise exception 'Approved contributor access required.' using errcode = '42501';
  end if;

  if p_other_user_id is null or p_other_user_id = v_uid then
    raise exception 'Choose another contributor to message.' using errcode = '22023';
  end if;

  select * into v_me from public.profiles where id = v_uid;
  select * into v_other from public.profiles where id = p_other_user_id;

  if v_me.id is null or v_other.id is null or not v_other.approved or coalesce(v_other.is_blocked, false) then
    raise exception 'Recipient is unavailable for direct messages.' using errcode = 'P0002';
  end if;

  v_pair_key := least(v_uid::text, p_other_user_id::text) || ':' || greatest(v_uid::text, p_other_user_id::text);

  insert into public.dm_conversations (pair_key)
  values (v_pair_key)
  on conflict (pair_key) do nothing;

  select id into v_conv_id
  from public.dm_conversations
  where pair_key = v_pair_key;

  insert into public.dm_participants (conversation_id, user_id, username)
  values
    (v_conv_id, v_me.id, v_me.username),
    (v_conv_id, v_other.id, v_other.username)
  on conflict (conversation_id, user_id) do update
    set username = excluded.username;

  return v_conv_id;
end;
$$;

revoke all on function public.get_or_create_dm_conversation(uuid) from public, anon, authenticated;
grant execute on function public.get_or_create_dm_conversation(uuid) to authenticated;

create or replace function public.mark_dm_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.dm_participants
  set last_read_at = now()
  where conversation_id = p_conversation_id
    and user_id = v_uid;
end;
$$;

revoke all on function public.mark_dm_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_dm_conversation_read(uuid) to authenticated;

revoke all on public.dm_conversations from public, anon;
grant select on public.dm_conversations to authenticated;
revoke all on public.dm_participants from public, anon;
grant select, update on public.dm_participants to authenticated;
revoke all on public.dm_messages from public, anon;
grant select, insert on public.dm_messages to authenticated;

-- 12. AI Auto-Fill Rate Limiting & Top Tags RPC (#6)
create table if not exists public.ai_usage_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_log_user_created_at
  on public.ai_usage_log (user_id, created_at desc);

alter table public.ai_usage_log enable row level security;

drop policy if exists "Users can view own AI usage" on public.ai_usage_log;
create policy "Users can view own AI usage"
  on public.ai_usage_log
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin_user()
  );

revoke all on public.ai_usage_log from public, anon, authenticated;
grant select on public.ai_usage_log to authenticated;
grant all on public.ai_usage_log to service_role;

create or replace function public.get_top_miniature_tags(
  p_limit integer default 150,
  p_forbidden text[] default array['fdm', 'resin', 'hard-plastic', 'painted', 'unpainted', 'primed', 'test']
)
returns table (tag text, usage_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with normalized as (
    select
      btrim(
        regexp_replace(
          regexp_replace(
            regexp_replace(lower(btrim(raw_tag)), '[_\s]+', '-', 'g'),
            '[^a-z0-9/-]', '', 'g'
          ),
          '-+', '-', 'g'
        ),
        '-'
      ) as clean_tag
    from public.miniatures m
    cross join lateral unnest(coalesce(m.tags, array[]::text[])) as raw_tag
  )
  select
    n.clean_tag as tag,
    count(*)::bigint as usage_count
  from normalized n
  where n.clean_tag <> ''
    and not (n.clean_tag = any(coalesce(p_forbidden, array[]::text[])))
  group by n.clean_tag
  order by count(*) desc, n.clean_tag asc
  limit least(greatest(coalesce(p_limit, 150), 1), 500);
$$;

revoke all on function public.get_top_miniature_tags(integer, text[]) from public, anon, authenticated;
grant execute on function public.get_top_miniature_tags(integer, text[]) to authenticated, service_role;

create or replace function public.check_and_record_ai_usage(
  p_hourly_limit integer default 20,
  p_daily_limit integer default 60,
  p_model text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_hourly_limit integer := least(greatest(coalesce(p_hourly_limit, 20), 1), 500);
  v_daily_limit integer := least(greatest(coalesce(p_daily_limit, 60), 1), 5000);
  v_hourly_count integer := 0;
  v_daily_count integer := 0;
  v_oldest_hour timestamptz;
  v_oldest_day timestamptz;
  v_retry_after integer := 0;
begin
  if v_uid is null or not public.is_approved_user() then
    raise exception 'Only approved contributors can use AI Auto-Fill.' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai_usage:' || v_uid::text));

  select count(*)::integer, min(created_at)
  into v_hourly_count, v_oldest_hour
  from public.ai_usage_log
  where user_id = v_uid
    and created_at >= v_now - interval '1 hour';

  select count(*)::integer, min(created_at)
  into v_daily_count, v_oldest_day
  from public.ai_usage_log
  where user_id = v_uid
    and created_at >= v_now - interval '24 hours';

  if v_hourly_count >= v_hourly_limit then
    v_retry_after := greatest(
      60,
      ceil(extract(epoch from ((v_oldest_hour + interval '1 hour') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'reason', 'hourly_limit',
      'hourly_used', v_hourly_count,
      'hourly_limit', v_hourly_limit,
      'daily_used', v_daily_count,
      'daily_limit', v_daily_limit,
      'retry_after_seconds', v_retry_after
    );
  end if;

  if v_daily_count >= v_daily_limit then
    v_retry_after := greatest(
      60,
      ceil(extract(epoch from ((v_oldest_day + interval '24 hours') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'reason', 'daily_limit',
      'hourly_used', v_hourly_count,
      'hourly_limit', v_hourly_limit,
      'daily_used', v_daily_count,
      'daily_limit', v_daily_limit,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.ai_usage_log (user_id, model, created_at)
  values (v_uid, nullif(btrim(coalesce(p_model, '')), ''), v_now);

  delete from public.ai_usage_log
  where user_id = v_uid
    and created_at < v_now - interval '30 days';

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'hourly_used', v_hourly_count + 1,
    'hourly_limit', v_hourly_limit,
    'daily_used', v_daily_count + 1,
    'daily_limit', v_daily_limit,
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.check_and_record_ai_usage(integer, integer, text) from public, anon, authenticated;
grant execute on function public.check_and_record_ai_usage(integer, integer, text) to authenticated, service_role;

-- 13. Card Decorations Toggle & Contest Winner Miniatures (#55)
alter table public.profiles
  add column if not exists show_decorations_on_cards boolean not null default true;

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

drop function if exists public.update_own_profile_decorations(uuid, text, text, text, text, uuid[], text);

create or replace function public.update_own_profile_decorations(
  p_avatar_miniature_id uuid default null,
  p_avatar_frame text default 'none',
  p_profile_backdrop text default 'parchment_classic',
  p_profile_theme text default 'crimson',
  p_profile_title text default null,
  p_featured_miniature_ids uuid[] default '{}',
  p_featured_badge text default null,
  p_show_decorations_on_cards boolean default true
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_frame text := coalesce(nullif(btrim(p_avatar_frame), ''), 'none');
  v_backdrop text := coalesce(nullif(btrim(p_profile_backdrop), ''), 'parchment_classic');
  v_theme text := coalesce(nullif(btrim(p_profile_theme), ''), 'crimson');
  v_title text := nullif(btrim(coalesce(p_profile_title, '')), '');
  v_badge text := nullif(btrim(coalesce(p_featured_badge, '')), '');
  v_featured uuid[];
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_frame !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid avatar frame.' using errcode = '22023';
  end if;

  if v_backdrop !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile backdrop.' using errcode = '22023';
  end if;

  if v_theme !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile theme.' using errcode = '22023';
  end if;

  if v_title is not null and v_title !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid profile title.' using errcode = '22023';
  end if;

  if v_badge is not null and length(v_badge) > 64 then
    raise exception 'Featured badge ID is too long.' using errcode = '22023';
  end if;

  select coalesce(array_agg(sub.id), '{}')
  into v_featured
  from (
    select distinct unnest(coalesce(p_featured_miniature_ids, '{}')) as id
    limit 3
  ) sub
  where sub.id is not null;

  update public.profiles
  set
    avatar_miniature_id = p_avatar_miniature_id,
    avatar_frame = v_frame,
    profile_backdrop = v_backdrop,
    profile_theme = v_theme,
    profile_title = v_title,
    featured_miniature_ids = v_featured,
    featured_badge = v_badge,
    show_decorations_on_cards = coalesce(p_show_decorations_on_cards, true)
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_profile_decorations(uuid, text, text, text, text, uuid[], text, boolean) from public, anon, authenticated;
grant execute on function public.update_own_profile_decorations(uuid, text, text, text, text, uuid[], text, boolean) to authenticated;

create or replace function public.get_winning_miniatures()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'miniature_id', e.miniature_id,
        'contest_id', c.id,
        'contest_title', c.title,
        'contest_theme', c.theme,
        'badge_id', coalesce(nullif(btrim(c.badge_id), ''), 'contest_winner'),
        'winner_name', coalesce(c.winner_name, e.author_name),
        'completed_at', c.updated_at
      )
      order by c.updated_at desc
    ),
    '[]'::jsonb
  )
  from public.painting_contests c
  join public.painting_contest_entries e on e.id = c.winner_entry_id
  where c.status = 'completed'
    and c.winner_entry_id is not null
    and e.miniature_id is not null;
$$;

revoke all on function public.get_winning_miniatures() from public, anon, authenticated;
grant execute on function public.get_winning_miniatures() to anon, authenticated;

-- 14. Postgres Miniature Search, Filtering, Sorting, Pagination & Facets (#1)
create index if not exists idx_miniatures_tags_gin
  on public.miniatures using gin (tags);

create index if not exists idx_miniatures_creature_type
  on public.miniatures (creature_type);

create index if not exists idx_miniatures_size
  on public.miniatures (size);

create index if not exists idx_miniatures_system
  on public.miniatures (system);

create or replace function public.get_public_contributor_locations()
returns table (
  id uuid,
  username text,
  location_city text,
  location_region text,
  location_country text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.username,
    p.location_city,
    p.location_region,
    p.location_country
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_locations() from public, anon, authenticated;
grant execute on function public.get_public_contributor_locations() to anon, authenticated;

create or replace function public.search_miniatures(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_escaped_query text := '';
  v_creature_type text := nullif(btrim(coalesce(p_creature_type, '')), '');
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
  v_system text := nullif(btrim(coalesce(p_system, '')), '');
  v_location text := nullif(lower(btrim(coalesce(p_location, ''))), '');
  v_availability text := nullif(lower(btrim(coalesce(p_availability, ''))), '');
  v_tag_mode text := case when lower(btrim(coalesce(p_tag_mode, 'and'))) = 'or' then 'or' else 'and' end;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'name-asc')));
  v_page_size integer := least(greatest(coalesce(p_page_size, 100), 1), 500);
  v_owners text[];
  v_tags text[];
  v_has_ids boolean := p_ids is not null;
  v_total_count bigint := 0;
  v_total_pages integer := 1;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_offset integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if v_query is not null then
    v_escaped_query := pg_catalog.regexp_replace(v_query, '([\\%_])', '\\\1', 'g');
  end if;

  if p_owners is not null then
    select coalesce(array_agg(distinct lower(btrim(o))), array[]::text[])
    into v_owners
    from unnest(p_owners) as o
    where btrim(coalesce(o, '')) <> '';
  else
    v_owners := array[]::text[];
  end if;

  if p_tags is not null then
    select coalesce(array_agg(distinct lower(btrim(tg))), array[]::text[])
    into v_tags
    from unnest(p_tags) as tg
    where btrim(coalesce(tg, '')) <> '';
  else
    v_tags := array[]::text[];
  end if;

  if v_has_ids and cardinality(p_ids) = 0 then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'total_count', 0,
      'page', 1,
      'page_size', v_page_size,
      'total_pages', 1
    );
  end if;

  select count(*)::bigint
  into v_total_count
  from public.miniatures m
  left join public.miniature_availability ma on ma.miniature_id = m.id
  left join public.get_public_contributor_locations() pr
    on (m.owner_id is not null and pr.id = m.owner_id)
    or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
  where (not v_has_ids or m.id = any(p_ids))
    and (cardinality(v_owners) = 0 or lower(btrim(m.owner)) = any(v_owners))
    and (v_creature_type is null or lower(btrim(coalesce(m.creature_type, ''))) = lower(v_creature_type))
    and (v_size is null or lower(btrim(coalesce(m.size, ''))) = lower(v_size))
    and (v_system is null or lower(btrim(coalesce(m.system, ''))) = lower(v_system))
    and (
      v_location is null
      or lower(btrim(coalesce(
        nullif(btrim(m.location_override), ''),
        nullif(btrim(concat_ws(', ', nullif(btrim(pr.location_city), ''), nullif(btrim(pr.location_region), ''), nullif(btrim(pr.location_country), ''))), ''),
        ''
      ))) = v_location
    )
    and (
      v_availability is null
      or (v_availability = 'display-only' and coalesce(m.lendable, true) = false)
      or (
        v_availability = 'available'
        and coalesce(m.lendable, true) = true
        and greatest(0, coalesce(m.quantity, 1) - coalesce(ma.borrowed_quantity, 0)) > 0
      )
      or (
        v_availability = 'borrowed'
        and coalesce(m.lendable, true) = true
        and coalesce(ma.borrowed_quantity, 0) > 0
      )
    )
    and (
      cardinality(v_tags) = 0
      or (v_tag_mode = 'or' and coalesce(m.tags, array[]::text[]) && v_tags)
      or (v_tag_mode = 'and' and coalesce(m.tags, array[]::text[]) @> v_tags)
    )
    and (
      v_query is null
      or pg_catalog.to_tsvector(
        'simple',
        coalesce(m.name, '') || ' ' ||
        coalesce(m.owner, '') || ' ' ||
        coalesce(m.creature_type, '') || ' ' ||
        coalesce(m.size, '') || ' ' ||
        coalesce(m.system, '') || ' ' ||
        coalesce(m.subtitle, '') || ' ' ||
        coalesce(m.notes, '')
      ) @@ pg_catalog.plainto_tsquery('simple', v_query)
      or m.name ilike '%' || v_escaped_query || '%' escape '\'
      or m.owner ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.creature_type, '') ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.size, '') ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.system, '') ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.subtitle, '') ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.notes, '') ilike '%' || v_escaped_query || '%' escape '\'
      or coalesce(m.location_override, '') ilike '%' || v_escaped_query || '%' escape '\'
      or pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ') ilike '%' || v_escaped_query || '%' escape '\'
    );

  v_total_pages := greatest(1, ceil(v_total_count::numeric / v_page_size::numeric)::integer);
  if v_page > v_total_pages then
    v_page := v_total_pages;
  end if;
  v_offset := (v_page - 1) * v_page_size;

  select coalesce(jsonb_agg(pg_catalog.to_jsonb(sub)), '[]'::jsonb)
  into v_items
  from (
    select m.*
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
    where (not v_has_ids or m.id = any(p_ids))
      and (cardinality(v_owners) = 0 or lower(btrim(m.owner)) = any(v_owners))
      and (v_creature_type is null or lower(btrim(coalesce(m.creature_type, ''))) = lower(v_creature_type))
      and (v_size is null or lower(btrim(coalesce(m.size, ''))) = lower(v_size))
      and (v_system is null or lower(btrim(coalesce(m.system, ''))) = lower(v_system))
      and (
        v_location is null
        or lower(btrim(coalesce(
          nullif(btrim(m.location_override), ''),
          nullif(btrim(concat_ws(', ', nullif(btrim(pr.location_city), ''), nullif(btrim(pr.location_region), ''), nullif(btrim(pr.location_country), ''))), ''),
          ''
        ))) = v_location
      )
      and (
        v_availability is null
        or (v_availability = 'display-only' and coalesce(m.lendable, true) = false)
        or (
          v_availability = 'available'
          and coalesce(m.lendable, true) = true
          and greatest(0, coalesce(m.quantity, 1) - coalesce(ma.borrowed_quantity, 0)) > 0
        )
        or (
          v_availability = 'borrowed'
          and coalesce(m.lendable, true) = true
          and coalesce(ma.borrowed_quantity, 0) > 0
        )
      )
      and (
        cardinality(v_tags) = 0
        or (v_tag_mode = 'or' and coalesce(m.tags, array[]::text[]) && v_tags)
        or (v_tag_mode = 'and' and coalesce(m.tags, array[]::text[]) @> v_tags)
      )
      and (
        v_query is null
        or pg_catalog.to_tsvector(
          'simple',
          coalesce(m.name, '') || ' ' ||
          coalesce(m.owner, '') || ' ' ||
          coalesce(m.creature_type, '') || ' ' ||
          coalesce(m.size, '') || ' ' ||
          coalesce(m.system, '') || ' ' ||
          coalesce(m.subtitle, '') || ' ' ||
          coalesce(m.notes, '')
        ) @@ pg_catalog.plainto_tsquery('simple', v_query)
        or m.name ilike '%' || v_escaped_query || '%' escape '\'
        or m.owner ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.creature_type, '') ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.size, '') ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.system, '') ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.subtitle, '') ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.notes, '') ilike '%' || v_escaped_query || '%' escape '\'
        or coalesce(m.location_override, '') ilike '%' || v_escaped_query || '%' escape '\'
        or pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ') ilike '%' || v_escaped_query || '%' escape '\'
      )
    order by
      case when v_sort_by = 'name-desc' then lower(m.name) end desc,
      case when v_sort_by = 'newest' then m.created_at end desc,
      case when v_sort_by = 'owner-asc' then lower(m.owner) end asc,
      lower(m.name) asc,
      m.id asc
    limit v_page_size
    offset v_offset
  ) sub;

  return jsonb_build_object(
    'items', v_items,
    'total_count', v_total_count,
    'page', v_page,
    'page_size', v_page_size,
    'total_pages', v_total_pages
  );
end;
$$;

revoke all on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) from public;
grant execute on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) to anon, authenticated;

create or replace function public.get_miniature_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (
    select
      m.id,
      btrim(m.owner) as owner_name,
      nullif(btrim(coalesce(m.creature_type, '')), '') as creature_type,
      nullif(btrim(coalesce(m.size, '')), '') as size_name,
      nullif(btrim(coalesce(m.system, '')), '') as system_name,
      nullif(btrim(coalesce(
        nullif(btrim(m.location_override), ''),
        nullif(btrim(concat_ws(', ', nullif(btrim(pr.location_city), ''), nullif(btrim(pr.location_region), ''), nullif(btrim(pr.location_country), ''))), ''),
        ''
      )), '') as location_label,
      greatest(1, coalesce(m.quantity, 1)) as qty,
      coalesce(m.lendable, true) as lendable,
      coalesce(m.tags, array[]::text[]) as tags,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as borrowed_qty
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
  ),
  owners_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select min(owner_name) as value, count(*)::int as cnt from base where owner_name <> '' group by lower(owner_name)) t
  ),
  tags_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by t.cnt desc, lower(t.value) asc), '[]'::jsonb) as data
    from (select lower(btrim(tg)) as value, count(*)::int as cnt from base b cross join lateral unnest(b.tags) as tg where btrim(coalesce(tg, '')) <> '' group by lower(btrim(tg))) t
  ),
  types_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select creature_type as value, count(*)::int as cnt from base where creature_type is not null group by creature_type) t
  ),
  sizes_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select size_name as value, count(*)::int as cnt from base where size_name is not null group by size_name) t
  ),
  systems_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select system_name as value, count(*)::int as cnt from base where system_name is not null group by system_name) t
  ),
  locations_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select min(location_label) as value, count(*)::int as cnt from base where location_label is not null group by lower(location_label)) t
  ),
  stats_agg as (
    select jsonb_build_object(
      'unique_count', count(*)::int,
      'total_units', coalesce(sum(qty), 0)::int,
      'painted_count', count(*) filter (where 'painted' = any(tags))::int,
      'lendable_count', count(*) filter (where lendable)::int,
      'display_only_count', count(*) filter (where not lendable)::int,
      'available_count', count(*) filter (where lendable and (qty - borrowed_qty) > 0)::int,
      'borrowed_count', count(*) filter (where lendable and borrowed_qty > 0)::int,
      'borrowed_units', coalesce(sum(borrowed_qty) filter (where lendable), 0)::int
    ) as data
    from base
  )
  select jsonb_build_object(
    'total_count', (select count(*)::int from base),
    'owners', (select data from owners_agg),
    'tags', (select data from tags_agg),
    'creature_types', (select data from types_agg),
    'sizes', (select data from sizes_agg),
    'systems', (select data from systems_agg),
    'locations', (select data from locations_agg),
    'stats', (select data from stats_agg)
  );
$$;

revoke all on function public.get_miniature_facets() from public;
grant execute on function public.get_miniature_facets() to anon, authenticated;

-- 15. Notification Queue Cleanup & Atomic Claiming (#4)
create index if not exists idx_notification_queue_cleanup
  on public.notification_queue (status, created_at)
  where status in ('sent', 'skipped', 'failed');

create or replace function public.prune_notification_queue(p_retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_retention_days, 30), 1), 365);
  v_deleted integer := 0;
begin
  delete from public.notification_queue
  where (
    status in ('sent', 'skipped')
    and coalesce(sent_at, created_at) < now() - pg_catalog.make_interval(days => v_days)
  ) or (
    status = 'failed'
    and created_at < now() - pg_catalog.make_interval(days => greatest(v_days, 90))
  );

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_notification_queue(integer) from public, anon, authenticated;
grant execute on function public.prune_notification_queue(integer) to service_role;

create or replace function public.claim_notification_for_delivery(p_notification_id uuid)
returns public.notification_queue
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notification_queue;
begin
  select *
  into v_row
  from public.notification_queue
  where id = p_notification_id
    and status = 'pending'
    and attempts < 3
  for update skip locked;

  if not found then
    return null;
  end if;

  update public.notification_queue
  set attempts = attempts + 1
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.claim_notification_for_delivery(uuid) from public, anon, authenticated;
grant execute on function public.claim_notification_for_delivery(uuid) to service_role;

-- 16. Unit-Based Counts & Public Libraries on Contributor Profiles
create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

create or replace function public.get_miniature_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (
    select
      m.id,
      btrim(m.owner) as owner_name,
      nullif(btrim(coalesce(m.creature_type, '')), '') as creature_type,
      nullif(btrim(coalesce(m.size, '')), '') as size_name,
      nullif(btrim(coalesce(m.system, '')), '') as system_name,
      nullif(btrim(coalesce(
        nullif(btrim(m.location_override), ''),
        nullif(btrim(concat_ws(', ', nullif(btrim(pr.location_city), ''), nullif(btrim(pr.location_region), ''), nullif(btrim(pr.location_country), ''))), ''),
        ''
      )), '') as location_label,
      greatest(1, coalesce(m.quantity, 1)) as qty,
      coalesce(m.lendable, true) as lendable,
      coalesce(m.tags, array[]::text[]) as tags,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as borrowed_qty
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
  ),
  owners_agg as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object('value', t.value, 'count', t.cnt, 'unit_count', t.unit_cnt)
        order by lower(t.value) asc
      ),
      '[]'::jsonb
    ) as data
    from (select min(owner_name) as value, count(*)::int as cnt, coalesce(sum(qty), 0)::int as unit_cnt from base where owner_name <> '' group by lower(owner_name)) t
  ),
  tags_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by t.cnt desc, lower(t.value) asc), '[]'::jsonb) as data
    from (select lower(btrim(tg)) as value, count(*)::int as cnt from base b cross join lateral unnest(b.tags) as tg where btrim(coalesce(tg, '')) <> '' group by lower(btrim(tg))) t
  ),
  types_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select creature_type as value, count(*)::int as cnt from base where creature_type is not null group by creature_type) t
  ),
  sizes_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select size_name as value, count(*)::int as cnt from base where size_name is not null group by size_name) t
  ),
  systems_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select system_name as value, count(*)::int as cnt from base where system_name is not null group by system_name) t
  ),
  locations_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (select min(location_label) as value, count(*)::int as cnt from base where location_label is not null group by lower(location_label)) t
  ),
  stats_agg as (
    select jsonb_build_object(
      'unique_count', count(*)::int,
      'total_units', coalesce(sum(qty), 0)::int,
      'painted_count', coalesce(sum(qty) filter (where 'painted' = any(tags)), 0)::int,
      'lendable_count', coalesce(sum(qty) filter (where lendable), 0)::int,
      'display_only_count', coalesce(sum(qty) filter (where not lendable), 0)::int,
      'available_count', coalesce(sum(greatest(0, qty - borrowed_qty)) filter (where lendable), 0)::int,
      'borrowed_count', coalesce(sum(borrowed_qty) filter (where lendable), 0)::int,
      'borrowed_units', coalesce(sum(borrowed_qty) filter (where lendable), 0)::int
    ) as data
    from base
  )
  select jsonb_build_object(
    'total_count', (select count(*)::int from base),
    'owners', (select data from owners_agg),
    'tags', (select data from tags_agg),
    'creature_types', (select data from types_agg),
    'sizes', (select data from sizes_agg),
    'systems', (select data from systems_agg),
    'locations', (select data from locations_agg),
    'stats', (select data from stats_agg)
  );
$$;

revoke all on function public.get_miniature_facets() from public;
grant execute on function public.get_miniature_facets() to anon, authenticated;

notify pgrst, 'reload schema';

-- 18. Activity & Library Badge Counts on Contributor Profiles
create index if not exists idx_forum_posts_author_id
  on public.forum_posts (author_id);

create index if not exists idx_forum_comments_author_id
  on public.forum_comments (author_id);

create index if not exists idx_game_signups_user_confirmed
  on public.game_signups (user_id)
  where status = 'confirmed';

create index if not exists idx_loans_status_returned
  on public.loans (borrower_id, miniature_id)
  where status = 'returned';

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          where l.status = 'returned'
            and (
              l.borrower_id = p.id
              or exists (
                select 1
                from public.miniatures m
                where m.id = l.miniature_id
                  and (
                    m.owner_id = p.id
                    or (
                      m.owner_id is null
                      and lower(btrim(m.owner)) = lower(btrim(p.username))
                    )
                  )
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;
-- 19. Count Only Lender-Side Completed Loans on Contributor Profiles
create index if not exists idx_loans_miniature_returned
  on public.loans (miniature_id)
  where status = 'returned';

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          join public.miniatures m on m.id = l.miniature_id
          where l.status = 'returned'
            and (
              m.owner_id = p.id
              or (
                m.owner_id is null
                and lower(btrim(m.owner)) = lower(btrim(p.username))
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

-- 19. Improved Contributor Locations, Local Game Store & Custom Exchange Preferences (#57)
alter table public.profiles
  add column if not exists location_place_id text,
  add column if not exists local_game_store text,
  add column if not exists exchange_notes text;

alter table public.profiles
  drop constraint if exists profiles_location_place_id_len,
  drop constraint if exists profiles_local_game_store_len,
  drop constraint if exists profiles_exchange_notes_len;

alter table public.profiles
  add constraint profiles_location_place_id_len
    check (location_place_id is null or length(location_place_id) <= 80),
  add constraint profiles_local_game_store_len
    check (local_game_store is null or length(local_game_store) <= 120),
  add constraint profiles_exchange_notes_len
    check (exchange_notes is null or length(exchange_notes) <= 240);

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'location_place_id', p.location_place_id,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'local_game_store', p.local_game_store,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'exchange_notes', p.exchange_notes,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          join public.miniatures m on m.id = l.miniature_id
          where l.status = 'returned'
            and (
              m.owner_id = p.id
              or (
                m.owner_id is null
                and lower(btrim(m.owner)) = lower(btrim(p.username))
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

drop function if exists public.update_own_profile_details(text, text, text, text, text[], text, text[], text[]);

create or replace function public.update_own_profile_details(
  p_location_country text default null,
  p_location_region text default null,
  p_location_city text default null,
  p_pickup_hubs text default null,
  p_exchange_preferences text[] default '{}',
  p_bio text default null,
  p_favorite_systems text[] default '{}',
  p_specialties text[] default '{}',
  p_location_place_id text default null,
  p_local_game_store text default null,
  p_exchange_notes text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_place_id text := nullif(btrim(coalesce(p_location_place_id, '')), '');
  v_country text := nullif(btrim(coalesce(p_location_country, '')), '');
  v_region text := nullif(btrim(coalesce(p_location_region, '')), '');
  v_city text := nullif(btrim(coalesce(p_location_city, '')), '');
  v_lgs text := nullif(btrim(coalesce(p_local_game_store, '')), '');
  v_hubs text := nullif(btrim(coalesce(p_pickup_hubs, '')), '');
  v_exchange_notes text := nullif(btrim(coalesce(p_exchange_notes, '')), '');
  v_bio text := nullif(btrim(coalesce(p_bio, '')), '');
  v_exchange text[];
  v_specialties text[];
  v_systems text[];
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_place_id is not null and length(v_place_id) > 80 then
    raise exception 'Place ID must be 80 characters or fewer.' using errcode = '22023';
  end if;

  if v_country is not null and length(v_country) > 60 then
    raise exception 'Country must be 60 characters or fewer.' using errcode = '22023';
  end if;

  if v_region is not null and length(v_region) > 80 then
    raise exception 'Region must be 80 characters or fewer.' using errcode = '22023';
  end if;

  if v_city is not null and length(v_city) > 80 then
    raise exception 'City or postal prefix must be 80 characters or fewer.' using errcode = '22023';
  end if;

  if v_lgs is not null and length(v_lgs) > 120 then
    raise exception 'Local game store must be 120 characters or fewer.' using errcode = '22023';
  end if;

  if v_hubs is not null and length(v_hubs) > 160 then
    raise exception 'Pickup hubs must be 160 characters or fewer.' using errcode = '22023';
  end if;

  if v_exchange_notes is not null and length(v_exchange_notes) > 240 then
    raise exception 'Custom exchange preferences must be 240 characters or fewer.' using errcode = '22023';
  end if;

  if v_bio is not null and length(v_bio) > 300 then
    raise exception 'Bio must be 300 characters or fewer.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct val order by val), '{}')
  into v_exchange
  from unnest(coalesce(p_exchange_preferences, '{}')) as val
  where val in ('local_pickup', 'local_game_store', 'willing_to_ship', 'known_players_only');

  select coalesce(array_agg(distinct val order by val), '{}')
  into v_specialties
  from unnest(coalesce(p_specialties, '{}')) as val
  where val in ('painter', '3d_printer', 'dm', 'terrain_builder', 'sculptor', 'collector');

  select coalesce(array_agg(distinct btrim(val) order by btrim(val)), '{}')
  into v_systems
  from unnest(coalesce(p_favorite_systems, '{}')) as val
  where btrim(coalesce(val, '')) <> ''
    and length(btrim(val)) <= 80;

  update public.profiles
  set
    location_place_id = v_place_id,
    location_country = v_country,
    location_region = v_region,
    location_city = v_city,
    local_game_store = v_lgs,
    pickup_hubs = v_hubs,
    exchange_preferences = v_exchange,
    exchange_notes = v_exchange_notes,
    bio = v_bio,
    favorite_systems = v_systems,
    specialties = v_specialties
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_profile_details(text, text, text, text, text[], text, text[], text[], text, text, text) from public, anon, authenticated;
grant execute on function public.update_own_profile_details(text, text, text, text, text[], text, text[], text[], text, text, text) to authenticated;

notify pgrst, 'reload schema';


-- ============================================================================
-- Username Symbols & Emoji Rejection (#70)
-- ============================================================================

alter table public.profiles
  add column if not exists show_username_symbol boolean not null default true,
  add column if not exists username_symbol text;

alter table public.profiles
  drop constraint if exists profiles_username_symbol_check;

alter table public.profiles
  add constraint profiles_username_symbol_check
    check (username_symbol is null or username_symbol ~ '^[a-z0-9_]{1,64}$');

create or replace function public.update_own_username(new_username text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := btrim(coalesce(new_username, ''));
  v_profile public.profiles;
  v_old_username text;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if length(v_clean) < 2 or length(v_clean) > 40 then
    raise exception 'Username must be between 2 and 40 characters.' using errcode = '22023';
  end if;

  if position('@' in v_clean) > 0 then
    raise exception 'Username cannot contain "@".' using errcode = '22023';
  end if;

  if v_clean ~ '[[:cntrl:]]' then
    raise exception 'Username contains invalid control characters.' using errcode = '22023';
  end if;

  if v_clean ~ E'[\u200D\u20E3\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\U0001F000-\U0001FAFF]' then
    raise exception 'Username cannot contain emojis.' using errcode = '22023';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  v_old_username := v_profile.username;

  if v_old_username = v_clean then
    return v_profile;
  end if;

  if exists (
    select 1
    from public.profiles
    where id <> v_uid
      and lower(btrim(username)) = lower(v_clean)
  ) then
    raise exception 'That username is already taken.' using errcode = '23505';
  end if;

  update public.profiles
  set username = v_clean
  where id = v_uid
  returning * into v_profile;

  update public.miniatures
  set owner = v_clean,
      owner_id = v_uid
  where owner_id = v_uid
     or (owner_id is null and lower(btrim(owner)) = lower(btrim(v_old_username)));

  update public.loans
  set borrower_name = v_clean
  where borrower_id = v_uid
     or (borrower_id is null and lower(btrim(borrower_name)) = lower(btrim(v_old_username)));

  return v_profile;
end;
$$;

revoke all on function public.update_own_username(text) from public, anon, authenticated;
grant execute on function public.update_own_username(text) to authenticated;

create or replace function public.update_own_username_symbol(
  p_show_username_symbol boolean default true,
  p_username_symbol text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_symbol text := nullif(btrim(coalesce(p_username_symbol, '')), '');
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_symbol is not null and v_symbol !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'Invalid username symbol.' using errcode = '22023';
  end if;

  update public.profiles
  set
    show_username_symbol = coalesce(p_show_username_symbol, true),
    username_symbol = v_symbol
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_username_symbol(boolean, text) from public, anon, authenticated;
grant execute on function public.update_own_username_symbol(boolean, text) to authenticated;

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'role', case
          when p.is_admin or p.role = 'admin' then 'admin'
          when p.role = 'community_admin' then 'community_admin'
          else 'contributor'
        end,
        'show_username_symbol', coalesce(p.show_username_symbol, true),
        'username_symbol', p.username_symbol,
        'location_place_id', p.location_place_id,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'local_game_store', p.local_game_store,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'exchange_notes', p.exchange_notes,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'miniatures_total_count', coalesce(mini_stats.total_count, 0),
        'terrain_total_count', coalesce(mini_stats.terrain_count, 0),
        'all_miniatures_painted', coalesce(mini_stats.all_painted, false),
        'menagerie_types_count', coalesce(mini_stats.menagerie_types_count, 0),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          join public.miniatures m on m.id = l.miniature_id
          where l.status = 'returned'
            and (
              m.owner_id = p.id
              or (
                m.owner_id is null
                and lower(btrim(m.owner)) = lower(btrim(p.username))
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  left join lateral (
    select
      coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as total_count,
      coalesce(
        sum(greatest(1, coalesce(m.quantity, 1)))
          filter (where btrim(coalesce(m.creature_type, '')) = 'Terrain'),
        0
      )::int as terrain_count,
      (
        count(*) > 0
        and bool_and('painted' = any(coalesce(m.tags, array[]::text[])))
      ) as all_painted,
      count(distinct btrim(m.creature_type)) filter (
        where btrim(coalesce(m.creature_type, '')) in (
          'Aberration',
          'Beast',
          'Celestial',
          'Construct',
          'Dragon',
          'Elemental',
          'Fey',
          'Fiend',
          'Giant',
          'Humanoid',
          'Monstrosity',
          'Ooze',
          'Plant',
          'Undead'
        )
      )::int as menagerie_types_count
    from public.miniatures m
    where coalesce(m.is_active, true) = true
      and (
        m.owner_id = p.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(p.username))
        )
      )
  ) mini_stats on true
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

notify pgrst, 'reload schema';


-- ============================================================================
-- Multiple Images per Miniature (#80)
-- ============================================================================

alter table public.miniatures
  add column if not exists additional_images jsonb not null default '[]'::jsonb;

alter table public.miniatures
  drop constraint if exists miniatures_additional_images_check;

alter table public.miniatures
  add constraint miniatures_additional_images_check
    check (
      jsonb_typeof(additional_images) = 'array'
      and jsonb_array_length(additional_images) <= 10
    );

notify pgrst, 'reload schema';


-- ============================================================================
-- Rename Painting Contest Winner Badges to contest_1..contest_6
-- ============================================================================

alter table public.painting_contests
  alter column badge_id set default 'contest_1';

update public.painting_contests
set badge_id = case btrim(badge_id)
  when 'contest_winner' then 'contest_1'
  when 'mini_painter' then 'contest_2'
  when 'brush_virtuoso' then 'contest_3'
  when 'color_alchemist' then 'contest_4'
  when 'brushstroke_banner' then 'contest_5'
  when 'golden_brush' then 'contest_6'
  else badge_id
end
where btrim(badge_id) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
);

update public.profiles p
set
  badges = coalesce(
    (
      select array_agg(distinct mapped.badge_id order by mapped.badge_id)
      from (
        select case btrim(b)
          when 'contest_winner' then 'contest_1'
          when 'mini_painter' then 'contest_2'
          when 'brush_virtuoso' then 'contest_3'
          when 'color_alchemist' then 'contest_4'
          when 'brushstroke_banner' then 'contest_5'
          when 'golden_brush' then 'contest_6'
          else b
        end as badge_id
        from unnest(p.badges) as b
      ) as mapped
    ),
    '{}'::text[]
  ),
  featured_badge = case btrim(coalesce(p.featured_badge, ''))
    when 'contest_winner' then 'contest_1'
    when 'mini_painter' then 'contest_2'
    when 'brush_virtuoso' then 'contest_3'
    when 'color_alchemist' then 'contest_4'
    when 'brushstroke_banner' then 'contest_5'
    when 'golden_brush' then 'contest_6'
    else p.featured_badge
  end,
  profile_title = case btrim(coalesce(p.profile_title, ''))
    when 'contest_winner' then 'contest_1'
    when 'mini_painter' then 'contest_2'
    when 'brush_virtuoso' then 'contest_3'
    when 'color_alchemist' then 'contest_4'
    when 'brushstroke_banner' then 'contest_5'
    when 'golden_brush' then 'contest_6'
    else p.profile_title
  end
where exists (
  select 1
  from unnest(coalesce(p.badges, '{}'::text[])) as b
  where btrim(b) in (
    'contest_winner',
    'mini_painter',
    'brush_virtuoso',
    'color_alchemist',
    'brushstroke_banner',
    'golden_brush'
  )
)
or btrim(coalesce(p.featured_badge, '')) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
)
or btrim(coalesce(p.profile_title, '')) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
);

create or replace function public.get_winning_miniatures()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'miniature_id', e.miniature_id,
        'contest_id', c.id,
        'contest_title', c.title,
        'contest_theme', c.theme,
        'badge_id', coalesce(nullif(btrim(c.badge_id), ''), 'contest_1'),
        'winner_name', coalesce(c.winner_name, e.author_name),
        'completed_at', c.updated_at
      )
      order by c.updated_at desc
    ),
    '[]'::jsonb
  )
  from public.painting_contests c
  join public.painting_contest_entries e on e.id = c.winner_entry_id
  where c.status = 'completed'
    and c.winner_entry_id is not null
    and e.miniature_id is not null;
$$;

revoke all on function public.get_winning_miniatures() from public, anon, authenticated;
grant execute on function public.get_winning_miniatures() to anon, authenticated;

-- Per-user follows so collectors can follow other contributors and see them first in the owner filter.
create table if not exists public.user_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  followed_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, followed_user_id),
  constraint user_follows_no_self check (user_id <> followed_user_id)
);

create index if not exists idx_user_follows_followed_user_id
  on public.user_follows (followed_user_id);

alter table public.user_follows enable row level security;

drop policy if exists "Users can view own follows" on public.user_follows;
create policy "Users can view own follows"
  on public.user_follows
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can add own follows" on public.user_follows;
create policy "Users can add own follows"
  on public.user_follows
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and user_id <> followed_user_id);

drop policy if exists "Users can remove own follows" on public.user_follows;
create policy "Users can remove own follows"
  on public.user_follows
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_follows from public, anon;
grant select, insert, delete on public.user_follows to authenticated;

-- Customizable painting contest badges (label & tooltip) and single active contest enforcement (#61).
alter table public.painting_contests
  add column if not exists badge_label text not null default '',
  add column if not exists badge_tooltip text not null default '';

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_badge_label_length;
alter table public.painting_contests
  add constraint chk_painting_contests_badge_label_length
  check (char_length(btrim(badge_label)) <= 50);

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_badge_tooltip_length;
alter table public.painting_contests
  add constraint chk_painting_contests_badge_tooltip_length
  check (char_length(btrim(badge_tooltip)) <= 200);

create or replace function public.get_winning_miniatures()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'miniature_id', e.miniature_id,
        'contest_id', c.id,
        'contest_title', c.title,
        'contest_theme', c.theme,
        'badge_id', coalesce(nullif(btrim(c.badge_id), ''), 'contest_1'),
        'badge_label', btrim(coalesce(c.badge_label, '')),
        'badge_tooltip', btrim(coalesce(c.badge_tooltip, '')),
        'winner_name', coalesce(c.winner_name, e.author_name),
        'completed_at', c.updated_at
      )
      order by c.updated_at desc
    ),
    '[]'::jsonb
  )
  from public.painting_contests c
  join public.painting_contest_entries e on e.id = c.winner_entry_id
  where c.status = 'completed'
    and c.winner_entry_id is not null
    and e.miniature_id is not null;
$$;

revoke all on function public.get_winning_miniatures() from public, anon, authenticated;
grant execute on function public.get_winning_miniatures() to anon, authenticated;

create or replace function private.enforce_single_active_painting_contest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or old.status = 'completed')
    and new.status in ('open', 'voting')
    and (new.voting_end_at is null or new.voting_end_at > now())
  then
    perform pg_advisory_xact_lock(hashtext('public.painting_contests.single_active'));

    if exists (
      select 1
      from public.painting_contests c
      where c.id is distinct from new.id
        and c.status in ('open', 'voting')
        and (c.voting_end_at is null or c.voting_end_at > now())
    ) then
      raise exception 'Only one painting contest can be active at a time.'
        using errcode = '23505';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_painting_contests_single_active on public.painting_contests;
create trigger trg_painting_contests_single_active
  before insert or update of status on public.painting_contests
  for each row
  execute function private.enforce_single_active_painting_contest();

notify pgrst, 'reload schema';

-- Harden miniature search indexes, convert search_miniatures to single-pass CTE,
-- and return filtered stats so the stats bar stays accurate under server search (#1, #65).
-- Note: old duplicate/superseded indexes can be removed manually in SQL Editor once verified:
--   drop index if exists public.idx_miniatures_tags_gin;
--   drop index if exists public.idx_miniatures_fts;
--   drop index if exists public.idx_miniatures_name_trgm;
--   drop index if exists public.idx_miniatures_subtitle_trgm;
--   drop index if exists public.idx_miniatures_notes_trgm;
--   drop index if exists public.idx_miniatures_creature_type;
--   drop index if exists public.idx_miniatures_size;
--   drop index if exists public.idx_miniatures_system;

-- 1. Add trigger-maintained search_text and search_tsv columns
-- (Avoid GENERATED STORED because array_to_string is STABLE, not IMMUTABLE.)
create schema if not exists private;

alter table public.miniatures
  add column if not exists search_text text not null default '',
  add column if not exists search_tsv tsvector;

create or replace function private.sync_miniature_search_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := lower(
    concat_ws(
      ' ',
      nullif(btrim(coalesce(new.name, '')), ''),
      nullif(btrim(coalesce(new.owner, '')), ''),
      nullif(btrim(coalesce(new.creature_type, '')), ''),
      nullif(btrim(coalesce(new.size, '')), ''),
      nullif(btrim(coalesce(new.system, '')), ''),
      nullif(btrim(coalesce(new.subtitle, '')), ''),
      nullif(btrim(coalesce(new.notes, '')), ''),
      nullif(btrim(coalesce(new.location_override, '')), ''),
      nullif(btrim(pg_catalog.array_to_string(coalesce(new.tags, array[]::text[]), ' ')), '')
    )
  );
  new.search_tsv := pg_catalog.to_tsvector('simple', new.search_text);
  return new;
end;
$$;

create or replace trigger trg_miniatures_sync_search
  before insert or update of name, owner, creature_type, size, system, subtitle, notes, location_override, tags
  on public.miniatures
  for each row
  execute function private.sync_miniature_search_columns();

-- Backfill existing rows that have not been indexed yet
update public.miniatures m
set
  search_text = lower(
    concat_ws(
      ' ',
      nullif(btrim(coalesce(m.name, '')), ''),
      nullif(btrim(coalesce(m.owner, '')), ''),
      nullif(btrim(coalesce(m.creature_type, '')), ''),
      nullif(btrim(coalesce(m.size, '')), ''),
      nullif(btrim(coalesce(m.system, '')), ''),
      nullif(btrim(coalesce(m.subtitle, '')), ''),
      nullif(btrim(coalesce(m.notes, '')), ''),
      nullif(btrim(coalesce(m.location_override, '')), ''),
      nullif(btrim(pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ')), '')
    )
  ),
  search_tsv = pg_catalog.to_tsvector(
    'simple',
    lower(
      concat_ws(
        ' ',
        nullif(btrim(coalesce(m.name, '')), ''),
        nullif(btrim(coalesce(m.owner, '')), ''),
        nullif(btrim(coalesce(m.creature_type, '')), ''),
        nullif(btrim(coalesce(m.size, '')), ''),
        nullif(btrim(coalesce(m.system, '')), ''),
        nullif(btrim(coalesce(m.subtitle, '')), ''),
        nullif(btrim(coalesce(m.notes, '')), ''),
        nullif(btrim(coalesce(m.location_override, '')), ''),
        nullif(btrim(pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ')), '')
      )
    )
  )
where m.search_tsv is null;

-- 2. Create clean aligned indexes on public.miniatures
create index if not exists idx_miniatures_search_trgm
  on public.miniatures using gin (search_text public.gin_trgm_ops);

create index if not exists idx_miniatures_search_tsv
  on public.miniatures using gin (search_tsv);

create index if not exists idx_miniatures_creature_type_lower
  on public.miniatures (lower(btrim(creature_type)))
  where creature_type is not null;

create index if not exists idx_miniatures_size_lower
  on public.miniatures (lower(btrim(size)))
  where size is not null;

create index if not exists idx_miniatures_system_lower
  on public.miniatures (lower(btrim(system)))
  where system is not null;

-- 3. Single-pass search_miniatures returning filtered stats (preserving 13-arg signature)
create or replace function public.search_miniatures(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_escaped_query text := '';
  v_creature_type text := nullif(btrim(coalesce(p_creature_type, '')), '');
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
  v_system text := nullif(btrim(coalesce(p_system, '')), '');
  v_location text := nullif(lower(btrim(coalesce(p_location, ''))), '');
  v_availability text := nullif(lower(btrim(coalesce(p_availability, ''))), '');
  v_tag_mode text := case when lower(btrim(coalesce(p_tag_mode, 'and'))) = 'or' then 'or' else 'and' end;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'name-asc')));
  v_page_size integer := least(greatest(coalesce(p_page_size, 100), 1), 500);
  v_owners text[];
  v_tags text[];
  v_has_ids boolean := p_ids is not null;
  v_requested_page integer := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  if v_query is not null then
    v_escaped_query := pg_catalog.regexp_replace(v_query, '([\\%_])', '\\\1', 'g');
  end if;

  if p_owners is not null then
    select coalesce(array_agg(distinct lower(btrim(o))), array[]::text[])
    into v_owners
    from unnest(p_owners) as o
    where btrim(coalesce(o, '')) <> '';
  else
    v_owners := array[]::text[];
  end if;

  if p_tags is not null then
    select coalesce(array_agg(distinct lower(btrim(tg))), array[]::text[])
    into v_tags
    from unnest(p_tags) as tg
    where btrim(coalesce(tg, '')) <> '';
  else
    v_tags := array[]::text[];
  end if;

  if v_has_ids and cardinality(p_ids) = 0 then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'total_count', 0,
      'page', 1,
      'page_size', v_page_size,
      'total_pages', 1,
      'stats', jsonb_build_object(
        'unique_count', 0,
        'total_units', 0,
        'painted_count', 0,
        'lendable_count', 0,
        'display_only_count', 0,
        'available_count', 0,
        'borrowed_count', 0,
        'borrowed_units', 0
      )
    );
  end if;

  with filtered as (
    select
      m.*,
      greatest(1, coalesce(m.quantity, 1)) as _qty,
      coalesce(m.lendable, true) as _lendable,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as _borrowed_qty
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
    where (not v_has_ids or m.id = any(p_ids))
      and (
        cardinality(v_owners) = 0
        or lower(btrim(m.owner)) = any(v_owners)
      )
      and (v_creature_type is null or lower(btrim(m.creature_type)) = lower(v_creature_type))
      and (v_size is null or lower(btrim(m.size)) = lower(v_size))
      and (v_system is null or lower(btrim(m.system)) = lower(v_system))
      and (
        v_location is null
        or lower(btrim(coalesce(
          nullif(btrim(m.location_override), ''),
          nullif(btrim(concat_ws(
            ', ',
            nullif(btrim(pr.location_city), ''),
            case
              when lower(btrim(coalesce(pr.location_region, ''))) = lower(btrim(coalesce(pr.location_city, '')))
                then null
              else nullif(btrim(pr.location_region), '')
            end,
            nullif(btrim(pr.location_country), '')
          )), ''),
          ''
        ))) = v_location
      )
      and (
        v_availability is null
        or (v_availability = 'display-only' and coalesce(m.lendable, true) = false)
        or (
          v_availability = 'available'
          and coalesce(m.lendable, true) = true
          and greatest(0, coalesce(m.quantity, 1) - coalesce(ma.borrowed_quantity, 0)) > 0
        )
        or (
          v_availability = 'borrowed'
          and coalesce(m.lendable, true) = true
          and coalesce(ma.borrowed_quantity, 0) > 0
        )
      )
      and (
        cardinality(v_tags) = 0
        or (v_tag_mode = 'or' and coalesce(m.tags, array[]::text[]) && v_tags)
        or (v_tag_mode = 'and' and coalesce(m.tags, array[]::text[]) @> v_tags)
      )
      and (
        v_query is null
        or m.search_tsv @@ pg_catalog.plainto_tsquery('simple', v_query)
        or m.search_text like '%' || lower(v_escaped_query) || '%' escape '\'
      )
  ),
  summary as (
    select
      count(*)::bigint as total_count,
      jsonb_build_object(
        'unique_count', count(*)::int,
        'total_units', coalesce(sum(_qty), 0)::int,
        'painted_count', coalesce(sum(_qty) filter (where 'painted' = any(coalesce(tags, array[]::text[]))), 0)::int,
        'lendable_count', coalesce(sum(_qty) filter (where _lendable), 0)::int,
        'display_only_count', coalesce(sum(_qty) filter (where not _lendable), 0)::int,
        'available_count', coalesce(sum(greatest(0, _qty - _borrowed_qty)) filter (where _lendable), 0)::int,
        'borrowed_count', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int,
        'borrowed_units', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int
      ) as stats
    from filtered
  ),
  paging as (
    select
      total_count,
      stats,
      greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer) as total_pages,
      least(
        v_requested_page,
        greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer)
      ) as clamped_page
    from summary
  ),
  paged as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort_by = 'name-desc' then lower(f.name) end desc,
          case when v_sort_by = 'newest' then f.created_at end desc,
          case when v_sort_by = 'owner-asc' then lower(f.owner) end asc,
          lower(f.name) asc,
          f.id asc
      ) as _rn
    from filtered f
    order by _rn
    limit v_page_size
    offset ((select clamped_page from paging) - 1) * v_page_size
  )
  select jsonb_build_object(
    'items', coalesce(
      (
        select jsonb_agg(
          pg_catalog.to_jsonb(paged) - 'search_text' - 'search_tsv' - '_qty' - '_lendable' - '_borrowed_qty' - '_rn'
          order by paged._rn
        )
        from paged
      ),
      '[]'::jsonb
    ),
    'total_count', (select total_count from paging),
    'page', (select clamped_page from paging),
    'page_size', v_page_size,
    'total_pages', (select total_pages from paging),
    'stats', (select stats from paging)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) from public;
grant execute on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) to anon, authenticated;

notify pgrst, 'reload schema';

-- Single open community invite codes for instant contributor approval (#11).

create table if not exists public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text,
  max_uses integer,
  uses_count integer not null default 0,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint invite_codes_code_format check (code = upper(btrim(code)) and code ~ '^[A-Z0-9][A-Z0-9_-]{3,31}$'),
  constraint invite_codes_label_len check (label is null or length(label) <= 80),
  constraint invite_codes_max_uses_pos check (max_uses is null or max_uses >= 1),
  constraint invite_codes_uses_nonneg check (uses_count >= 0)
);

create index if not exists idx_invite_codes_active_created_at
  on public.invite_codes (is_active, created_at desc);

create index if not exists idx_invite_codes_created_by
  on public.invite_codes (created_by)
  where created_by is not null;

alter table public.profiles
  add column if not exists invited_by_code_id uuid references public.invite_codes(id) on delete set null;

create index if not exists idx_profiles_invited_by_code_id
  on public.profiles (invited_by_code_id)
  where invited_by_code_id is not null;

-- RLS: moderators and admins only
alter table public.invite_codes enable row level security;

revoke all on table public.invite_codes from public, anon;
grant select, insert, update, delete on table public.invite_codes to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'invite_codes'
      and policyname = 'Moderators can view invite codes'
  ) then
    create policy "Moderators can view invite codes"
      on public.invite_codes
      for select
      to authenticated
      using (public.is_community_admin_or_above());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'invite_codes'
      and policyname = 'Moderators can create invite codes'
  ) then
    create policy "Moderators can create invite codes"
      on public.invite_codes
      for insert
      to authenticated
      with check (public.is_community_admin_or_above());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'invite_codes'
      and policyname = 'Moderators can update invite codes'
  ) then
    create policy "Moderators can update invite codes"
      on public.invite_codes
      for update
      to authenticated
      using (public.is_community_admin_or_above())
      with check (public.is_community_admin_or_above());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'invite_codes'
      and policyname = 'Moderators can delete invite codes'
  ) then
    create policy "Moderators can delete invite codes"
      on public.invite_codes
      for delete
      to authenticated
      using (public.is_community_admin_or_above());
  end if;
end;
$$;

-- Update handle_new_user() to atomically redeem an invite code supplied in signup metadata
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived_username text;
  is_first_user boolean;
  v_real_email boolean;
  v_confirmed_at timestamptz;
  v_pending_email text;
  v_invite_code text;
  v_invite_code_id uuid;
begin
  derived_username := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adventurer'
  );

  v_real_email := private.is_real_email(new.email);
  v_confirmed_at := case when v_real_email then new.email_confirmed_at else null end;

  v_pending_email := case
    when private.is_real_email(new.email_change)
      and lower(btrim(new.email_change)) is distinct from lower(btrim(coalesce(new.email, '')))
    then lower(btrim(new.email_change))
    else null
  end;

  select not exists (select 1 from public.profiles) into is_first_user;

  v_invite_code := nullif(upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', ''))), '');
  if v_invite_code is not null and not is_first_user then
    update public.invite_codes
    set uses_count = uses_count + 1
    where code = v_invite_code
      and is_active = true
      and (expires_at is null or expires_at > now())
      and (max_uses is null or uses_count < max_uses)
    returning id into v_invite_code_id;
  end if;

  insert into public.profiles (
    id,
    username,
    email,
    email_confirmed_at,
    pending_email,
    approved,
    is_admin,
    invited_by_code_id
  )
  values (
    new.id,
    derived_username,
    new.email,
    v_confirmed_at,
    v_pending_email,
    (is_first_user or v_invite_code_id is not null),
    is_first_user,
    v_invite_code_id
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Lightweight boolean check before calling auth.signUp (leaks zero metadata)
create or replace function public.validate_invite_code(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.invite_codes ic
    where ic.code = upper(btrim(coalesce(p_code, '')))
      and ic.is_active = true
      and (ic.expires_at is null or ic.expires_at > now())
      and (ic.max_uses is null or ic.uses_count < ic.max_uses)
  );
$$;

revoke all on function public.validate_invite_code(text) from public;
grant execute on function public.validate_invite_code(text) to anon, authenticated;

-- Atomic redemption for existing pending signed-in users
create or replace function public.redeem_invite_code(p_code text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := nullif(upper(btrim(coalesce(p_code, ''))), '');
  v_code_id uuid;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  if coalesce(v_profile.is_blocked, false) then
    raise exception 'Your account is blocked.' using errcode = '42501';
  end if;

  if coalesce(v_profile.approved, false) then
    return v_profile;
  end if;

  if v_code is null then
    raise exception 'Invalid, expired, or fully used invite code.' using errcode = '22023';
  end if;

  update public.invite_codes
  set uses_count = uses_count + 1
  where code = v_code
    and is_active = true
    and (expires_at is null or expires_at > now())
    and (max_uses is null or uses_count < max_uses)
  returning id into v_code_id;

  if v_code_id is null then
    raise exception 'Invalid, expired, or fully used invite code.' using errcode = '22023';
  end if;

  update public.profiles
  set
    approved = true,
    invited_by_code_id = v_code_id
  where id = v_uid
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.redeem_invite_code(text) from public, anon;
grant execute on function public.redeem_invite_code(text) to authenticated;

notify pgrst, 'reload schema';


-- Restrict invite codes to Super Admin, add private vs. public miniature visibility (#62),
-- allow unapproved unblocked users up to 5 private non-lendable images,
-- and require at least 1 upload before manual contributor approval.

-- 1. Restrict public.invite_codes RLS policies to Super Admin only
alter policy "Moderators can view invite codes"
  on public.invite_codes
  using (public.is_admin_user());

alter policy "Moderators can create invite codes"
  on public.invite_codes
  with check (public.is_admin_user());

alter policy "Moderators can update invite codes"
  on public.invite_codes
  using (public.is_admin_user())
  with check (public.is_admin_user());

alter policy "Moderators can delete invite codes"
  on public.invite_codes
  using (public.is_admin_user());

-- 2. Add is_public visibility column, private-not-lendable constraint, and partial index
alter table public.miniatures
  add column if not exists is_public boolean not null default true;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.miniatures'::regclass
      and conname = 'miniatures_private_not_lendable'
  ) then
    alter table public.miniatures
      add constraint miniatures_private_not_lendable
      check (is_public = true or lendable = false);
  end if;
end;
$$;

create index if not exists idx_miniatures_is_public_private
  on public.miniatures (owner_id, created_by)
  where is_public = false;

-- 3. Auth helper for unblocked authenticated users & updated can_manage_miniature
create or replace function public.is_authenticated_unblocked_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.is_blocked, false) = false
  );
$$;

revoke all on function public.is_authenticated_unblocked_user() from public, anon;
grant execute on function public.is_authenticated_unblocked_user() to authenticated;

create or replace function public.can_manage_miniature(
  mini_created_by uuid,
  mini_owner text,
  mini_owner_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.is_blocked, false) = false
      and (
        (coalesce(p.approved, false) = true and (coalesce(p.is_admin, false) = true or p.role = 'admin'))
        or (mini_owner_id is not null and mini_owner_id = (select auth.uid()))
        or (mini_created_by is not null and mini_created_by = (select auth.uid()))
        or (
          mini_owner_id is null
          and mini_owner is not null
          and lower(btrim(p.username)) = lower(btrim(mini_owner))
        )
      )
  );
$$;

-- 4. Update RLS policies on public.miniatures and storage.objects (using ALTER POLICY)
alter policy "Public can view miniatures"
  on public.miniatures
  using (
    (is_active = true and is_public = true)
    or public.is_community_admin_or_above()
    or public.can_manage_miniature(created_by, owner, owner_id)
  );

alter policy "Approved users can add miniatures"
  on public.miniatures
  with check (
    public.is_authenticated_unblocked_user()
    and (is_public = true or lendable = false)
    and (
      (
        public.is_approved_user()
        and (public.is_admin_user() or created_by = (select auth.uid()))
      )
      or (
        not public.is_approved_user()
        and created_by = (select auth.uid())
        and is_public = false
        and lendable = false
      )
    )
  );

alter policy "Approved users can update miniatures"
  on public.miniatures
  using (public.can_manage_miniature(created_by, owner, owner_id))
  with check (
    public.can_manage_miniature(created_by, owner, owner_id)
    and (is_public = true or lendable = false)
    and (
      public.is_approved_user()
      or (is_public = false and lendable = false)
    )
  );

alter policy "Approved users can upload miniature images"
  on storage.objects
  with check (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

alter policy "Approved users can update miniature images"
  on storage.objects
  using (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

alter policy "Approved users can delete miniature images"
  on storage.objects
  using (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

-- 5. Trigger enforcing private-not-lendable and unapproved 5-image cap
create or replace function private.enforce_unapproved_miniature_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_new_images integer := 1;
  v_existing_images integer := 0;
begin
  if v_uid is null then
    if coalesce(new.is_public, true) = false then
      new.lendable := false;
    end if;
    return new;
  end if;

  select p.approved, p.username, p.is_blocked
  into v_profile
  from public.profiles p
  where p.id = v_uid;

  if not found or coalesce(v_profile.is_blocked, false) then
    raise exception 'Account is blocked or unavailable.' using errcode = '42501';
  end if;

  if coalesce(new.is_public, true) = false then
    new.lendable := false;
  end if;

  if not coalesce(v_profile.approved, false) then
    new.is_public := false;
    new.lendable := false;
    new.owner_id := v_uid;
    new.created_by := v_uid;
    new.owner := v_profile.username;

    v_new_images := 1 + case
      when new.additional_images is not null and pg_catalog.jsonb_typeof(new.additional_images) = 'array'
        then pg_catalog.jsonb_array_length(new.additional_images)
      else 0
    end;

    select coalesce(sum(
      1 + case
        when m.additional_images is not null and pg_catalog.jsonb_typeof(m.additional_images) = 'array'
          then pg_catalog.jsonb_array_length(m.additional_images)
        else 0
      end
    ), 0)::integer
    into v_existing_images
    from public.miniatures m
    where (m.owner_id = v_uid or m.created_by = v_uid)
      and (tg_op = 'INSERT' or m.id is distinct from old.id);

    if v_existing_images + v_new_images > 5 then
      raise exception 'Unapproved accounts can upload at most 5 private images.'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger trg_miniatures_enforce_unapproved_rules
  before insert or update
  on public.miniatures
  for each row
  execute function private.enforce_unapproved_miniature_rules();

-- 6. Block borrowing private miniatures and hide private miniatures from public RPCs
create or replace function public.request_loan_batch(
  p_items jsonb,
  p_needed_by date default null::date,
  p_note text default null::text
)
returns setof public.loans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_item jsonb;
  v_mini_id_text text;
  v_mini_id uuid;
  v_qty integer;
  v_requested jsonb := '{}'::jsonb;
  v_existing_qty integer;
  v_item_count integer;
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_owner_key text;
  v_owner_group record;
  v_group_id uuid;
  v_inserted_loan_id uuid;
  v_inserted_ids uuid[] := array[]::uuid[];
  v_owner_profile public.profiles;
  v_items_payload jsonb;
  v_bullets text;
  v_first_name text;
  v_first_qty integer;
  v_group_count integer;
  v_group_total_qty integer;
  v_subject text;
  v_body text;
  v_req_row record;
  v_owner_label text;
  v_first_owner_id uuid;
  v_first_created_by uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_approved_user() then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid;

  if not found or not v_profile.approved then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Borrow bag items must be a JSON array.' using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 100 then
    raise exception 'Borrow bag must contain between 1 and 100 items.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each borrow bag entry must be an object.' using errcode = '22023';
    end if;

    v_mini_id_text := btrim(coalesce(v_item ->> 'miniature_id', ''));
    begin
      v_mini_id := v_mini_id_text::uuid;
    exception when others then
      raise exception 'Invalid miniature_id in borrow bag.' using errcode = '22023';
    end;

    begin
      v_qty := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception 'Invalid quantity for miniature %.', v_mini_id using errcode = '22023';
    end;

    if v_qty is null or v_qty < 1 then
      raise exception 'Quantity must be at least 1 for miniature %.', v_mini_id using errcode = '22023';
    end if;

    v_existing_qty := coalesce((v_requested ->> v_mini_id::text)::integer, 0);
    v_requested := jsonb_set(
      v_requested,
      array[v_mini_id::text],
      to_jsonb(v_existing_qty + v_qty),
      true
    );
  end loop;

  create temp table if not exists _borrow_bag_stage (
    owner_key text not null,
    owner_label text not null,
    owner_id uuid,
    miniature_id uuid not null,
    miniature_name text not null,
    created_by uuid,
    quantity integer not null
  ) on commit drop;
  truncate table _borrow_bag_stage;

  for v_req_row in
    select key, value
    from jsonb_each_text(v_requested)
    order by key::uuid asc
  loop
    v_mini_id := v_req_row.key::uuid;
    v_qty := v_req_row.value::integer;

    select *
    into v_mini
    from public.miniatures
    where id = v_mini_id
    for update;

    if not found then
      raise exception 'Miniature not found (%).', v_mini_id using errcode = '22023';
    end if;

    if coalesce(v_mini.is_public, true) = false then
      raise exception '"%" is private and cannot be borrowed.', v_mini.name using errcode = '22023';
    end if;

    if v_mini.lendable = false then
      raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
    end if;

    if (
      (v_mini.owner_id is not null and v_mini.owner_id = v_uid)
      or (v_mini.owner_id is null and lower(btrim(coalesce(v_mini.owner, ''))) = lower(btrim(v_profile.username)))
      or (not v_profile.is_admin and v_mini.created_by is not null and v_mini.created_by = v_uid)
    ) then
      raise exception 'You cannot request to borrow your own miniature ("%").', v_mini.name using errcode = '42501';
    end if;

    select coalesce(sum(l.quantity), 0)::integer
    into v_borrowed
    from public.loans l
    where l.miniature_id = v_mini.id
      and l.status = 'active';

    v_available := greatest(0, v_mini.quantity - v_borrowed);
    if v_qty > v_available then
      raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
    end if;

    v_owner_label := coalesce(nullif(btrim(v_mini.owner), ''), 'Unknown');
    v_owner_key := coalesce(v_mini.owner_id::text, lower(v_owner_label));

    insert into _borrow_bag_stage (
      owner_key,
      owner_label,
      owner_id,
      miniature_id,
      miniature_name,
      created_by,
      quantity
    )
    values (
      v_owner_key,
      v_owner_label,
      v_mini.owner_id,
      v_mini.id,
      v_mini.name,
      v_mini.created_by,
      v_qty
    );
  end loop;

  for v_owner_group in
    select s.owner_key
    from _borrow_bag_stage s
    group by s.owner_key
    order by s.owner_key asc
  loop
    v_group_id := gen_random_uuid();
    v_owner_label := null;
    v_first_owner_id := null;
    v_first_created_by := null;
    v_first_name := null;
    v_first_qty := 1;
    v_group_count := 0;
    v_group_total_qty := 0;
    v_bullets := '';
    v_items_payload := '[]'::jsonb;

    for v_req_row in
      select *
      from _borrow_bag_stage s
      where s.owner_key = v_owner_group.owner_key
      order by lower(s.miniature_name) asc, s.miniature_name asc
    loop
      if v_owner_label is null then
        v_owner_label := v_req_row.owner_label;
        v_first_owner_id := v_req_row.owner_id;
        v_first_created_by := v_req_row.created_by;
        v_first_name := v_req_row.miniature_name;
        v_first_qty := v_req_row.quantity;
      end if;

      insert into public.loans (
        miniature_id,
        borrower_id,
        borrower_name,
        quantity,
        status,
        note,
        needed_by,
        request_group_id
      )
      values (
        v_req_row.miniature_id,
        v_uid,
        v_profile.username,
        v_req_row.quantity,
        'pending',
        v_clean_note,
        p_needed_by,
        v_group_id
      )
      returning id into v_inserted_loan_id;

      v_inserted_ids := array_append(v_inserted_ids, v_inserted_loan_id);
      v_group_count := v_group_count + 1;
      v_group_total_qty := v_group_total_qty + v_req_row.quantity;
      v_bullets := v_bullets || format(E'\n- %s (qty: %s)', v_req_row.miniature_name, v_req_row.quantity);
      v_items_payload := v_items_payload || jsonb_build_array(
        jsonb_build_object(
          'miniature_id', v_req_row.miniature_id,
          'miniature_name', v_req_row.miniature_name,
          'quantity', v_req_row.quantity
        )
      );
    end loop;

    select p.*
    into v_owner_profile
    from public.profiles p
    where (v_first_owner_id is not null and p.id = v_first_owner_id)
       or lower(btrim(p.username)) = lower(btrim(v_owner_label))
       or (v_first_created_by is not null and p.id = v_first_created_by)
    order by case
      when v_first_owner_id is not null and p.id = v_first_owner_id then 0
      when lower(btrim(p.username)) = lower(btrim(v_owner_label)) then 1
      else 2
    end
    limit 1;

    if found
      and v_owner_profile.id <> v_uid
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      if v_group_count = 1 then
        v_subject := format('Borrow request for %s', v_first_name);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_first_name,
          v_first_qty,
          case when p_needed_by is not null then format(E'\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      else
        v_subject := format('Borrow request for %s miniatures from %s', v_group_count, v_profile.username);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s miniatures (%s total):%s%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_group_count,
          v_group_total_qty,
          v_bullets,
          case when p_needed_by is not null then format(E'\n\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'request_group_id', v_group_id,
          'miniature_name', v_first_name,
          'quantity', v_first_qty,
          'owner_name', v_owner_label,
          'borrower_name', v_profile.username,
          'needed_by', p_needed_by,
          'note', v_clean_note,
          'item_count', v_group_count,
          'total_quantity', v_group_total_qty,
          'items', v_items_payload
        )
      );
    end if;
  end loop;

  return query
    select *
    from public.loans
    where id = any(v_inserted_ids)
    order by created_at asc, id asc;
end;
$$;

create or replace function public.get_shared_library(p_library_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lib public.user_libraries;
  v_owner_name text;
  v_mini_ids uuid[];
begin
  if p_library_id is null then
    return null;
  end if;

  select *
  into v_lib
  from public.user_libraries
  where id = p_library_id
    and is_public = true;

  if not found then
    return null;
  end if;

  select p.username
  into v_owner_name
  from public.profiles p
  where p.id = v_lib.user_id;

  select array_agg(i.miniature_id order by i.added_at asc)
  into v_mini_ids
  from public.user_library_items i
  join public.miniatures m on m.id = i.miniature_id
  where i.library_id = v_lib.id
    and coalesce(m.is_active, true) = true
    and coalesce(m.is_public, true) = true;

  return jsonb_build_object(
    'id', v_lib.id,
    'name', v_lib.name,
    'description', v_lib.description,
    'owner_name', coalesce(v_owner_name, ''),
    'is_public', true,
    'miniature_ids', coalesce(v_mini_ids, array[]::uuid[]),
    'updated_at', v_lib.updated_at
  );
end;
$$;

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'role', case
          when p.is_admin or p.role = 'admin' then 'admin'
          when p.role = 'community_admin' then 'community_admin'
          else 'contributor'
        end,
        'show_username_symbol', coalesce(p.show_username_symbol, true),
        'username_symbol', p.username_symbol,
        'location_place_id', p.location_place_id,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'local_game_store', p.local_game_store,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'exchange_notes', p.exchange_notes,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'miniatures_total_count', coalesce(mini_stats.total_count, 0),
        'terrain_total_count', coalesce(mini_stats.terrain_count, 0),
        'all_miniatures_painted', coalesce(mini_stats.all_painted, false),
        'menagerie_types_count', coalesce(mini_stats.menagerie_types_count, 0),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
                and coalesce(m.is_active, true) = true
                and coalesce(m.is_public, true) = true
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          join public.miniatures m on m.id = l.miniature_id
          where l.status = 'returned'
            and (
              m.owner_id = p.id
              or (
                m.owner_id is null
                and lower(btrim(m.owner)) = lower(btrim(p.username))
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  left join lateral (
    select
      coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as total_count,
      coalesce(
        sum(greatest(1, coalesce(m.quantity, 1)))
          filter (where btrim(coalesce(m.creature_type, '')) = 'Terrain'),
        0
      )::int as terrain_count,
      (
        count(*) > 0
        and bool_and('painted' = any(coalesce(m.tags, array[]::text[])))
      ) as all_painted,
      count(distinct btrim(m.creature_type)) filter (
        where btrim(coalesce(m.creature_type, '')) in (
          'Aberration',
          'Beast',
          'Celestial',
          'Construct',
          'Dragon',
          'Elemental',
          'Fey',
          'Fiend',
          'Giant',
          'Humanoid',
          'Monstrosity',
          'Ooze',
          'Plant',
          'Undead'
        )
      )::int as menagerie_types_count
    from public.miniatures m
    where coalesce(m.is_active, true) = true
      and coalesce(m.is_public, true) = true
      and (
        m.owner_id = p.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(p.username))
        )
      )
  ) mini_stats on true
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

-- 7. Add p_visibility filtering via search_miniatures_v2 and delegate 13-arg search_miniatures
create or replace function public.search_miniatures_v2(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100,
  p_visibility text default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_escaped_query text := '';
  v_creature_type text := nullif(btrim(coalesce(p_creature_type, '')), '');
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
  v_system text := nullif(btrim(coalesce(p_system, '')), '');
  v_location text := nullif(lower(btrim(coalesce(p_location, ''))), '');
  v_availability text := nullif(lower(btrim(coalesce(p_availability, ''))), '');
  v_visibility text := nullif(lower(btrim(coalesce(p_visibility, ''))), '');
  v_tag_mode text := case when lower(btrim(coalesce(p_tag_mode, 'and'))) = 'or' then 'or' else 'and' end;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'name-asc')));
  v_page_size integer := least(greatest(coalesce(p_page_size, 100), 1), 500);
  v_owners text[];
  v_tags text[];
  v_has_ids boolean := p_ids is not null;
  v_requested_page integer := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  if v_query is not null then
    v_escaped_query := pg_catalog.regexp_replace(v_query, '([\\%_])', '\\\1', 'g');
  end if;

  if p_owners is not null then
    select coalesce(array_agg(distinct lower(btrim(o))), array[]::text[])
    into v_owners
    from unnest(p_owners) as o
    where btrim(coalesce(o, '')) <> '';
  else
    v_owners := array[]::text[];
  end if;

  if p_tags is not null then
    select coalesce(array_agg(distinct lower(btrim(tg))), array[]::text[])
    into v_tags
    from unnest(p_tags) as tg
    where btrim(coalesce(tg, '')) <> '';
  else
    v_tags := array[]::text[];
  end if;

  if v_has_ids and cardinality(p_ids) = 0 then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'total_count', 0,
      'page', 1,
      'page_size', v_page_size,
      'total_pages', 1,
      'stats', jsonb_build_object(
        'unique_count', 0,
        'total_units', 0,
        'painted_count', 0,
        'lendable_count', 0,
        'display_only_count', 0,
        'available_count', 0,
        'borrowed_count', 0,
        'borrowed_units', 0
      )
    );
  end if;

  with filtered as (
    select
      m.*,
      greatest(1, coalesce(m.quantity, 1)) as _qty,
      (coalesce(m.is_public, true) and coalesce(m.lendable, true)) as _lendable,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as _borrowed_qty
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
    where (not v_has_ids or m.id = any(p_ids))
      and (
        v_visibility is null
        or (v_visibility = 'public' and coalesce(m.is_public, true) = true)
        or (v_visibility = 'private' and coalesce(m.is_public, true) = false)
      )
      and (
        cardinality(v_owners) = 0
        or lower(btrim(m.owner)) = any(v_owners)
      )
      and (v_creature_type is null or lower(btrim(m.creature_type)) = lower(v_creature_type))
      and (v_size is null or lower(btrim(m.size)) = lower(v_size))
      and (v_system is null or lower(btrim(m.system)) = lower(v_system))
      and (
        v_location is null
        or lower(btrim(coalesce(
          nullif(btrim(m.location_override), ''),
          nullif(btrim(concat_ws(
            ', ',
            nullif(btrim(pr.location_city), ''),
            case
              when lower(btrim(coalesce(pr.location_region, ''))) = lower(btrim(coalesce(pr.location_city, '')))
                then null
              else nullif(btrim(pr.location_region), '')
            end,
            nullif(btrim(pr.location_country), '')
          )), ''),
          ''
        ))) = v_location
      )
      and (
        v_availability is null
        or (v_availability = 'display-only' and (not coalesce(m.is_public, true) or coalesce(m.lendable, true) = false))
        or (
          v_availability = 'available'
          and coalesce(m.is_public, true) = true
          and coalesce(m.lendable, true) = true
          and greatest(0, coalesce(m.quantity, 1) - coalesce(ma.borrowed_quantity, 0)) > 0
        )
        or (
          v_availability = 'borrowed'
          and coalesce(m.is_public, true) = true
          and coalesce(m.lendable, true) = true
          and coalesce(ma.borrowed_quantity, 0) > 0
        )
      )
      and (
        cardinality(v_tags) = 0
        or (v_tag_mode = 'or' and coalesce(m.tags, array[]::text[]) && v_tags)
        or (v_tag_mode = 'and' and coalesce(m.tags, array[]::text[]) @> v_tags)
      )
      and (
        v_query is null
        or m.search_tsv @@ pg_catalog.plainto_tsquery('simple', v_query)
        or m.search_text like '%' || lower(v_escaped_query) || '%' escape '\'
      )
  ),
  summary as (
    select
      count(*)::bigint as total_count,
      jsonb_build_object(
        'unique_count', count(*)::int,
        'total_units', coalesce(sum(_qty), 0)::int,
        'painted_count', coalesce(sum(_qty) filter (where 'painted' = any(coalesce(tags, array[]::text[]))), 0)::int,
        'lendable_count', coalesce(sum(_qty) filter (where _lendable), 0)::int,
        'display_only_count', coalesce(sum(_qty) filter (where not _lendable), 0)::int,
        'available_count', coalesce(sum(greatest(0, _qty - _borrowed_qty)) filter (where _lendable), 0)::int,
        'borrowed_count', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int,
        'borrowed_units', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int
      ) as stats
    from filtered
  ),
  paging as (
    select
      total_count,
      stats,
      greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer) as total_pages,
      least(
        v_requested_page,
        greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer)
      ) as clamped_page
    from summary
  ),
  paged as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort_by = 'name-desc' then lower(f.name) end desc,
          case when v_sort_by = 'newest' then f.created_at end desc,
          case when v_sort_by = 'owner-asc' then lower(f.owner) end asc,
          lower(f.name) asc,
          f.id asc
      ) as _rn
    from filtered f
    order by _rn
    limit v_page_size
    offset ((select clamped_page from paging) - 1) * v_page_size
  )
  select jsonb_build_object(
    'items', coalesce(
      (
        select jsonb_agg(
          pg_catalog.to_jsonb(paged) - 'search_text' - 'search_tsv' - '_qty' - '_lendable' - '_borrowed_qty' - '_rn'
          order by paged._rn
        )
        from paged
      ),
      '[]'::jsonb
    ),
    'total_count', (select total_count from paging),
    'page', (select clamped_page from paging),
    'page_size', v_page_size,
    'total_pages', (select total_pages from paging),
    'stats', (select stats from paging)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.search_miniatures_v2(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer, text) from public;
grant execute on function public.search_miniatures_v2(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer, text) to anon, authenticated;

create or replace function public.search_miniatures(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.search_miniatures_v2(
    p_query,
    p_owners,
    p_creature_type,
    p_size,
    p_system,
    p_location,
    p_availability,
    p_tags,
    p_tag_mode,
    p_ids,
    p_sort_by,
    p_page,
    p_page_size,
    null
  );
$$;

-- 8. Upload counts RPC + require >= 1 upload for manual approval
create or replace function public.get_profile_upload_counts(p_user_ids uuid[])
returns table (
  user_id uuid,
  upload_count integer,
  image_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    return;
  end if;

  return query
    select
      p.id as user_id,
      count(m.id)::integer as upload_count,
      coalesce(sum(
        case
          when m.id is null then 0
          else 1 + case
            when m.additional_images is not null and pg_catalog.jsonb_typeof(m.additional_images) = 'array'
              then pg_catalog.jsonb_array_length(m.additional_images)
            else 0
          end
        end
      ), 0)::integer as image_count
    from public.profiles p
    left join public.miniatures m
      on m.owner_id = p.id
      or m.created_by = p.id
      or (
        m.owner_id is null
        and lower(btrim(m.owner)) = lower(btrim(p.username))
      )
    where p.id = any(p_user_ids)
    group by p.id;
end;
$$;

revoke all on function public.get_profile_upload_counts(uuid[]) from public, anon;
grant execute on function public.get_profile_upload_counts(uuid[]) to authenticated;

create or replace function public.moderate_user_account(
  p_profile_id uuid,
  p_approved boolean default null::boolean,
  p_is_blocked boolean default null::boolean,
  p_blocked_reason text default null::text,
  p_role text default null::text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_super boolean := public.is_admin_user();
  v_is_mod boolean := public.is_community_admin_or_above();
  v_target public.profiles;
  v_clean_reason text := nullif(btrim(coalesce(p_blocked_reason, '')), '');
  v_has_upload boolean := false;
begin
  if v_uid is null or not v_is_mod then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_profile_id = v_uid then
    raise exception 'You cannot moderate your own account.' using errcode = '22023';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  if (v_target.is_admin or v_target.role = 'admin') and not v_is_super then
    raise exception 'Community Admins cannot modify Super Admins.' using errcode = '42501';
  end if;

  if p_role is not null then
    if not v_is_super then
      raise exception 'Only Super Admins can change user roles.' using errcode = '42501';
    end if;
    if p_role not in ('contributor', 'community_admin', 'admin') then
      raise exception 'Invalid role value.' using errcode = '22023';
    end if;
  end if;

  if p_approved = true and not coalesce(v_target.approved, false) then
    select exists (
      select 1
      from public.miniatures m
      where m.owner_id = v_target.id
        or m.created_by = v_target.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(v_target.username))
        )
    )
    into v_has_upload;

    if not v_has_upload then
      raise exception 'User must upload at least one miniature before they can be approved.'
        using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set
    approved = coalesce(p_approved, approved),
    role = coalesce(p_role, role),
    is_admin = case
      when p_role is not null then (p_role = 'admin')
      else is_admin
    end,
    is_blocked = coalesce(p_is_blocked, is_blocked),
    blocked_at = case
      when p_is_blocked = true then now()
      when p_is_blocked = false then null
      else blocked_at
    end,
    blocked_by = case
      when p_is_blocked = true then v_uid
      when p_is_blocked = false then null
      else blocked_by
    end,
    blocked_reason = case
      when p_is_blocked = true then v_clean_reason
      when p_is_blocked = false then null
      else blocked_reason
    end
  where id = p_profile_id
  returning * into v_target;

  return v_target;
end;
$$;

create or replace function private.enforce_approval_requires_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_upload boolean := false;
begin
  if coalesce(old.approved, false) = false
    and new.approved = true
    and new.invited_by_code_id is not distinct from old.invited_by_code_id
  then
    select exists (
      select 1
      from public.miniatures m
      where m.owner_id = new.id
        or m.created_by = new.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(new.username))
        )
    )
    into v_has_upload;

    if not v_has_upload then
      raise exception 'User must upload at least one miniature before they can be approved.'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger trg_profiles_approval_requires_upload
  before update of approved
  on public.profiles
  for each row
  execute function private.enforce_approval_requires_upload();

notify pgrst, 'reload schema';

