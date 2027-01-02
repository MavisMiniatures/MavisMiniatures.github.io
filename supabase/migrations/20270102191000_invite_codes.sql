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
