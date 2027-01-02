-- Rename painting contest winner badges to contest_1..contest_6.
-- Preserves existing records in painting_contests and profiles while updating
-- the default badge_id and get_winning_miniatures() fallback to 'contest_1'.

alter table public.painting_contests
  alter column badge_id set default 'contest_1';

update public.painting_contests
set badge_id = case btrim(badge_id)
  when 'contest_winner' then 'contest_1'
  when 'mini_painter' then 'contest_2'
  when 'brush_virtuoso' then 'contest_3'
  when 'color_alchemist' then 'contest_4'
  when 'brushstroke_banner' then 'contest_5'
  when 'golden_brush' then 'contest_6'
  else badge_id
end
where btrim(badge_id) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
);

update public.profiles p
set
  badges = coalesce(
    (
      select array_agg(distinct mapped.badge_id order by mapped.badge_id)
      from (
        select case btrim(b)
          when 'contest_winner' then 'contest_1'
          when 'mini_painter' then 'contest_2'
          when 'brush_virtuoso' then 'contest_3'
          when 'color_alchemist' then 'contest_4'
          when 'brushstroke_banner' then 'contest_5'
          when 'golden_brush' then 'contest_6'
          else b
        end as badge_id
        from unnest(p.badges) as b
      ) as mapped
    ),
    '{}'::text[]
  ),
  featured_badge = case btrim(coalesce(p.featured_badge, ''))
    when 'contest_winner' then 'contest_1'
    when 'mini_painter' then 'contest_2'
    when 'brush_virtuoso' then 'contest_3'
    when 'color_alchemist' then 'contest_4'
    when 'brushstroke_banner' then 'contest_5'
    when 'golden_brush' then 'contest_6'
    else p.featured_badge
  end,
  profile_title = case btrim(coalesce(p.profile_title, ''))
    when 'contest_winner' then 'contest_1'
    when 'mini_painter' then 'contest_2'
    when 'brush_virtuoso' then 'contest_3'
    when 'color_alchemist' then 'contest_4'
    when 'brushstroke_banner' then 'contest_5'
    when 'golden_brush' then 'contest_6'
    else p.profile_title
  end
where exists (
  select 1
  from unnest(coalesce(p.badges, '{}'::text[])) as b
  where btrim(b) in (
    'contest_winner',
    'mini_painter',
    'brush_virtuoso',
    'color_alchemist',
    'brushstroke_banner',
    'golden_brush'
  )
)
or btrim(coalesce(p.featured_badge, '')) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
)
or btrim(coalesce(p.profile_title, '')) in (
  'contest_winner',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush'
);

create or replace function public.get_winning_miniatures()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'miniature_id', e.miniature_id,
        'contest_id', c.id,
        'contest_title', c.title,
        'contest_theme', c.theme,
        'badge_id', coalesce(nullif(btrim(c.badge_id), ''), 'contest_1'),
        'winner_name', coalesce(c.winner_name, e.author_name),
        'completed_at', c.updated_at
      )
      order by c.updated_at desc
    ),
    '[]'::jsonb
  )
  from public.painting_contests c
  join public.painting_contest_entries e on e.id = c.winner_entry_id
  where c.status = 'completed'
    and c.winner_entry_id is not null
    and e.miniature_id is not null;
$$;

revoke all on function public.get_winning_miniatures() from public, anon, authenticated;
grant execute on function public.get_winning_miniatures() to anon, authenticated;

notify pgrst, 'reload schema';
