-- Improve contributor locations (verified GeoNames place IDs + standardized names),
-- add optional local game store, and add custom exchange preferences text (#57).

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

-- Standardize existing German country alias to canonical English name.
update public.profiles
set location_country = 'Switzerland'
where lower(btrim(coalesce(location_country, ''))) = 'schweiz';

-- Keep public contributor profiles synced with the latest fields from 20270101150000
-- plus location_place_id, local_game_store, and exchange_notes.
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

-- Drop the previous 8-parameter overload to avoid PostgREST ambiguity.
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

-- Omit redundant region names that duplicate the city name in search_miniatures and get_miniature_facets.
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
    and (
      cardinality(v_owners) = 0
      or lower(btrim(m.owner)) = any(v_owners)
    )
    and (v_creature_type is null or lower(btrim(coalesce(m.creature_type, ''))) = lower(v_creature_type))
    and (v_size is null or lower(btrim(coalesce(m.size, ''))) = lower(v_size))
    and (v_system is null or lower(btrim(coalesce(m.system, ''))) = lower(v_system))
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
      and (
        cardinality(v_owners) = 0
        or lower(btrim(m.owner)) = any(v_owners)
      )
      and (v_creature_type is null or lower(btrim(coalesce(m.creature_type, ''))) = lower(v_creature_type))
      and (v_size is null or lower(btrim(coalesce(m.size, ''))) = lower(v_size))
      and (v_system is null or lower(btrim(coalesce(m.system, ''))) = lower(v_system))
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
    from (
      select min(owner_name) as value, count(*)::int as cnt, coalesce(sum(qty), 0)::int as unit_cnt
      from base
      where owner_name <> ''
      group by lower(owner_name)
    ) t
  ),
  tags_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by t.cnt desc, lower(t.value) asc), '[]'::jsonb) as data
    from (
      select lower(btrim(tg)) as value, count(*)::int as cnt
      from base b
      cross join lateral unnest(b.tags) as tg
      where btrim(coalesce(tg, '')) <> ''
      group by lower(btrim(tg))
    ) t
  ),
  types_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (
      select creature_type as value, count(*)::int as cnt
      from base
      where creature_type is not null
      group by creature_type
    ) t
  ),
  sizes_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (
      select size_name as value, count(*)::int as cnt
      from base
      where size_name is not null
      group by size_name
    ) t
  ),
  systems_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (
      select system_name as value, count(*)::int as cnt
      from base
      where system_name is not null
      group by system_name
    ) t
  ),
  locations_agg as (
    select coalesce(jsonb_agg(jsonb_build_object('value', t.value, 'count', t.cnt) order by lower(t.value) asc), '[]'::jsonb) as data
    from (
      select min(location_label) as value, count(*)::int as cnt
      from base
      where location_label is not null
      group by lower(location_label)
    ) t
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
