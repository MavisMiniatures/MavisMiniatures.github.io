-- Customizable painting contest badges (label & tooltip) and single active contest enforcement (#61).

alter table public.painting_contests
  add column if not exists badge_label text not null default '',
  add column if not exists badge_tooltip text not null default '';

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_badge_label_length;
alter table public.painting_contests
  add constraint chk_painting_contests_badge_label_length
  check (char_length(btrim(badge_label)) <= 50);

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_badge_tooltip_length;
alter table public.painting_contests
  add constraint chk_painting_contests_badge_tooltip_length
  check (char_length(btrim(badge_tooltip)) <= 200);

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
        'badge_label', btrim(coalesce(c.badge_label, '')),
        'badge_tooltip', btrim(coalesce(c.badge_tooltip, '')),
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

create or replace function private.enforce_single_active_painting_contest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or old.status = 'completed')
    and new.status in ('open', 'voting')
    and (new.voting_end_at is null or new.voting_end_at > now())
  then
    perform pg_advisory_xact_lock(hashtext('public.painting_contests.single_active'));

    if exists (
      select 1
      from public.painting_contests c
      where c.id is distinct from new.id
        and c.status in ('open', 'voting')
        and (c.voting_end_at is null or c.voting_end_at > now())
    ) then
      raise exception 'Only one painting contest can be active at a time.'
        using errcode = '23505';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_painting_contests_single_active on public.painting_contests;
create trigger trg_painting_contests_single_active
  before insert or update of status on public.painting_contests
  for each row
  execute function private.enforce_single_active_painting_contest();

notify pgrst, 'reload schema';
