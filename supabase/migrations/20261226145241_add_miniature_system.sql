-- Add optional tabletop game system property to miniatures
alter table public.miniatures
  add column if not exists system text;

create index if not exists idx_miniatures_system
  on public.miniatures (system);
