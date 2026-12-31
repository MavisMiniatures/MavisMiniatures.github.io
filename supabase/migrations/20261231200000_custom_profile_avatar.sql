-- Add custom uploaded profile picture support (1 picture per user; replacing deletes the old file).

alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists avatar_path text;

-- Refresh public-safe contributor profiles RPC to include avatar_url (never exposing avatar_path)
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

-- Allow signed-in users to set or clear their own uploaded avatar URL & storage path
create or replace function public.update_own_avatar(
  p_avatar_url text default null,
  p_avatar_path text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_url text := nullif(btrim(coalesce(p_avatar_url, '')), '');
  v_path text := nullif(btrim(coalesce(p_avatar_path, '')), '');
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_url is not null and (length(v_url) > 1000 or v_url !~* '^https?://') then
    raise exception 'Invalid avatar URL.' using errcode = '22023';
  end if;

  if v_path is not null and (length(v_path) > 300 or left(v_path, length(v_uid::text) + 8) <> (v_uid::text || '/avatar/')) then
    raise exception 'Invalid avatar storage path.' using errcode = '22023';
  end if;

  update public.profiles
  set
    avatar_url = v_url,
    avatar_path = v_path,
    avatar_miniature_id = case when v_url is not null then null else avatar_miniature_id end
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_avatar(text, text) from public, anon, authenticated;
grant execute on function public.update_own_avatar(text, text) to authenticated;

-- Allow any signed-in user to manage their own single avatar file under <uid>/avatar/
drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  )
  with check (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

drop policy if exists "Users can delete own avatar" on storage.objects;
create policy "Users can delete own avatar"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and (storage.foldername(name))[1] = ((select auth.uid()))::text
    and (storage.foldername(name))[2] = 'avatar'
  );

notify pgrst, 'reload schema';
