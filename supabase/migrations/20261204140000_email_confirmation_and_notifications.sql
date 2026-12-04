-- Option A user management:
-- 1. Confirmed real emails synced from auth.users -> public.profiles
-- 2. Username availability & confirmed-only password reset eligibility RPCs
-- 3. Notification preferences, notification_queue, and automatic triggers

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_real_email(raw_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    coalesce(btrim(raw_email), '') <> ''
    and position('@' in btrim(raw_email)) > 1
    and lower(btrim(raw_email)) !~ '@mavis\.local$';
$$;

revoke execute on function private.is_real_email(text) from public, anon, authenticated;

alter table public.profiles
  add column if not exists email_confirmed_at timestamptz,
  add column if not exists pending_email text,
  add column if not exists notify_borrow_requests boolean not null default true,
  add column if not exists notify_updates boolean not null default true;

alter table public.profiles
  drop constraint if exists profiles_pending_email_format;

alter table public.profiles
  add constraint profiles_pending_email_format
  check (
    pending_email is null
    or (
      length(pending_email) <= 254
      and pending_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  );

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
    contact_email,
    email_confirmed_at,
    pending_email,
    approved,
    is_admin
  )
  values (
    new.id,
    derived_username,
    new.email,
    case when v_real_email and v_confirmed_at is not null then lower(btrim(new.email)) else null end,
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
    contact_email = case
      when v_real_email and v_confirmed_at is not null then lower(btrim(new.email))
      else contact_email
    end,
    pending_email = v_pending_email
  where id = new.id;

  return new;
end;
$$;

revoke execute on function private.sync_profile_auth_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_synced on auth.users;
create trigger on_auth_user_email_synced
  after update of email, email_confirmed_at, email_change on auth.users
  for each row
  execute function private.sync_profile_auth_email();

-- Backfill existing profiles from auth.users (never treating @mavis.local as confirmed)
update public.profiles p
set
  email = u.email,
  email_confirmed_at = case
    when private.is_real_email(u.email) then u.email_confirmed_at
    else null
  end,
  contact_email = case
    when private.is_real_email(u.email) and u.email_confirmed_at is not null
      then lower(btrim(u.email))
    else p.contact_email
  end,
  pending_email = case
    when private.is_real_email(u.email_change)
      and lower(btrim(u.email_change)) is distinct from lower(btrim(coalesce(u.email, '')))
    then lower(btrim(u.email_change))
    else null
  end
from auth.users u
where u.id = p.id;

create or replace function public.is_username_available(candidate_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    btrim(coalesce(candidate_username, '')) <> ''
    and not exists (
      select 1
      from public.profiles p
      where lower(btrim(p.username)) = lower(btrim(candidate_username))
    );
$$;

revoke all on function public.is_username_available(text) from public, anon, authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;

create or replace function public.resolve_login_email(login_identifier text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.email
  from public.profiles p
  where lower(btrim(p.username)) = lower(btrim(coalesce(login_identifier, '')))
    and p.email is not null
  limit 1;
$$;

revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

create or replace function public.resolve_password_reset_email(login_identifier text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id text := lower(btrim(coalesce(login_identifier, '')));
  v_profile public.profiles;
begin
  if v_id = '' then
    return jsonb_build_object('eligible', false, 'reason', 'not_found', 'email', null);
  end if;

  select p.*
  into v_profile
  from public.profiles p
  where lower(btrim(p.username)) = v_id
     or (private.is_real_email(p.email) and lower(btrim(p.email)) = v_id)
  order by case when lower(btrim(p.username)) = v_id then 0 else 1 end
  limit 1;

  if not found then
    return jsonb_build_object('eligible', false, 'reason', 'not_found', 'email', null);
  end if;

  if private.is_real_email(v_profile.email) and v_profile.email_confirmed_at is not null then
    return jsonb_build_object(
      'eligible', true,
      'reason', 'ok',
      'email', lower(btrim(v_profile.email))
    );
  end if;

  return jsonb_build_object('eligible', false, 'reason', 'unconfirmed', 'email', null);
end;
$$;

revoke all on function public.resolve_password_reset_email(text) from public, anon, authenticated;
grant execute on function public.resolve_password_reset_email(text) to anon, authenticated;

create or replace function public.update_own_notification_preferences(
  p_notify_borrow_requests boolean,
  p_notify_updates boolean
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
    notify_updates = coalesce(p_notify_updates, notify_updates)
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_own_notification_preferences(boolean, boolean) from public, anon, authenticated;
grant execute on function public.update_own_notification_preferences(boolean, boolean) to authenticated;

-- Notification Queue (service-role / backend worker only)
create table if not exists public.notification_queue (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'borrow_requested',
      'borrow_approved',
      'borrow_declined',
      'borrow_returned',
      'account_approved',
      'site_update'
    )
  ),
  subject text not null,
  body_text text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_notification_queue_pending
  on public.notification_queue (created_at asc)
  where status = 'pending';

alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from public, anon, authenticated;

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
          'borrower_name', new.borrower_name,
          'quantity', new.quantity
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
          'status', new.status,
          'quantity', new.quantity
        )
      );
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_loan_notification() from public, anon, authenticated;

drop trigger if exists trg_loans_enqueue_notification on public.loans;
create trigger trg_loans_enqueue_notification
  after insert or update of status on public.loans
  for each row
  execute function private.enqueue_loan_notification();

create or replace function private.enqueue_profile_approval_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.approved = false
    and new.approved = true
    and private.is_real_email(new.email)
    and new.email_confirmed_at is not null
    and new.notify_updates = true
  then
    insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
    values (
      new.id,
      'account_approved',
      'Your Mavis'' Miniatures contributor access is approved!',
      format(
        E'Hi %s,\n\nAn admin approved your Mavis'' Miniatures account. You can now add miniatures and send borrow requests.\n\nOpen the compendium:\nhttps://mavisminiatures.github.io/\n',
        new.username
      ),
      jsonb_build_object('profile_id', new.id)
    );
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_profile_approval_notification() from public, anon, authenticated;

drop trigger if exists trg_profiles_enqueue_approval on public.profiles;
create trigger trg_profiles_enqueue_approval
  after update of approved on public.profiles
  for each row
  execute function private.enqueue_profile_approval_notification();

create or replace function public.queue_site_update_notification(p_subject text, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_count integer := 0;
begin
  if not public.is_admin_user() then
    raise exception 'Admin privileges required.' using errcode = '42501';
  end if;

  if v_subject = '' or v_body = '' then
    raise exception 'Subject and message body are required.' using errcode = '22023';
  end if;

  insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
  select
    p.id,
    'site_update',
    v_subject,
    v_body,
    jsonb_build_object('queued_by', auth.uid())
  from public.profiles p
  where p.approved = true
    and private.is_real_email(p.email)
    and p.email_confirmed_at is not null
    and p.notify_updates = true;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.queue_site_update_notification(text, text) from public, anon, authenticated;
grant execute on function public.queue_site_update_notification(text, text) to authenticated;

notify pgrst, 'reload schema';
