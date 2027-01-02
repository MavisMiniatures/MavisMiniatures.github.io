-- Count each miniature inside multi-quantity entries as 1 single miniature for statistics (#1),
-- and expose each contributor's public libraries on their profile page.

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
