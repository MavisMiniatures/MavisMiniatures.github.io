-- Timed 3-stage painting contest schedule (submissions -> voting -> winner showcase)
-- and automatic phase advancement + winner finalization RPC.

alter table public.painting_contests
  add column if not exists submissions_end_at timestamptz,
  add column if not exists voting_end_at timestamptz,
  add column if not exists winner_display_until timestamptz;

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_voting_after_submissions;
alter table public.painting_contests
  add constraint chk_painting_contests_voting_after_submissions
  check (
    submissions_end_at is null
    or voting_end_at is null
    or voting_end_at >= submissions_end_at
  );

alter table public.painting_contests
  drop constraint if exists chk_painting_contests_winner_after_voting;
alter table public.painting_contests
  add constraint chk_painting_contests_winner_after_voting
  check (
    voting_end_at is null
    or winner_display_until is null
    or winner_display_until >= voting_end_at
  );

drop policy if exists "Approved contributors can submit entries to open contests" on public.painting_contest_entries;
create policy "Approved contributors can submit entries to open contests"
  on public.painting_contest_entries
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      where c.id = contest_id
        and c.status = 'open'
        and (c.submissions_end_at is null or now() < c.submissions_end_at)
    )
  );

drop policy if exists "Approved contributors can vote during voting phase" on public.painting_contest_votes;
create policy "Approved contributors can vote during voting phase"
  on public.painting_contest_votes
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      join public.painting_contest_entries e on e.contest_id = c.id
      where c.id = contest_id
        and e.id = entry_id
        and e.user_id <> (select auth.uid())
        and (
          (c.status = 'voting' and (c.voting_end_at is null or now() < c.voting_end_at))
          or (
            c.status = 'open'
            and c.submissions_end_at is not null
            and now() >= c.submissions_end_at
            and (c.voting_end_at is null or now() < c.voting_end_at)
          )
        )
    )
  );

drop policy if exists "Voters can retract vote during voting phase" on public.painting_contest_votes;
create policy "Voters can retract vote during voting phase"
  on public.painting_contest_votes
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.painting_contests c
      where c.id = contest_id
        and (
          (c.status = 'voting' and (c.voting_end_at is null or now() < c.voting_end_at))
          or (
            c.status = 'open'
            and c.submissions_end_at is not null
            and now() >= c.submissions_end_at
            and (c.voting_end_at is null or now() < c.voting_end_at)
          )
        )
    )
  );

create or replace function public.sync_painting_contest_phases()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer := 0;
  v_row_count integer := 0;
  v_contest record;
  v_winner record;
begin
  -- Stage 1 -> Stage 2: submission deadline reached, voting still active (or open-ended)
  update public.painting_contests
  set status = 'voting'
  where status = 'open'
    and submissions_end_at is not null
    and submissions_end_at <= now()
    and (voting_end_at is null or voting_end_at > now());

  get diagnostics v_row_count = row_count;
  v_updated := v_updated + v_row_count;

  -- Stage 2 (or expired Stage 1) -> Stage 3: voting deadline reached
  for v_contest in
    select id, badge_id, winner_display_until
    from public.painting_contests
    where status in ('open', 'voting')
      and voting_end_at is not null
      and voting_end_at <= now()
    for update skip locked
  loop
    select e.id, e.user_id, e.author_name, count(v.id) as vote_count
    into v_winner
    from public.painting_contest_entries e
    left join public.painting_contest_votes v on v.entry_id = e.id
    where e.contest_id = v_contest.id
    group by e.id, e.user_id, e.author_name, e.created_at
    order by count(v.id) desc, e.created_at asc
    limit 1;

    update public.painting_contests
    set
      status = 'completed',
      winner_entry_id = case when v_winner.id is not null then v_winner.id else null end,
      winner_user_id = case when v_winner.user_id is not null then v_winner.user_id else null end,
      winner_name = case when v_winner.author_name is not null then v_winner.author_name else null end,
      winner_display_until = coalesce(v_contest.winner_display_until, now() + interval '7 days')
    where id = v_contest.id;

    if v_winner.user_id is not null and btrim(coalesce(v_contest.badge_id, '')) <> '' then
      update public.profiles
      set badges = array_append(coalesce(badges, '{}'), btrim(v_contest.badge_id))
      where id = v_winner.user_id
        and not (btrim(v_contest.badge_id) = any(coalesce(badges, '{}')));
    end if;

    v_updated := v_updated + 1;
  end loop;

  return v_updated;
end;
$$;

revoke all on function public.sync_painting_contest_phases() from public, anon, authenticated;
grant execute on function public.sync_painting_contest_phases() to anon, authenticated;

create or replace function public.finalize_painting_contest(p_contest_id uuid)
returns public.painting_contests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_contest public.painting_contests;
  v_winner record;
  v_winner_duration interval := interval '7 days';
  v_new_submissions_end timestamptz;
  v_new_voting_end timestamptz;
  v_new_winner_until timestamptz;
begin
  if v_uid is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  select *
  into v_contest
  from public.painting_contests
  where id = p_contest_id
  for update;

  if not found then
    raise exception 'Contest not found.' using errcode = 'P0002';
  end if;

  v_winner_duration := greatest(
    coalesce(v_contest.winner_display_until - v_contest.voting_end_at, interval '7 days'),
    interval '1 day'
  );

  v_new_submissions_end := case
    when v_contest.submissions_end_at is not null and v_contest.submissions_end_at > now() then now()
    else v_contest.submissions_end_at
  end;

  v_new_voting_end := case
    when v_contest.voting_end_at is not null and v_contest.voting_end_at > now() then now()
    else v_contest.voting_end_at
  end;

  v_new_winner_until := case
    when v_contest.winner_display_until is not null
      and v_contest.winner_display_until > now()
      and (v_contest.voting_end_at is null or v_contest.voting_end_at <= now())
      then v_contest.winner_display_until
    else now() + v_winner_duration
  end;

  select e.id, e.user_id, e.author_name, count(v.id) as vote_count
  into v_winner
  from public.painting_contest_entries e
  left join public.painting_contest_votes v on v.entry_id = e.id
  where e.contest_id = p_contest_id
  group by e.id, e.user_id, e.author_name, e.created_at
  order by count(v.id) desc, e.created_at asc
  limit 1;

  update public.painting_contests
  set
    status = 'completed',
    winner_entry_id = case when v_winner.id is not null then v_winner.id else null end,
    winner_user_id = case when v_winner.user_id is not null then v_winner.user_id else null end,
    winner_name = case when v_winner.author_name is not null then v_winner.author_name else null end,
    submissions_end_at = v_new_submissions_end,
    voting_end_at = v_new_voting_end,
    winner_display_until = v_new_winner_until
  where id = p_contest_id
  returning * into v_contest;

  if v_winner.user_id is not null and btrim(coalesce(v_contest.badge_id, '')) <> '' then
    update public.profiles
    set badges = array_append(coalesce(badges, '{}'), btrim(v_contest.badge_id))
    where id = v_winner.user_id
      and not (btrim(v_contest.badge_id) = any(coalesce(badges, '{}')));
  end if;

  return v_contest;
end;
$$;

revoke all on function public.finalize_painting_contest(uuid) from public, anon, authenticated;
grant execute on function public.finalize_painting_contest(uuid) to authenticated;

notify pgrst, 'reload schema';
