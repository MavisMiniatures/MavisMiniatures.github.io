-- Remove compendium/site update email notifications option completely.

drop function if exists public.queue_site_update_notification(text, text);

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

drop function if exists public.update_own_notification_preferences(boolean, boolean, boolean);

create or replace function public.update_own_notification_preferences(
  p_notify_borrow_requests boolean,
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

revoke all on function public.update_own_notification_preferences(boolean, boolean) from public, anon, authenticated;
grant execute on function public.update_own_notification_preferences(boolean, boolean) to authenticated;

delete from public.notification_queue
where event_type = 'site_update';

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
      'admin_approval_request'
    )
  );

alter table public.profiles
  drop column if exists notify_updates;

notify pgrst, 'reload schema';
