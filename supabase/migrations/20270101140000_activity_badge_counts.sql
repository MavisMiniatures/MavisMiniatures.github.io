-- Expose library, forum activity, completed loan, and confirmed LFG player signup counts
-- on public contributor profiles for leveled badge tracks.

create index if not exists idx_forum_posts_author_id
  on public.forum_posts (author_id);

create index if not exists idx_forum_comments_author_id
  on public.forum_comments (author_id);

create index if not exists idx_game_signups_user_confirmed
  on public.game_signups (user_id)
  where status = 'confirmed';

create index if not exists idx_loans_status_returned
  on public.loans (borrower_id, miniature_id)
  where status = 'returned';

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
          where l.status = 'returned'
            and (
              l.borrower_id = p.id
              or exists (
                select 1
                from public.miniatures m
                where m.id = l.miniature_id
                  and (
                    m.owner_id = p.id
                    or (
                      m.owner_id is null
                      and lower(btrim(m.owner)) = lower(btrim(p.username))
                    )
                  )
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

notify pgrst, 'reload schema';
