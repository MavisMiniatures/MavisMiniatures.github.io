-- Priority 3: Multi-miniature Borrow Bag grouping, Supabase Realtime publication,
-- and retirement of legacy contact_email / update_own_contact_email fallbacks.

-- 1. Borrow Bag request grouping
alter table public.loans
  add column if not exists request_group_id uuid;

create index if not exists idx_loans_request_group_id
  on public.loans (request_group_id)
  where request_group_id is not null;

-- Skip per-miniature borrow_requested notification rows when created via request_loan_batch
-- (which enqueues one grouped summary notification per owner).
create or replace function private.enqueue_loan_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mini public.miniatures;
  v_owner_profile public.profiles;
  v_borrower_profile public.profiles;
  v_subject text;
  v_body text;
  v_event text;
begin
  select *
  into v_mini
  from public.miniatures
  where id = new.miniature_id;

  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    if new.request_group_id is not null then
      return new;
    end if;

    select p.*
    into v_owner_profile
    from public.profiles p
    where lower(btrim(p.username)) = lower(btrim(coalesce(v_mini.owner, '')))
       or (v_mini.created_by is not null and p.id = v_mini.created_by)
    order by case
      when lower(btrim(p.username)) = lower(btrim(coalesce(v_mini.owner, ''))) then 0
      else 1
    end
    limit 1;

    if found
      and (new.borrower_id is null or v_owner_profile.id <> new.borrower_id)
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      v_subject := format('Borrow request for %s', v_mini.name);
      v_body := format(
        E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
        v_owner_profile.username,
        new.borrower_name,
        v_mini.name,
        new.quantity,
        case when new.needed_by is not null then format(E'\nNeeded by: %s', new.needed_by) else '' end,
        case when nullif(btrim(coalesce(new.note, '')), '') is not null then format(E'\nNote: %s', btrim(new.note)) else '' end
      );

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'loan_id', new.id,
          'miniature_id', new.miniature_id,
          'miniature_name', v_mini.name,
          'owner_name', v_mini.owner,
          'borrower_name', new.borrower_name,
          'quantity', new.quantity,
          'needed_by', new.needed_by,
          'note', nullif(btrim(coalesce(new.note, '')), '')
        )
      );
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.status is distinct from new.status
    and new.status in ('active', 'declined', 'returned')
    and new.borrower_id is not null
  then
    select p.*
    into v_borrower_profile
    from public.profiles p
    where p.id = new.borrower_id;

    if found
      and private.is_real_email(v_borrower_profile.email)
      and v_borrower_profile.email_confirmed_at is not null
      and v_borrower_profile.notify_borrow_requests = true
    then
      if new.status = 'active' then
        v_event := 'borrow_approved';
        v_subject := format('Borrow request approved: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\nYour request to borrow %s (qty: %s) from %s was approved!\n\nView your borrows:\nhttps://mavisminiatures.github.io/?modal=loans&tab=mine\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity,
          v_mini.owner
        );
      elsif new.status = 'declined' then
        v_event := 'borrow_declined';
        v_subject := format('Borrow request declined: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\nYour request to borrow %s (qty: %s) from %s was declined.\n\nBrowse the compendium:\nhttps://mavisminiatures.github.io/\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity,
          v_mini.owner
        );
      else
        v_event := 'borrow_returned';
        v_subject := format('Miniature marked returned: %s', v_mini.name);
        v_body := format(
          E'Hi %s,\n\n%s (qty: %s) has been marked as returned.\n\nView your borrows:\nhttps://mavisminiatures.github.io/?modal=loans&tab=mine\n',
          v_borrower_profile.username,
          v_mini.name,
          new.quantity
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_borrower_profile.id,
        v_event,
        v_subject,
        v_body,
        jsonb_build_object(
          'loan_id', new.id,
          'miniature_id', new.miniature_id,
          'miniature_name', v_mini.name,
          'owner_name', v_mini.owner,
          'status', new.status,
          'quantity', new.quantity,
          'needed_by', new.needed_by,
          'note', nullif(btrim(coalesce(new.note, '')), '')
        )
      );
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_loan_notification() from public, anon, authenticated;

-- Atomic multi-miniature borrow request RPC grouped per owner with one summary email each.
create or replace function public.request_loan_batch(
  p_items jsonb,
  p_needed_by date default null,
  p_note text default null
)
returns setof public.loans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_item jsonb;
  v_mini_id_text text;
  v_mini_id uuid;
  v_qty integer;
  v_requested jsonb := '{}'::jsonb;
  v_existing_qty integer;
  v_item_count integer;
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_owner_key text;
  v_owner_group record;
  v_group_id uuid;
  v_inserted_loan_id uuid;
  v_inserted_ids uuid[] := array[]::uuid[];
  v_owner_profile public.profiles;
  v_items_payload jsonb;
  v_bullets text;
  v_first_name text;
  v_first_qty integer;
  v_group_count integer;
  v_group_total_qty integer;
  v_subject text;
  v_body text;
  v_req_row record;
  v_owner_label text;
  v_first_created_by uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_approved_user() then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid;

  if not found or not v_profile.approved then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Borrow bag items must be a JSON array.' using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 100 then
    raise exception 'Borrow bag must contain between 1 and 100 items.' using errcode = '22023';
  end if;

  -- Aggregate duplicate miniature IDs and validate input shape
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each borrow bag entry must be an object.' using errcode = '22023';
    end if;

    v_mini_id_text := btrim(coalesce(v_item ->> 'miniature_id', ''));
    begin
      v_mini_id := v_mini_id_text::uuid;
    exception when others then
      raise exception 'Invalid miniature_id in borrow bag.' using errcode = '22023';
    end;

    begin
      v_qty := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception 'Invalid quantity for miniature %.', v_mini_id using errcode = '22023';
    end;

    if v_qty is null or v_qty < 1 then
      raise exception 'Quantity must be at least 1 for miniature %.', v_mini_id using errcode = '22023';
    end if;

    v_existing_qty := coalesce((v_requested ->> v_mini_id::text)::integer, 0);
    v_requested := jsonb_set(
      v_requested,
      array[v_mini_id::text],
      to_jsonb(v_existing_qty + v_qty),
      true
    );
  end loop;

  -- Validate every requested miniature atomically and stage normalized rows
  create temp table if not exists _borrow_bag_stage (
    owner_key text not null,
    owner_label text not null,
    miniature_id uuid not null,
    miniature_name text not null,
    created_by uuid,
    quantity integer not null
  ) on commit drop;
  truncate table _borrow_bag_stage;

  for v_req_row in select key, value from jsonb_each_text(v_requested) loop
    v_mini_id := v_req_row.key::uuid;
    v_qty := v_req_row.value::integer;

    select *
    into v_mini
    from public.miniatures
    where id = v_mini_id;

    if not found then
      raise exception 'Miniature not found (%).', v_mini_id using errcode = '22023';
    end if;

    if v_mini.lendable = false then
      raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
    end if;

    if (
      lower(btrim(coalesce(v_mini.owner, ''))) = lower(btrim(v_profile.username))
      or (not v_profile.is_admin and v_mini.created_by is not null and v_mini.created_by = v_uid)
    ) then
      raise exception 'You cannot request to borrow your own miniature ("%").', v_mini.name using errcode = '42501';
    end if;

    select coalesce(sum(l.quantity), 0)::integer
    into v_borrowed
    from public.loans l
    where l.miniature_id = v_mini.id
      and l.status = 'active';

    v_available := greatest(0, v_mini.quantity - v_borrowed);
    if v_qty > v_available then
      raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
    end if;

    v_owner_label := coalesce(nullif(btrim(v_mini.owner), ''), 'Unknown');
    v_owner_key := lower(v_owner_label);

    insert into _borrow_bag_stage (
      owner_key,
      owner_label,
      miniature_id,
      miniature_name,
      created_by,
      quantity
    )
    values (
      v_owner_key,
      v_owner_label,
      v_mini.id,
      v_mini.name,
      v_mini.created_by,
      v_qty
    );
  end loop;

  -- Insert one grouped batch of pending loans and one notification per owner
  for v_owner_group in
    select s.owner_key
    from _borrow_bag_stage s
    group by s.owner_key
    order by s.owner_key asc
  loop
    v_group_id := gen_random_uuid();
    v_owner_label := null;
    v_first_created_by := null;
    v_first_name := null;
    v_first_qty := 1;
    v_group_count := 0;
    v_group_total_qty := 0;
    v_bullets := '';
    v_items_payload := '[]'::jsonb;

    for v_req_row in
      select *
      from _borrow_bag_stage s
      where s.owner_key = v_owner_group.owner_key
      order by lower(s.miniature_name) asc, s.miniature_name asc
    loop
      if v_owner_label is null then
        v_owner_label := v_req_row.owner_label;
        v_first_created_by := v_req_row.created_by;
        v_first_name := v_req_row.miniature_name;
        v_first_qty := v_req_row.quantity;
      end if;

      insert into public.loans (
        miniature_id,
        borrower_id,
        borrower_name,
        quantity,
        status,
        note,
        needed_by,
        request_group_id
      )
      values (
        v_req_row.miniature_id,
        v_uid,
        v_profile.username,
        v_req_row.quantity,
        'pending',
        v_clean_note,
        p_needed_by,
        v_group_id
      )
      returning id into v_inserted_loan_id;

      v_inserted_ids := array_append(v_inserted_ids, v_inserted_loan_id);
      v_group_count := v_group_count + 1;
      v_group_total_qty := v_group_total_qty + v_req_row.quantity;
      v_bullets := v_bullets || format(E'\n- %s (qty: %s)', v_req_row.miniature_name, v_req_row.quantity);
      v_items_payload := v_items_payload || jsonb_build_array(
        jsonb_build_object(
          'miniature_id', v_req_row.miniature_id,
          'miniature_name', v_req_row.miniature_name,
          'quantity', v_req_row.quantity
        )
      );
    end loop;

    select p.*
    into v_owner_profile
    from public.profiles p
    where lower(btrim(p.username)) = v_owner_group.owner_key
       or (v_first_created_by is not null and p.id = v_first_created_by)
    order by case
      when lower(btrim(p.username)) = v_owner_group.owner_key then 0
      else 1
    end
    limit 1;

    if found
      and v_owner_profile.id <> v_uid
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      if v_group_count = 1 then
        v_subject := format('Borrow request for %s', v_first_name);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_first_name,
          v_first_qty,
          case when p_needed_by is not null then format(E'\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      else
        v_subject := format('Borrow request for %s miniatures from %s', v_group_count, v_profile.username);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s miniatures (%s total):%s%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_group_count,
          v_group_total_qty,
          v_bullets,
          case when p_needed_by is not null then format(E'\n\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'request_group_id', v_group_id,
          'miniature_name', v_first_name,
          'quantity', v_first_qty,
          'owner_name', v_owner_label,
          'borrower_name', v_profile.username,
          'needed_by', p_needed_by,
          'note', v_clean_note,
          'item_count', v_group_count,
          'total_quantity', v_group_total_qty,
          'items', v_items_payload
        )
      );
    end if;
  end loop;

  return query
    select *
    from public.loans
    where id = any(v_inserted_ids)
    order by created_at asc, id asc;
end;
$$;

revoke all on function public.request_loan_batch(jsonb, date, text) from public, anon, authenticated;
grant execute on function public.request_loan_batch(jsonb, date, text) to authenticated;

-- 2. Enable Supabase Realtime on lending tables (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'miniature_availability'
    ) then
      alter publication supabase_realtime add table public.miniature_availability;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'loans'
    ) then
      alter publication supabase_realtime add table public.loans;
    end if;
  end if;
end
$$;

-- 3. Retire legacy contact_email column and update_own_contact_email RPC
drop function if exists public.update_own_contact_email(text);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived_username text;
  is_first_user boolean;
  v_real_email boolean;
  v_confirmed_at timestamptz;
  v_pending_email text;
begin
  derived_username := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Adventurer'
  );

  v_real_email := private.is_real_email(new.email);
  v_confirmed_at := case when v_real_email then new.email_confirmed_at else null end;

  v_pending_email := case
    when private.is_real_email(new.email_change)
      and lower(btrim(new.email_change)) is distinct from lower(btrim(coalesce(new.email, '')))
    then lower(btrim(new.email_change))
    else null
  end;

  select not exists (select 1 from public.profiles) into is_first_user;

  insert into public.profiles (
    id,
    username,
    email,
    email_confirmed_at,
    pending_email,
    approved,
    is_admin
  )
  values (
    new.id,
    derived_username,
    new.email,
    v_confirmed_at,
    v_pending_email,
    is_first_user,
    is_first_user
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function private.sync_profile_auth_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_real_email boolean := private.is_real_email(new.email);
  v_confirmed_at timestamptz := case when v_real_email then new.email_confirmed_at else null end;
  v_pending_email text := case
    when private.is_real_email(new.email_change)
      and lower(btrim(new.email_change)) is distinct from lower(btrim(coalesce(new.email, '')))
    then lower(btrim(new.email_change))
    else null
  end;
begin
  update public.profiles
  set
    email = new.email,
    email_confirmed_at = v_confirmed_at,
    pending_email = v_pending_email
  where id = new.id;

  return new;
end;
$$;

revoke execute on function private.sync_profile_auth_email() from public, anon, authenticated;

alter table public.profiles
  drop constraint if exists profiles_contact_email_format;

alter table public.profiles
  drop column if exists contact_email;

notify pgrst, 'reload schema';
