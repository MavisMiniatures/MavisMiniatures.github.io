-- Refine user roles with Community Admin (moderator) role, user blocking,
-- and soft-deactivation for miniature uploads (#52).

alter table public.profiles
  add column if not exists role text not null default 'contributor',
  add column if not exists is_blocked boolean not null default false,
  add column if not exists blocked_at timestamptz,
  add column if not exists blocked_by uuid references auth.users(id) on delete set null,
  add column if not exists blocked_reason text;

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('contributor', 'community_admin', 'admin'));

update public.profiles
set role = 'admin'
where is_admin = true
  and role <> 'admin';

alter table public.miniatures
  add column if not exists is_active boolean not null default true,
  add column if not exists deactivated_at timestamptz,
  add column if not exists deactivated_by uuid references auth.users(id) on delete set null,
  add column if not exists deactivated_reason text;

create index if not exists idx_miniatures_is_active
  on public.miniatures (is_active);

-- Role helper functions (blocked users are always denied)
create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and approved = true
      and is_blocked = false
  );
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and (is_admin = true or role = 'admin')
      and is_blocked = false
  );
$$;

create or replace function public.is_community_admin_or_above()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and (is_admin = true or role in ('community_admin', 'admin'))
      and is_blocked = false
  );
$$;

grant execute on function public.is_community_admin_or_above() to anon, authenticated;

-- Update RLS policies for moderation visibility (Community Admins cannot edit/delete other users' minis)
drop policy if exists "Users can view own profile or admins view all" on public.profiles;
create policy "Users can view own profile or admins view all"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id or public.is_community_admin_or_above());

drop policy if exists "Public can view miniatures" on public.miniatures;
create policy "Public can view miniatures"
  on public.miniatures
  for select
  using (
    is_active = true
    or public.is_community_admin_or_above()
    or public.can_manage_miniature(created_by, owner, owner_id)
  );

drop policy if exists "Users see own feedback and admins see all" on public.feedback_submissions;
create policy "Users see own feedback and admins see all"
  on public.feedback_submissions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

drop policy if exists "Admins can update feedback submissions" on public.feedback_submissions;
create policy "Admins can update feedback submissions"
  on public.feedback_submissions
  for update
  to authenticated
  using (public.is_community_admin_or_above())
  with check (public.is_community_admin_or_above());

-- Scoped user moderation RPC: Community Admins can approve/block contributors;
-- only Super Admins can change roles or modify admins.
create or replace function public.moderate_user_account(
  p_profile_id uuid,
  p_approved boolean default null,
  p_is_blocked boolean default null,
  p_blocked_reason text default null,
  p_role text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_super boolean := public.is_admin_user();
  v_is_mod boolean := public.is_community_admin_or_above();
  v_target public.profiles;
  v_clean_reason text := nullif(btrim(coalesce(p_blocked_reason, '')), '');
begin
  if v_uid is null or not v_is_mod then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_profile_id = v_uid then
    raise exception 'You cannot moderate your own account.' using errcode = '22023';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  if (v_target.is_admin or v_target.role = 'admin') and not v_is_super then
    raise exception 'Community Admins cannot modify Super Admins.' using errcode = '42501';
  end if;

  if p_role is not null then
    if not v_is_super then
      raise exception 'Only Super Admins can change user roles.' using errcode = '42501';
    end if;
    if p_role not in ('contributor', 'community_admin', 'admin') then
      raise exception 'Invalid role value.' using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set
    approved = coalesce(p_approved, approved),
    role = coalesce(p_role, role),
    is_admin = case
      when p_role is not null then (p_role = 'admin')
      else is_admin
    end,
    is_blocked = coalesce(p_is_blocked, is_blocked),
    blocked_at = case
      when p_is_blocked = true then now()
      when p_is_blocked = false then null
      else blocked_at
    end,
    blocked_by = case
      when p_is_blocked = true then v_uid
      when p_is_blocked = false then null
      else blocked_by
    end,
    blocked_reason = case
      when p_is_blocked = true then v_clean_reason
      when p_is_blocked = false then null
      else blocked_reason
    end
  where id = p_profile_id
  returning * into v_target;

  return v_target;
end;
$$;

revoke all on function public.moderate_user_account(uuid, boolean, boolean, text, text) from public, anon, authenticated;
grant execute on function public.moderate_user_account(uuid, boolean, boolean, text, text) to authenticated;

-- Scoped soft-deactivation RPC: hide/reactivate uploads without editing user metadata
create or replace function public.set_miniature_active(
  p_miniature_id uuid,
  p_is_active boolean,
  p_reason text default null
)
returns public.miniatures
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_mini public.miniatures;
begin
  if v_uid is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  update public.miniatures
  set
    is_active = coalesce(p_is_active, is_active),
    deactivated_at = case when p_is_active = false then now() else null end,
    deactivated_by = case when p_is_active = false then v_uid else null end,
    deactivated_reason = case when p_is_active = false then v_clean_reason else null end
  where id = p_miniature_id
  returning * into v_mini;

  if not found then
    raise exception 'Miniature not found.' using errcode = 'P0002';
  end if;

  return v_mini;
end;
$$;

revoke all on function public.set_miniature_active(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.set_miniature_active(uuid, boolean, text) to authenticated;

-- Now that profiles.is_blocked exists, exclude blocked users from public contributor profiles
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

notify pgrst, 'reload schema';
