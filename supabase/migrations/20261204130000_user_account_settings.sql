-- User account settings: profile contact_email, case-insensitive username uniqueness,
-- and self-service RPCs for username rename, contact email registration/updates, and login resolution.

alter table public.profiles
  add column if not exists contact_email text;

alter table public.profiles
  drop constraint if exists profiles_contact_email_format;

alter table public.profiles
  add constraint profiles_contact_email_format
  check (
    contact_email is null
    or (
      length(contact_email) <= 254
      and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  );

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(btrim(username)));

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

revoke all on function public.update_own_username(text) from public, anon, authenticated;
grant execute on function public.update_own_username(text) to authenticated;

create or replace function public.update_own_contact_email(new_email text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := lower(btrim(coalesce(new_email, '')));
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_clean <> '' then
    if length(v_clean) > 254 or v_clean !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Please enter a valid email address.' using errcode = '22023';
    end if;

    if v_clean like '%@mavis.local' then
      raise exception 'Please enter a real email address.' using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set contact_email = nullif(v_clean, '')
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_contact_email(text) from public, anon, authenticated;
grant execute on function public.update_own_contact_email(text) to authenticated;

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
    and lower(p.email) like '%@mavis.local'
  limit 1;
$$;

revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

notify pgrst, 'reload schema';
