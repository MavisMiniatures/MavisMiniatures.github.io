-- Per-user follows so collectors can follow other contributors and see them first in the owner filter.

create table if not exists public.user_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  followed_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, followed_user_id),
  constraint user_follows_no_self check (user_id <> followed_user_id)
);

create index if not exists idx_user_follows_followed_user_id
  on public.user_follows (followed_user_id);

alter table public.user_follows enable row level security;

drop policy if exists "Users can view own follows" on public.user_follows;
create policy "Users can view own follows"
  on public.user_follows
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can add own follows" on public.user_follows;
create policy "Users can add own follows"
  on public.user_follows
  for insert
  to authenticated
  with check (user_id = (select auth.uid()) and user_id <> followed_user_id);

drop policy if exists "Users can remove own follows" on public.user_follows;
create policy "Users can remove own follows"
  on public.user_follows
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_follows from public, anon;
grant select, insert, delete on public.user_follows to authenticated;

notify pgrst, 'reload schema';
