-- Add stored/awarded badges array to public.profiles (not user-editable via
-- update_own_profile_details) and grant the "founder" badge to all existing users.

alter table public.profiles
  add column if not exists badges text[] not null default '{}';

update public.profiles
set badges = array_append(badges, 'founder')
where not ('founder' = any(badges));

-- Include awarded badges in the public-safe contributor profile listing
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
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  where p.approved = true;
$$;

revoke all on function public.get_public_contributor_profiles() from public, anon, authenticated;
grant execute on function public.get_public_contributor_profiles() to anon, authenticated;

notify pgrst, 'reload schema';
