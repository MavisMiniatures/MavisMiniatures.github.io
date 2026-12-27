-- Replace in-app roadmap feedback with private Bug Report & Feature Request submissions
-- backed by admin email notifications via public.notification_queue.

create table if not exists public.feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  category text not null check (category in ('bug', 'feature')),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  page_url text,
  user_agent text,
  status text not null default 'open' check (status in ('open', 'reviewed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_feedback_submissions_created_at
  on public.feedback_submissions (created_at desc);

create index if not exists idx_feedback_submissions_user_id
  on public.feedback_submissions (user_id);

create index if not exists idx_feedback_submissions_status_created_at
  on public.feedback_submissions (status, created_at desc);

alter table public.feedback_submissions enable row level security;

drop policy if exists "Approved contributors can submit feedback" on public.feedback_submissions;
create policy "Approved contributors can submit feedback"
  on public.feedback_submissions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'open'
    and public.is_approved_user()
  );

drop policy if exists "Users see own feedback and admins see all" on public.feedback_submissions;
create policy "Users see own feedback and admins see all"
  on public.feedback_submissions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin_user()
  );

drop policy if exists "Admins can update feedback submissions" on public.feedback_submissions;
create policy "Admins can update feedback submissions"
  on public.feedback_submissions
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "Admins can delete feedback submissions" on public.feedback_submissions;
create policy "Admins can delete feedback submissions"
  on public.feedback_submissions
  for delete
  to authenticated
  using (public.is_admin_user());

revoke all on public.feedback_submissions from public, anon;
grant select, insert, update, delete on public.feedback_submissions to authenticated;
grant select on public.feedback_submissions to service_role;

-- Extend notification_queue event types to include feedback_submitted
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
      'feedback_submitted'
    )
  );

create or replace function private.touch_feedback_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.touch_feedback_updated_at() from public, anon, authenticated;

drop trigger if exists trg_feedback_submissions_updated_at on public.feedback_submissions;
create trigger trg_feedback_submissions_updated_at
  before update on public.feedback_submissions
  for each row
  execute function private.touch_feedback_updated_at();

create or replace function private.enqueue_feedback_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text := case when new.category = 'bug' then 'Bug Report' else 'Feature Request' end;
  v_subject text := format('[%s] %s', v_label, btrim(new.title));
  v_page_url text := nullif(btrim(coalesce(new.page_url, '')), '');
  v_body text;
begin
  v_body := format(
    E'New %s submitted by %s:\n\n%s\n\n%s%s\nReview feedback:\nhttps://mavisminiatures.github.io/?modal=faq&tab=feedback\n',
    lower(v_label),
    btrim(new.author_name),
    btrim(new.title),
    btrim(new.description),
    case when v_page_url is not null then format(E'\n\nPage: %s', v_page_url) else '' end
  );

  insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
  select
    p.id,
    'feedback_submitted',
    v_subject,
    v_body,
    jsonb_build_object(
      'feedback_id', new.id,
      'category', new.category,
      'title', btrim(new.title),
      'description', btrim(new.description),
      'author_name', btrim(new.author_name),
      'page_url', v_page_url
    )
  from public.profiles p
  where p.is_admin = true
    and p.approved = true
    and private.is_real_email(p.email)
    and p.email_confirmed_at is not null;

  return new;
end;
$$;

revoke execute on function private.enqueue_feedback_notification() from public, anon, authenticated;

drop trigger if exists trg_feedback_submissions_notify_admins on public.feedback_submissions;
create trigger trg_feedback_submissions_notify_admins
  after insert on public.feedback_submissions
  for each row
  execute function private.enqueue_feedback_notification();

notify pgrst, 'reload schema';
