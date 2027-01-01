-- Display Profile Decorations on Compendium Cards & Detail Modal + Contest Winner Badges (#55).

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

-- Drop the previous 7-argument overload so PostgREST does not hit ambiguous overloads.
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

  if v_theme not in ('crimson', 'emerald', 'sapphire', 'amber', 'obsidian') then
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

notify pgrst, 'reload schema';
