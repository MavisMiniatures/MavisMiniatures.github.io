-- Looking for Group (LFG) & Tabletop Game Board (#49).

create table if not exists public.game_listings (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  game_system text not null check (char_length(btrim(game_system)) between 1 and 80),
  play_format text not null default 'one_shot' check (play_format in ('one_shot', 'campaign')),
  mode text not null default 'in_person' check (mode in ('in_person', 'online', 'hybrid')),
  schedule_text text not null check (char_length(btrim(schedule_text)) between 2 and 120),
  location_text text not null default '' check (char_length(location_text) <= 120),
  open_seats integer not null default 4 check (open_seats between 1 and 20),
  beginner_friendly boolean not null default true,
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open', 'full', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_game_listings_status_created_at
  on public.game_listings (status, created_at desc);

create index if not exists idx_game_listings_host_id
  on public.game_listings (host_id);

drop trigger if exists trg_game_listings_updated_at on public.game_listings;
create trigger trg_game_listings_updated_at
  before update on public.game_listings
  for each row
  execute function public.set_updated_at();

alter table public.game_listings enable row level security;

drop policy if exists "Public can view active game listings" on public.game_listings;
create policy "Public can view active game listings"
  on public.game_listings
  for select
  using (
    status <> 'archived'
    or host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

drop policy if exists "Approved contributors can create game listings" on public.game_listings;
create policy "Approved contributors can create game listings"
  on public.game_listings
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and host_id = (select auth.uid())
  );

drop policy if exists "Hosts and moderators can update game listings" on public.game_listings;
create policy "Hosts and moderators can update game listings"
  on public.game_listings
  for update
  to authenticated
  using (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  )
  with check (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

drop policy if exists "Hosts and moderators can delete game listings" on public.game_listings;
create policy "Hosts and moderators can delete game listings"
  on public.game_listings
  for delete
  to authenticated
  using (
    host_id = (select auth.uid())
    or public.is_community_admin_or_above()
  );

create table if not exists public.game_signups (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.game_listings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_name text not null,
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'interested' check (status in ('interested', 'confirmed', 'declined')),
  created_at timestamptz not null default now(),
  unique (listing_id, user_id)
);

create index if not exists idx_game_signups_listing_id
  on public.game_signups (listing_id);

alter table public.game_signups enable row level security;

drop policy if exists "Players hosts and moderators view signups" on public.game_signups;
create policy "Players hosts and moderators view signups"
  on public.game_signups
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
    or exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

drop policy if exists "Approved contributors can express interest in games" on public.game_signups;
create policy "Approved contributors can express interest in games"
  on public.game_signups
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and user_id = (select auth.uid())
    and status = 'interested'
  );

drop policy if exists "Hosts can update signup statuses" on public.game_signups;
create policy "Hosts can update signup statuses"
  on public.game_signups
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

drop policy if exists "Players hosts and moderators can remove signups" on public.game_signups;
create policy "Players hosts and moderators can remove signups"
  on public.game_signups
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_community_admin_or_above()
    or exists (
      select 1
      from public.game_listings l
      where l.id = listing_id
        and l.host_id = (select auth.uid())
    )
  );

revoke all on public.game_listings from public;
grant select on public.game_listings to anon, authenticated;
grant insert, update, delete on public.game_listings to authenticated;
revoke all on public.game_signups from public, anon;
grant select, insert, update, delete on public.game_signups to authenticated;

notify pgrst, 'reload schema';
