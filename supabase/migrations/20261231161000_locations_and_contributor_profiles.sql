-- Add public-safe opt-in coarse location, exchange preferences, bio, specialties,
-- favorite game systems, and optional per-miniature location overrides.

alter table public.profiles
  add column if not exists location_country text,
  add column if not exists location_region text,
  add column if not exists location_city text,
  add column if not exists pickup_hubs text,
  add column if not exists exchange_preferences text[] not null default '{}',
  add column if not exists bio text,
  add column if not exists favorite_systems text[] not null default '{}',
  add column if not exists specialties text[] not null default '{}';

alter table public.profiles
  drop constraint if exists profiles_location_country_len,
  drop constraint if exists profiles_location_region_len,
  drop constraint if exists profiles_location_city_len,
  drop constraint if exists profiles_pickup_hubs_len,
  drop constraint if exists profiles_bio_len;

alter table public.profiles
  add constraint profiles_location_country_len check (location_country is null or length(location_country) <= 60),
  add constraint profiles_location_region_len check (location_region is null or length(location_region) <= 80),
  add constraint profiles_location_city_len check (location_city is null or length(location_city) <= 80),
  add constraint profiles_pickup_hubs_len check (pickup_hubs is null or length(pickup_hubs) <= 160),
  add constraint profiles_bio_len check (bio is null or length(bio) <= 300);

alter table public.miniatures
  add column if not exists location_override text;

alter table public.miniatures
  drop constraint if exists miniatures_location_override_len;

alter table public.miniatures
  add constraint miniatures_location_override_len check (location_override is null or length(location_override) <= 120);

-- Public-safe contributor profile listing (never exposes email or private fields)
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

-- Allow signed-in users to update their own opt-in location and hobby profile fields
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

notify pgrst, 'reload schema';
