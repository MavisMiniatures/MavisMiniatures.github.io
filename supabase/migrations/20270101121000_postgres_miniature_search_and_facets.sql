-- Move miniature search, filtering, sorting, pagination, and facet counts to Postgres (#1).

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
    from (
      select min(owner_name) as value, count(*)::int as cnt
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

notify pgrst, 'reload schema';
