-- Admin-only approval request notifications and enriched loan payloads for centralized templates.

alter table public.profiles
  add column if not exists notify_admin_approvals boolean not null default true;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.notification_queue'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%event_type%'
  loop
    execute format('alter table public.notification_queue drop constraint %I', v_conname);
  end loop;
end
$$;

alter table public.notification_queue
  add constraint notification_queue_event_type_check
  check (
    event_type in (
      'borrow_requested',
      'borrow_approved',
      'borrow_declined',
      'borrow_returned',
      'account_approved',
      'admin_approval_request',
      'site_update'
    )
  );

drop function if exists public.update_own_notification_preferences(boolean, boolean);

create or replace function public.update_own_notification_preferences(
  p_notify_borrow_requests boolean,
  p_notify_updates boolean,
  p_notify_admin_approvals boolean default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.profiles
  set
    notify_borrow_requests = coalesce(p_notify_borrow_requests, notify_borrow_requests),
    notify_updates = coalesce(p_notify_updates, notify_updates),
    notify_admin_approvals = case
      when is_admin = true and p_notify_admin_approvals is not null then p_notify_admin_approvals
      else notify_admin_approvals
    end
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_notification_preferences(boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.update_own_notification_preferences(boolean, boolean, boolean) to authenticated;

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

create or replace function private.enqueue_admin_approval_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approved = false
    and new.is_admin = false
    and private.is_real_email(new.email)
    and new.email_confirmed_at is not null
    and (tg_op = 'INSERT' or old.email_confirmed_at is null)
  then
    insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
    select
      p.id,
      'admin_approval_request',
      format('New contributor awaiting approval: %s', new.username),
      format(
        E'Hi %s,\n\n%s (%s) confirmed their email and is waiting for contributor approval.\n\nReview contributors:\nhttps://mavisminiatures.github.io/?modal=users\n',
        p.username,
        new.username,
        lower(btrim(new.email))
      ),
      jsonb_build_object(
        'applicant_id', new.id,
        'applicant_name', new.username,
        'applicant_email', lower(btrim(new.email))
      )
    from public.profiles p
    where p.is_admin = true
      and p.approved = true
      and p.id <> new.id
      and private.is_real_email(p.email)
      and p.email_confirmed_at is not null
      and p.notify_admin_approvals = true;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_admin_approval_request() from public, anon, authenticated;

drop trigger if exists trg_profiles_enqueue_admin_approval_request on public.profiles;
create trigger trg_profiles_enqueue_admin_approval_request
  after insert or update of email_confirmed_at on public.profiles
  for each row
  execute function private.enqueue_admin_approval_request();

notify pgrst, 'reload schema';
