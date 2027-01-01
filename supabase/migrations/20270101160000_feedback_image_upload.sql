-- Add optional screenshot/picture upload support to bug reports in public.feedback_submissions.

alter table public.feedback_submissions
  add column if not exists image_url text,
  add column if not exists image_path text;

alter table public.feedback_submissions
  drop constraint if exists feedback_submissions_image_url_check;
alter table public.feedback_submissions
  add constraint feedback_submissions_image_url_check
  check (
    image_url is null
    or (char_length(btrim(image_url)) <= 1000 and image_url ~* '^https?://')
  );

alter table public.feedback_submissions
  drop constraint if exists feedback_submissions_image_path_check;
alter table public.feedback_submissions
  add constraint feedback_submissions_image_path_check
  check (
    image_path is null
    or char_length(btrim(image_path)) <= 300
  );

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
  v_image_url text := nullif(btrim(coalesce(new.image_url, '')), '');
  v_body text;
begin
  v_body := format(
    E'New %s submitted by %s:\n\n%s\n\n%s%s%s\nReview feedback:\nhttps://mavisminiatures.github.io/?modal=faq&tab=feedback\n',
    lower(v_label),
    btrim(new.author_name),
    btrim(new.title),
    btrim(new.description),
    case when v_page_url is not null then format(E'\n\nPage: %s', v_page_url) else '' end,
    case when v_image_url is not null then format(E'\n\nScreenshot: %s', v_image_url) else '' end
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
      'page_url', v_page_url,
      'image_url', v_image_url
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

notify pgrst, 'reload schema';
