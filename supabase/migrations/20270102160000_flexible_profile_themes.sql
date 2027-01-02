-- Relax profile_theme validation from a fixed enum list to a safe slug pattern
-- so new base, solid, gradient, or animated stat-block accent themes can be added
-- in js/decorations.js without requiring a database migration each time (#73).

alter table public.profiles
  drop constraint if exists profiles_profile_theme_check;

alter table public.profiles
  add constraint profiles_profile_theme_check check (
    profile_theme ~ '^[a-z0-9_]{1,64}$'
  );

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

  if v_theme !~ '^[a-z0-9_]{1,64}$' then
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

notify pgrst, 'reload schema';
