-- Add optional Model Information URL (shop page or 3D print file link) to miniatures.

alter table public.miniatures
  add column if not exists model_info_url text;

alter table public.miniatures
  drop constraint if exists miniatures_model_info_url_check;

alter table public.miniatures
  add constraint miniatures_model_info_url_check
  check (
    model_info_url is null
    or (char_length(btrim(model_info_url)) <= 1000 and model_info_url ~* '^https?://')
  );

notify pgrst, 'reload schema';
