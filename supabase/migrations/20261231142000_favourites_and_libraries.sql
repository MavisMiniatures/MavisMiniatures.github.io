-- Private per-user favourites and custom miniature libraries.

create table if not exists public.user_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, miniature_id)
);

create index if not exists idx_user_favourites_miniature_id
  on public.user_favourites (miniature_id);

alter table public.user_favourites enable row level security;

drop policy if exists "Users can view own favourites" on public.user_favourites;
create policy "Users can view own favourites"
  on public.user_favourites
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can add own favourites" on public.user_favourites;
create policy "Users can add own favourites"
  on public.user_favourites
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can remove own favourites" on public.user_favourites;
create policy "Users can remove own favourites"
  on public.user_favourites
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.user_libraries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_libraries_user_created_at
  on public.user_libraries (user_id, created_at desc);

drop trigger if exists trg_user_libraries_updated_at on public.user_libraries;
create trigger trg_user_libraries_updated_at
  before update on public.user_libraries
  for each row
  execute function public.set_updated_at();

alter table public.user_libraries enable row level security;

drop policy if exists "Users can view own libraries" on public.user_libraries;
create policy "Users can view own libraries"
  on public.user_libraries
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can create own libraries" on public.user_libraries;
create policy "Users can create own libraries"
  on public.user_libraries
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own libraries" on public.user_libraries;
create policy "Users can update own libraries"
  on public.user_libraries
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can delete own libraries" on public.user_libraries;
create policy "Users can delete own libraries"
  on public.user_libraries
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.user_library_items (
  library_id uuid not null references public.user_libraries(id) on delete cascade,
  miniature_id uuid not null references public.miniatures(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (library_id, miniature_id)
);

create index if not exists idx_user_library_items_miniature_id
  on public.user_library_items (miniature_id);

alter table public.user_library_items enable row level security;

drop policy if exists "Users can view own library items" on public.user_library_items;
create policy "Users can view own library items"
  on public.user_library_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can add items to own libraries" on public.user_library_items;
create policy "Users can add items to own libraries"
  on public.user_library_items
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can remove items from own libraries" on public.user_library_items;
create policy "Users can remove items from own libraries"
  on public.user_library_items
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.user_libraries l
      where l.id = library_id
        and l.user_id = (select auth.uid())
    )
  );

revoke all on public.user_favourites from public, anon;
revoke all on public.user_libraries from public, anon;
revoke all on public.user_library_items from public, anon;
grant select, insert, delete on public.user_favourites to authenticated;
grant select, insert, update, delete on public.user_libraries to authenticated;
grant select, insert, delete on public.user_library_items to authenticated;

notify pgrst, 'reload schema';
