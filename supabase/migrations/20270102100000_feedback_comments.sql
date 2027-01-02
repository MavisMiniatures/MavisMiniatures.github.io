-- Add comments table for submitted feedback entries (moderator discussion notes).

create table if not exists public.feedback_comments (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback_submissions(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_comments_feedback_id_created_at
  on public.feedback_comments (feedback_id, created_at asc);

create index if not exists idx_feedback_comments_author_id
  on public.feedback_comments (author_id);

alter table public.feedback_comments enable row level security;

drop policy if exists "Moderators can view feedback comments" on public.feedback_comments;
create policy "Moderators can view feedback comments"
  on public.feedback_comments
  for select
  to authenticated
  using (public.is_community_admin_or_above());

drop policy if exists "Moderators can add feedback comments" on public.feedback_comments;
create policy "Moderators can add feedback comments"
  on public.feedback_comments
  for insert
  to authenticated
  with check (
    public.is_community_admin_or_above()
    and author_id = (select auth.uid())
  );

drop policy if exists "Moderators can delete own feedback comments and admins can delete any" on public.feedback_comments;
create policy "Moderators can delete own feedback comments and admins can delete any"
  on public.feedback_comments
  for delete
  to authenticated
  using (
    public.is_community_admin_or_above()
    and (
      author_id = (select auth.uid())
      or public.is_admin_user()
    )
  );

revoke all on public.feedback_comments from public, anon;
grant select, insert, delete on public.feedback_comments to authenticated;
grant select on public.feedback_comments to service_role;

notify pgrst, 'reload schema';
