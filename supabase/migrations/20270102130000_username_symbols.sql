-- Add username symbols (role & badge icons next to usernames), user display preferences,
-- emoji rejection in username updates, and server-aggregated miniature counts for badges (#70).

alter table public.profiles
  add column if not exists show_username_symbol boolean not null default true,
  add column if not exists username_symbol text;

alter table public.profiles
  drop constraint if exists profiles_username_symbol_check;

alter table public.profiles
  add constraint profiles_username_symbol_check
    check (username_symbol is null or username_symbol ~ '^[a-z0-9_]{1,64}$');

-- Update username rename RPC to reject emojis while keeping owner_id & loans propagation.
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

-- Self-service RPC to toggle and choose the displayed username symbol.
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

-- Extend public contributor profiles with role, username symbol preferences,
-- and server-aggregated miniature stats for accurate badge/symbol checks during pagination.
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
