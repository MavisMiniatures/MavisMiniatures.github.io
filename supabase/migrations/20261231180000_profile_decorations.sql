-- Add Steam-inspired Contributor Profile Decorations (#54) to public.profiles.

alter table public.profiles
  add column if not exists avatar_miniature_id uuid references public.miniatures(id) on delete set null,
  add column if not exists avatar_frame text not null default 'none',
  add column if not exists profile_backdrop text not null default 'parchment_classic',
  add column if not exists profile_theme text not null default 'crimson',
  add column if not exists profile_title text,
  add column if not exists featured_miniature_ids uuid[] not null default '{}',
  add column if not exists featured_badge text;

alter table public.profiles
  drop constraint if exists profiles_avatar_frame_check,
  drop constraint if exists profiles_profile_backdrop_check,
  drop constraint if exists profiles_profile_theme_check,
  drop constraint if exists profiles_profile_title_check,
  drop constraint if exists profiles_featured_badge_len;

alter table public.profiles
  add constraint profiles_avatar_frame_check check (
    avatar_frame in ('none', 'brass_compass', 'crimson_seal', 'dragonscale', 'arcane_rune', 'gilded_laurels')
  ),
  add constraint profiles_profile_backdrop_check check (
    profile_backdrop in ('parchment_classic', 'warm_tavern', 'dungeon_stone', 'astral_starfield', 'elven_forest', 'forged_anvil')
  ),
  add constraint profiles_profile_theme_check check (
    profile_theme in ('crimson', 'emerald', 'sapphire', 'amber', 'obsidian')
  ),
  add constraint profiles_profile_title_check check (
    profile_title is null or profile_title in (
      'hoard_keeper', 'brush_virtuoso', 'quartermaster', 'forever_dm', 'terrain_smith', 'founder_title'
    )
  ),
  add constraint profiles_featured_badge_len check (
    featured_badge is null or length(btrim(featured_badge)) between 1 and 64
  );

-- Refresh public-safe contributor profiles RPC to include decorations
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
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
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

-- Allow signed-in users to update their own profile decorations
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

  if v_frame not in ('none', 'brass_compass', 'crimson_seal', 'dragonscale', 'arcane_rune', 'gilded_laurels') then
    raise exception 'Invalid avatar frame.' using errcode = '22023';
  end if;

  if v_backdrop not in ('parchment_classic', 'warm_tavern', 'dungeon_stone', 'astral_starfield', 'elven_forest', 'forged_anvil') then
    raise exception 'Invalid profile backdrop.' using errcode = '22023';
  end if;

  if v_theme not in ('crimson', 'emerald', 'sapphire', 'amber', 'obsidian') then
    raise exception 'Invalid profile theme.' using errcode = '22023';
  end if;

  if v_title is not null and v_title not in ('hoard_keeper', 'brush_virtuoso', 'quartermaster', 'forever_dm', 'terrain_smith', 'founder_title') then
    raise exception 'Invalid profile title.' using errcode = '22023';
  end if;

  if v_badge is not null and length(v_badge) > 64 then
    raise exception 'Featured badge ID is too long.' using errcode = '22023';
  end if;

  -- Deduplicate and cap featured showcase miniatures at 3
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

notify pgrst, 'reload schema';
