-- Enforce lendable flag and available quantity atomically inside Postgres using
-- SELECT ... FOR UPDATE on the miniature row so concurrent borrow requests or
-- approvals cannot over-book a miniature.

create or replace function private.enforce_loan_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_should_check boolean := false;
begin
  if tg_op = 'INSERT' and new.status in ('pending', 'active') then
    v_should_check := true;
  elsif tg_op = 'UPDATE'
    and new.status = 'active'
    and (
      old.status is distinct from 'active'
      or old.quantity is distinct from new.quantity
      or old.miniature_id is distinct from new.miniature_id
    )
  then
    v_should_check := true;
  end if;

  if not v_should_check then
    return new;
  end if;

  if new.quantity is null or new.quantity < 1 then
    raise exception 'Loan quantity must be at least 1.' using errcode = '22023';
  end if;

  -- Serialize concurrent borrow requests / approvals for this miniature
  select *
  into v_mini
  from public.miniatures
  where id = new.miniature_id
  for update;

  if not found then
    raise exception 'Miniature not found (%).', new.miniature_id using errcode = '22023';
  end if;

  if v_mini.lendable = false then
    raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
  end if;

  select coalesce(sum(l.quantity), 0)::integer
  into v_borrowed
  from public.loans l
  where l.miniature_id = new.miniature_id
    and l.status = 'active'
    and (tg_op <> 'UPDATE' or l.id <> old.id);

  v_available := greatest(0, v_mini.quantity - v_borrowed);
  if new.quantity > v_available then
    raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_loan_availability() from public, anon, authenticated;

drop trigger if exists trg_loans_enforce_availability on public.loans;
create trigger trg_loans_enforce_availability
  before insert or update of miniature_id, quantity, status on public.loans
  for each row
  execute function private.enforce_loan_availability();

-- Also lock miniature rows in deterministic UUID order inside request_loan_batch
-- to prevent race conditions and deadlocks across concurrent multi-miniature requests.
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

  create temp table if not exists _borrow_bag_stage (
    owner_key text not null,
    owner_label text not null,
    miniature_id uuid not null,
    miniature_name text not null,
    created_by uuid,
    quantity integer not null
  ) on commit drop;
  truncate table _borrow_bag_stage;

  for v_req_row in
    select key, value
    from jsonb_each_text(v_requested)
    order by key::uuid asc
  loop
    v_mini_id := v_req_row.key::uuid;
    v_qty := v_req_row.value::integer;

    select *
    into v_mini
    from public.miniatures
    where id = v_mini_id
    for update;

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

notify pgrst, 'reload schema';
