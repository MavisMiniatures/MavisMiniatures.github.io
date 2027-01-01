-- Rate-limit and optimize AI Auto-Fill (#6).
-- 1. Track per-user AI usage in public.ai_usage_log.
-- 2. Replace full-table tag scan with public.get_top_miniature_tags RPC.
-- 3. Provide atomic per-user rate-limiting RPC public.check_and_record_ai_usage.

create table if not exists public.ai_usage_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_log_user_created_at
  on public.ai_usage_log (user_id, created_at desc);

alter table public.ai_usage_log enable row level security;

drop policy if exists "Users can view own AI usage" on public.ai_usage_log;
create policy "Users can view own AI usage"
  on public.ai_usage_log
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin_user()
  );

revoke all on public.ai_usage_log from public, anon, authenticated;
grant select on public.ai_usage_log to authenticated;
grant all on public.ai_usage_log to service_role;

create or replace function public.get_top_miniature_tags(
  p_limit integer default 150,
  p_forbidden text[] default array['fdm', 'resin', 'hard-plastic', 'painted', 'unpainted', 'primed', 'test']
)
returns table (tag text, usage_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with normalized as (
    select
      btrim(
        regexp_replace(
          regexp_replace(
            regexp_replace(lower(btrim(raw_tag)), '[_\s]+', '-', 'g'),
            '[^a-z0-9/-]', '', 'g'
          ),
          '-+', '-', 'g'
        ),
        '-'
      ) as clean_tag
    from public.miniatures m
    cross join lateral unnest(coalesce(m.tags, array[]::text[])) as raw_tag
  )
  select
    n.clean_tag as tag,
    count(*)::bigint as usage_count
  from normalized n
  where n.clean_tag <> ''
    and not (n.clean_tag = any(coalesce(p_forbidden, array[]::text[])))
  group by n.clean_tag
  order by count(*) desc, n.clean_tag asc
  limit least(greatest(coalesce(p_limit, 150), 1), 500);
$$;

revoke all on function public.get_top_miniature_tags(integer, text[]) from public, anon, authenticated;
grant execute on function public.get_top_miniature_tags(integer, text[]) to authenticated, service_role;

create or replace function public.check_and_record_ai_usage(
  p_hourly_limit integer default 20,
  p_daily_limit integer default 60,
  p_model text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_hourly_limit integer := least(greatest(coalesce(p_hourly_limit, 20), 1), 500);
  v_daily_limit integer := least(greatest(coalesce(p_daily_limit, 60), 1), 5000);
  v_hourly_count integer := 0;
  v_daily_count integer := 0;
  v_oldest_hour timestamptz;
  v_oldest_day timestamptz;
  v_retry_after integer := 0;
begin
  if v_uid is null or not public.is_approved_user() then
    raise exception 'Only approved contributors can use AI Auto-Fill.' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai_usage:' || v_uid::text));

  select count(*)::integer, min(created_at)
  into v_hourly_count, v_oldest_hour
  from public.ai_usage_log
  where user_id = v_uid
    and created_at >= v_now - interval '1 hour';

  select count(*)::integer, min(created_at)
  into v_daily_count, v_oldest_day
  from public.ai_usage_log
  where user_id = v_uid
    and created_at >= v_now - interval '24 hours';

  if v_hourly_count >= v_hourly_limit then
    v_retry_after := greatest(
      60,
      ceil(extract(epoch from ((v_oldest_hour + interval '1 hour') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'reason', 'hourly_limit',
      'hourly_used', v_hourly_count,
      'hourly_limit', v_hourly_limit,
      'daily_used', v_daily_count,
      'daily_limit', v_daily_limit,
      'retry_after_seconds', v_retry_after
    );
  end if;

  if v_daily_count >= v_daily_limit then
    v_retry_after := greatest(
      60,
      ceil(extract(epoch from ((v_oldest_day + interval '24 hours') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'reason', 'daily_limit',
      'hourly_used', v_hourly_count,
      'hourly_limit', v_hourly_limit,
      'daily_used', v_daily_count,
      'daily_limit', v_daily_limit,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.ai_usage_log (user_id, model, created_at)
  values (v_uid, nullif(btrim(coalesce(p_model, '')), ''), v_now);

  delete from public.ai_usage_log
  where user_id = v_uid
    and created_at < v_now - interval '30 days';

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'hourly_used', v_hourly_count + 1,
    'hourly_limit', v_hourly_limit,
    'daily_used', v_daily_count + 1,
    'daily_limit', v_daily_limit,
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.check_and_record_ai_usage(integer, integer, text) from public, anon, authenticated;
grant execute on function public.check_and_record_ai_usage(integer, integer, text) to authenticated, service_role;

notify pgrst, 'reload schema';
