-- Add optional gallery thumbnail columns so gallery cards load smaller WebP/JPEG
-- previews while the detail modal and lightbox keep the full 1400px photo.

alter table public.miniatures
  add column if not exists thumbnail_url text,
  add column if not exists thumbnail_path text;

notify pgrst, 'reload schema';
