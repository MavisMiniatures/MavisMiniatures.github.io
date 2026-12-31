-- Direct Messaging Between Approved Contributors (#47).

create table if not exists public.dm_conversations (
  id uuid primary key default gen_random_uuid(),
  pair_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dm_conversations_updated_at
  on public.dm_conversations (updated_at desc);

create table if not exists public.dm_participants (
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists idx_dm_participants_user_id
  on public.dm_participants (user_id);

create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_dm_messages_conversation_created
  on public.dm_messages (conversation_id, created_at asc);

create or replace function public.is_dm_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.dm_participants p
    where p.conversation_id = p_conversation_id
      and p.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_dm_participant(uuid) from public, anon, authenticated;
grant execute on function public.is_dm_participant(uuid) to authenticated;

create or replace function private.touch_dm_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.dm_conversations
  set updated_at = now()
  where id = new.conversation_id;

  update public.dm_participants
  set last_read_at = now()
  where conversation_id = new.conversation_id
    and user_id = new.sender_id;

  return new;
end;
$$;

revoke execute on function private.touch_dm_conversation() from public, anon, authenticated;

drop trigger if exists trg_dm_messages_touch_conversation on public.dm_messages;
create trigger trg_dm_messages_touch_conversation
  after insert on public.dm_messages
  for each row
  execute function private.touch_dm_conversation();

alter table public.dm_conversations enable row level security;
alter table public.dm_participants enable row level security;
alter table public.dm_messages enable row level security;

drop policy if exists "Participants can view their conversations" on public.dm_conversations;
create policy "Participants can view their conversations"
  on public.dm_conversations
  for select
  to authenticated
  using (public.is_dm_participant(id));

drop policy if exists "Participants can view conversation members" on public.dm_participants;
create policy "Participants can view conversation members"
  on public.dm_participants
  for select
  to authenticated
  using (public.is_dm_participant(conversation_id));

drop policy if exists "Participants can update own read timestamp" on public.dm_participants;
create policy "Participants can update own read timestamp"
  on public.dm_participants
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Participants can view conversation messages" on public.dm_messages;
create policy "Participants can view conversation messages"
  on public.dm_messages
  for select
  to authenticated
  using (public.is_dm_participant(conversation_id));

drop policy if exists "Approved participants can send messages" on public.dm_messages;
create policy "Approved participants can send messages"
  on public.dm_messages
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and sender_id = (select auth.uid())
    and public.is_dm_participant(conversation_id)
  );

create or replace function public.get_or_create_dm_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_other public.profiles;
  v_pair_key text;
  v_conv_id uuid;
begin
  if v_uid is null or not public.is_approved_user() then
    raise exception 'Approved contributor access required.' using errcode = '42501';
  end if;

  if p_other_user_id is null or p_other_user_id = v_uid then
    raise exception 'Choose another contributor to message.' using errcode = '22023';
  end if;

  select * into v_me from public.profiles where id = v_uid;
  select * into v_other from public.profiles where id = p_other_user_id;

  if v_me.id is null or v_other.id is null or not v_other.approved or coalesce(v_other.is_blocked, false) then
    raise exception 'Recipient is unavailable for direct messages.' using errcode = 'P0002';
  end if;

  v_pair_key := least(v_uid::text, p_other_user_id::text) || ':' || greatest(v_uid::text, p_other_user_id::text);

  insert into public.dm_conversations (pair_key)
  values (v_pair_key)
  on conflict (pair_key) do nothing;

  select id into v_conv_id
  from public.dm_conversations
  where pair_key = v_pair_key;

  insert into public.dm_participants (conversation_id, user_id, username)
  values
    (v_conv_id, v_me.id, v_me.username),
    (v_conv_id, v_other.id, v_other.username)
  on conflict (conversation_id, user_id) do update
    set username = excluded.username;

  return v_conv_id;
end;
$$;

revoke all on function public.get_or_create_dm_conversation(uuid) from public, anon, authenticated;
grant execute on function public.get_or_create_dm_conversation(uuid) to authenticated;

create or replace function public.mark_dm_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.dm_participants
  set last_read_at = now()
  where conversation_id = p_conversation_id
    and user_id = v_uid;
end;
$$;

revoke all on function public.mark_dm_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_dm_conversation_read(uuid) to authenticated;

revoke all on public.dm_conversations from public, anon;
grant select on public.dm_conversations to authenticated;

revoke all on public.dm_participants from public, anon;
grant select, update on public.dm_participants to authenticated;

revoke all on public.dm_messages from public, anon;
grant select, insert on public.dm_messages to authenticated;

notify pgrst, 'reload schema';
