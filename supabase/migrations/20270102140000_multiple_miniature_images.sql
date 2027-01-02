-- Support multiple images per miniature entry (#80).
-- The primary/cover image stays in image_url/image_path/thumbnail_url/thumbnail_path
-- for full backwards compatibility; additional images are stored in order here.

alter table public.miniatures
  add column if not exists additional_images jsonb not null default '[]'::jsonb;

alter table public.miniatures
  drop constraint if exists miniatures_additional_images_check;

alter table public.miniatures
  add constraint miniatures_additional_images_check
    check (
      jsonb_typeof(additional_images) = 'array'
      and jsonb_array_length(additional_images) <= 10
    );

notify pgrst, 'reload schema';
