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
  add column if not exists badges text[] not null default '{}';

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
      and is_admin = true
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
  using ((select auth.uid()) = id or public.is_admin_user());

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
  add column if not exists location_override text;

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
  using (true);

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
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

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
grant execute on function public.is_approved_user(), public.is_admin_user(), public.can_manage_miniature(uuid, text), public.can_manage_miniature(uuid, text, uuid), public.can_manage_loan_miniature(uuid) to anon, authenticated;
revoke all on function public.update_own_username(text) from public, anon, authenticated;
grant execute on function public.update_own_username(text) to authenticated;
revoke all on function public.request_loan_batch(jsonb, date, text) from public, anon, authenticated;
grant execute on function public.request_loan_batch(jsonb, date, text) to authenticated;
revoke all on function public.is_username_available(text) from public, anon, authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;
revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to anon, authenticated;
revoke all on function public.resolve_password_reset_email(text) from public, anon, authenticated;
grant execute on function public.resolve_password_reset_email(text) to anon, authenticated;
revoke all on function public.update_own_notification_preferences(boolean, boolean) from public, anon, authenticated;
grant execute on function public.update_own_notification_preferences(boolean, boolean) to authenticated;

notify pgrst, 'reload schema';
