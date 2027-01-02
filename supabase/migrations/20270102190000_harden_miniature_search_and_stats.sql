-- Harden miniature search indexes, convert search_miniatures to single-pass CTE,
-- and return filtered stats so the stats bar stays accurate under server search (#1, #65).
-- Note: old duplicate/superseded indexes can be removed manually in SQL Editor once verified:
--   drop index if exists public.idx_miniatures_tags_gin;
--   drop index if exists public.idx_miniatures_fts;
--   drop index if exists public.idx_miniatures_name_trgm;
--   drop index if exists public.idx_miniatures_subtitle_trgm;
--   drop index if exists public.idx_miniatures_notes_trgm;
--   drop index if exists public.idx_miniatures_creature_type;
--   drop index if exists public.idx_miniatures_size;
--   drop index if exists public.idx_miniatures_system;

-- 1. Add trigger-maintained search_text and search_tsv columns
-- (Avoid GENERATED STORED because array_to_string is STABLE, not IMMUTABLE.)
create schema if not exists private;

alter table public.miniatures
  add column if not exists search_text text not null default '',
  add column if not exists search_tsv tsvector;

create or replace function private.sync_miniature_search_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := lower(
    concat_ws(
      ' ',
      nullif(btrim(coalesce(new.name, '')), ''),
      nullif(btrim(coalesce(new.owner, '')), ''),
      nullif(btrim(coalesce(new.creature_type, '')), ''),
      nullif(btrim(coalesce(new.size, '')), ''),
      nullif(btrim(coalesce(new.system, '')), ''),
      nullif(btrim(coalesce(new.subtitle, '')), ''),
      nullif(btrim(coalesce(new.notes, '')), ''),
      nullif(btrim(coalesce(new.location_override, '')), ''),
      nullif(btrim(pg_catalog.array_to_string(coalesce(new.tags, array[]::text[]), ' ')), '')
    )
  );
  new.search_tsv := pg_catalog.to_tsvector('simple', new.search_text);
  return new;
end;
$$;

create or replace trigger trg_miniatures_sync_search
  before insert or update of name, owner, creature_type, size, system, subtitle, notes, location_override, tags
  on public.miniatures
  for each row
  execute function private.sync_miniature_search_columns();

-- Backfill existing rows that have not been indexed yet
update public.miniatures m
set
  search_text = lower(
    concat_ws(
      ' ',
      nullif(btrim(coalesce(m.name, '')), ''),
      nullif(btrim(coalesce(m.owner, '')), ''),
      nullif(btrim(coalesce(m.creature_type, '')), ''),
      nullif(btrim(coalesce(m.size, '')), ''),
      nullif(btrim(coalesce(m.system, '')), ''),
      nullif(btrim(coalesce(m.subtitle, '')), ''),
      nullif(btrim(coalesce(m.notes, '')), ''),
      nullif(btrim(coalesce(m.location_override, '')), ''),
      nullif(btrim(pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ')), '')
    )
  ),
  search_tsv = pg_catalog.to_tsvector(
    'simple',
    lower(
      concat_ws(
        ' ',
        nullif(btrim(coalesce(m.name, '')), ''),
        nullif(btrim(coalesce(m.owner, '')), ''),
        nullif(btrim(coalesce(m.creature_type, '')), ''),
        nullif(btrim(coalesce(m.size, '')), ''),
        nullif(btrim(coalesce(m.system, '')), ''),
        nullif(btrim(coalesce(m.subtitle, '')), ''),
        nullif(btrim(coalesce(m.notes, '')), ''),
        nullif(btrim(coalesce(m.location_override, '')), ''),
        nullif(btrim(pg_catalog.array_to_string(coalesce(m.tags, array[]::text[]), ' ')), '')
      )
    )
  )
where m.search_tsv is null;

-- 2. Create clean aligned indexes on public.miniatures
create index if not exists idx_miniatures_search_trgm
  on public.miniatures using gin (search_text public.gin_trgm_ops);

create index if not exists idx_miniatures_search_tsv
  on public.miniatures using gin (search_tsv);

create index if not exists idx_miniatures_creature_type_lower
  on public.miniatures (lower(btrim(creature_type)))
  where creature_type is not null;

create index if not exists idx_miniatures_size_lower
  on public.miniatures (lower(btrim(size)))
  where size is not null;

create index if not exists idx_miniatures_system_lower
  on public.miniatures (lower(btrim(system)))
  where system is not null;

-- 3. Single-pass search_miniatures returning filtered stats (preserving 13-arg signature)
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
  v_requested_page integer := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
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
      'total_pages', 1,
      'stats', jsonb_build_object(
        'unique_count', 0,
        'total_units', 0,
        'painted_count', 0,
        'lendable_count', 0,
        'display_only_count', 0,
        'available_count', 0,
        'borrowed_count', 0,
        'borrowed_units', 0
      )
    );
  end if;

  with filtered as (
    select
      m.*,
      greatest(1, coalesce(m.quantity, 1)) as _qty,
      coalesce(m.lendable, true) as _lendable,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as _borrowed_qty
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
      and (v_creature_type is null or lower(btrim(m.creature_type)) = lower(v_creature_type))
      and (v_size is null or lower(btrim(m.size)) = lower(v_size))
      and (v_system is null or lower(btrim(m.system)) = lower(v_system))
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
        or m.search_tsv @@ pg_catalog.plainto_tsquery('simple', v_query)
        or m.search_text like '%' || lower(v_escaped_query) || '%' escape '\'
      )
  ),
  summary as (
    select
      count(*)::bigint as total_count,
      jsonb_build_object(
        'unique_count', count(*)::int,
        'total_units', coalesce(sum(_qty), 0)::int,
        'painted_count', coalesce(sum(_qty) filter (where 'painted' = any(coalesce(tags, array[]::text[]))), 0)::int,
        'lendable_count', coalesce(sum(_qty) filter (where _lendable), 0)::int,
        'display_only_count', coalesce(sum(_qty) filter (where not _lendable), 0)::int,
        'available_count', coalesce(sum(greatest(0, _qty - _borrowed_qty)) filter (where _lendable), 0)::int,
        'borrowed_count', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int,
        'borrowed_units', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int
      ) as stats
    from filtered
  ),
  paging as (
    select
      total_count,
      stats,
      greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer) as total_pages,
      least(
        v_requested_page,
        greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer)
      ) as clamped_page
    from summary
  ),
  paged as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort_by = 'name-desc' then lower(f.name) end desc,
          case when v_sort_by = 'newest' then f.created_at end desc,
          case when v_sort_by = 'owner-asc' then lower(f.owner) end asc,
          lower(f.name) asc,
          f.id asc
      ) as _rn
    from filtered f
    order by _rn
    limit v_page_size
    offset ((select clamped_page from paging) - 1) * v_page_size
  )
  select jsonb_build_object(
    'items', coalesce(
      (
        select jsonb_agg(
          pg_catalog.to_jsonb(paged) - 'search_text' - 'search_tsv' - '_qty' - '_lendable' - '_borrowed_qty' - '_rn'
          order by paged._rn
        )
        from paged
      ),
      '[]'::jsonb
    ),
    'total_count', (select total_count from paging),
    'page', (select clamped_page from paging),
    'page_size', v_page_size,
    'total_pages', (select total_pages from paging),
    'stats', (select stats from paging)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) from public;
grant execute on function public.search_miniatures(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer) to anon, authenticated;

notify pgrst, 'reload schema';
