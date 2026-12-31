-- Miniature Painting Contests & Winner Badges (#53).

create table if not exists public.painting_contests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  theme text not null check (char_length(btrim(theme)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open', 'voting', 'completed')),
  badge_id text not null default 'contest_winner' check (char_length(btrim(badge_id)) between 1 and 64),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null,
  winner_entry_id uuid,
  winner_user_id uuid references auth.users(id) on delete set null,
  winner_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_painting_contests_status_created_at
  on public.painting_contests (status, created_at desc);

drop trigger if exists trg_painting_contests_updated_at on public.painting_contests;
create trigger trg_painting_contests_updated_at
  before update on public.painting_contests
  for each row
  execute function public.set_updated_at();

alter table public.painting_contests enable row level security;

drop policy if exists "Public can view painting contests" on public.painting_contests;
create policy "Public can view painting contests"
  on public.painting_contests
  for select
  using (true);

drop policy if exists "Moderators can create painting contests" on public.painting_contests;
create policy "Moderators can create painting contests"
  on public.painting_contests
  for insert
  to authenticated
  with check (public.is_community_admin_or_above());

drop policy if exists "Moderators can update painting contests" on public.painting_contests;
create policy "Moderators can update painting contests"
  on public.painting_contests
  for update
  to authenticated
  using (public.is_community_admin_or_above())
  with check (public.is_community_admin_or_above());

drop policy if exists "Moderators can delete painting contests" on public.painting_contests;
create policy "Moderators can delete painting contests"
  on public.painting_contests
  for delete
  to authenticated
  using (public.is_community_admin_or_above());

create table if not exists public.painting_contest_entries (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.painting_contests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  miniature_name text not null,
  image_url text not null,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists idx_painting_contest_entries_contest_id
  on public.painting_contest_entries (contest_id);

alter table public.painting_contest_entries enable row level security;

drop policy if exists "Public can view contest entries" on public.painting_contest_entries;
create policy "Public can view contest entries"
  on public.painting_contest_entries
  for select
  using (true);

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
    )
  );

drop policy if exists "Authors and moderators can delete contest entries" on public.painting_contest_entries;
create policy "Authors and moderators can delete contest entries"
  on public.painting_contest_entries
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.painting_contest_votes (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.painting_contests(id) on delete cascade,
  entry_id uuid not null references public.painting_contest_entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists idx_painting_contest_votes_entry_id
  on public.painting_contest_votes (entry_id);

create index if not exists idx_painting_contest_votes_contest_id
  on public.painting_contest_votes (contest_id);

alter table public.painting_contest_votes enable row level security;

drop policy if exists "Public can view contest votes" on public.painting_contest_votes;
create policy "Public can view contest votes"
  on public.painting_contest_votes
  for select
  using (true);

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
        and c.status = 'voting'
        and e.id = entry_id
        and e.user_id <> (select auth.uid())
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
        and c.status = 'voting'
    )
  );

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
    winner_name = case when v_winner.author_name is not null then v_winner.author_name else null end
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

revoke all on public.painting_contests from public;
grant select on public.painting_contests to anon, authenticated;
grant insert, update, delete on public.painting_contests to authenticated;

revoke all on public.painting_contest_entries from public;
grant select on public.painting_contest_entries to anon, authenticated;
grant insert, delete on public.painting_contest_entries to authenticated;

revoke all on public.painting_contest_votes from public;
grant select on public.painting_contest_votes to anon, authenticated;
grant insert, delete on public.painting_contest_votes to authenticated;

revoke all on function public.finalize_painting_contest(uuid) from public, anon, authenticated;
grant execute on function public.finalize_painting_contest(uuid) to authenticated;

notify pgrst, 'reload schema';
