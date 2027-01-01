-- Notification queue cleanup & atomic claiming for transactional email delivery (#4).

create index if not exists idx_notification_queue_cleanup
  on public.notification_queue (status, created_at)
  where status in ('sent', 'skipped', 'failed');

create or replace function public.prune_notification_queue(p_retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_retention_days, 30), 1), 365);
  v_deleted integer := 0;
begin
  delete from public.notification_queue
  where (
    status in ('sent', 'skipped')
    and coalesce(sent_at, created_at) < now() - pg_catalog.make_interval(days => v_days)
  ) or (
    status = 'failed'
    and created_at < now() - pg_catalog.make_interval(days => greatest(v_days, 90))
  );

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_notification_queue(integer) from public, anon, authenticated;
grant execute on function public.prune_notification_queue(integer) to service_role;

create or replace function public.claim_notification_for_delivery(p_notification_id uuid)
returns public.notification_queue
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notification_queue;
begin
  select *
  into v_row
  from public.notification_queue
  where id = p_notification_id
    and status = 'pending'
    and attempts < 3
  for update skip locked;

  if not found then
    return null;
  end if;

  update public.notification_queue
  set attempts = attempts + 1
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.claim_notification_for_delivery(uuid) from public, anon, authenticated;
grant execute on function public.claim_notification_for_delivery(uuid) to service_role;

notify pgrst, 'reload schema';
