-- Community Hobby Forum for Painting, 3D Printing, Basing & Q&A (#48).

create table if not exists public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  category text not null default 'painting' check (category in ('painting', '3d_printing', 'basing_terrain', 'general_qa')),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 5 and 4000),
  miniature_id uuid references public.miniatures(id) on delete set null,
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_forum_posts_pinned_created
  on public.forum_posts (is_pinned desc, created_at desc);

create index if not exists idx_forum_posts_category
  on public.forum_posts (category);

drop trigger if exists trg_forum_posts_updated_at on public.forum_posts;
create trigger trg_forum_posts_updated_at
  before update on public.forum_posts
  for each row
  execute function public.set_updated_at();

alter table public.forum_posts enable row level security;

drop policy if exists "Public can view forum posts" on public.forum_posts;
create policy "Public can view forum posts"
  on public.forum_posts
  for select
  using (true);

drop policy if exists "Approved contributors can create forum posts" on public.forum_posts;
create policy "Approved contributors can create forum posts"
  on public.forum_posts
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and author_id = (select auth.uid())
    and is_pinned = false
    and is_locked = false
  );

drop policy if exists "Authors and moderators can update forum posts" on public.forum_posts;
create policy "Authors and moderators can update forum posts"
  on public.forum_posts
  for update
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  )
  with check (
    public.is_community_admin_or_above()
    or (
      author_id = (select auth.uid())
      and is_pinned = false
      and is_locked = false
    )
  );

drop policy if exists "Authors and moderators can delete forum posts" on public.forum_posts;
create policy "Authors and moderators can delete forum posts"
  on public.forum_posts
  for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.forum_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.forum_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_forum_comments_post_id
  on public.forum_comments (post_id, created_at asc);

alter table public.forum_comments enable row level security;

drop policy if exists "Public can view forum comments" on public.forum_comments;
create policy "Public can view forum comments"
  on public.forum_comments
  for select
  using (true);

drop policy if exists "Approved contributors can comment on unlocked posts" on public.forum_comments;
create policy "Approved contributors can comment on unlocked posts"
  on public.forum_comments
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and author_id = (select auth.uid())
    and exists (
      select 1
      from public.forum_posts p
      where p.id = post_id
        and p.is_locked = false
    )
  );

drop policy if exists "Authors and moderators can delete forum comments" on public.forum_comments;
create policy "Authors and moderators can delete forum comments"
  on public.forum_comments
  for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

revoke all on public.forum_posts from public;
grant select on public.forum_posts to anon, authenticated;
grant insert, update, delete on public.forum_posts to authenticated;

revoke all on public.forum_comments from public;
grant select on public.forum_comments to anon, authenticated;
grant insert, delete on public.forum_comments to authenticated;

notify pgrst, 'reload schema';
