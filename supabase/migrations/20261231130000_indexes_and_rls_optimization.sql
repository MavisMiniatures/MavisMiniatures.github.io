-- Add missing database indexes for filtering, sorting, search, and RLS lookups,
-- and wrap auth.uid() calls in (select auth.uid()) so Postgres evaluates them once per statement.

create extension if not exists pg_trgm;

-- 1. Missing indexes on public.miniatures
create index if not exists idx_miniatures_created_by
  on public.miniatures (created_by);

create index if not exists idx_miniatures_name
  on public.miniatures (name);

create index if not exists idx_miniatures_created_at_desc
  on public.miniatures (created_at desc);

create index if not exists idx_miniatures_owner_lower
  on public.miniatures (lower(btrim(owner)));

create index if not exists idx_miniatures_name_trgm
  on public.miniatures using gin (name gin_trgm_ops);

create index if not exists idx_miniatures_subtitle_trgm
  on public.miniatures using gin (subtitle gin_trgm_ops)
  where subtitle is not null;

create index if not exists idx_miniatures_notes_trgm
  on public.miniatures using gin (notes gin_trgm_ops)
  where notes is not null;

create index if not exists idx_miniatures_fts
  on public.miniatures using gin (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(owner, '') || ' ' ||
      coalesce(creature_type, '') || ' ' ||
      coalesce(size, '') || ' ' ||
      coalesce(system, '') || ' ' ||
      coalesce(subtitle, '') || ' ' ||
      coalesce(notes, '')
    )
  );

-- 2. Missing composite indexes on public.loans
create index if not exists idx_loans_miniature_id_status
  on public.loans (miniature_id, status);

create index if not exists idx_loans_borrower_id_status
  on public.loans (borrower_id, status);

create index if not exists idx_loans_status_updated_at_desc
  on public.loans (status, updated_at desc);

-- 3. Missing index on public.profiles for pending count & admin sorting
create index if not exists idx_profiles_approved_created_at
  on public.profiles (approved, created_at desc);

-- 4. Optimize security-definer RLS helper functions (cache auth.uid() per statement)
create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and approved = true
  );
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_admin = true
  );
$$;

create or replace function public.can_manage_miniature(mini_created_by uuid, mini_owner text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and approved = true
      and (
        is_admin = true
        or (mini_created_by is not null and mini_created_by = (select auth.uid()))
        or (
          mini_owner is not null
          and lower(trim(username)) = lower(trim(mini_owner))
        )
      )
  );
$$;

-- 5. Wrap auth.uid() in (select auth.uid()) inside RLS policies
drop policy if exists "Approved users can add miniatures" on public.miniatures;
create policy "Approved users can add miniatures"
  on public.miniatures
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and (public.is_admin_user() or created_by = (select auth.uid()))
  );

drop policy if exists "Approved users can upload miniature images" on storage.objects;
create policy "Approved users can upload miniature images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Approved users can update miniature images" on storage.objects;
create policy "Approved users can update miniature images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Approved users can delete miniature images" on storage.objects;
create policy "Approved users can delete miniature images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'miniature-images'
    and public.is_approved_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

drop policy if exists "Approved users can request loans and owners can log handoffs" on public.loans;
create policy "Approved users can request loans and owners can log handoffs"
  on public.loans
  for insert
  to authenticated
  with check (
    (
      public.is_approved_user()
      and status = 'pending'
      and borrower_id = (select auth.uid())
    )
    or (
      public.can_manage_loan_miniature(miniature_id)
      and status = 'active'
    )
  );

drop policy if exists "Borrowers can cancel their pending loan requests" on public.loans;
create policy "Borrowers can cancel their pending loan requests"
  on public.loans
  for update
  to authenticated
  using (borrower_id = (select auth.uid()) and status = 'pending')
  with check (borrower_id = (select auth.uid()) and status = 'cancelled');

notify pgrst, 'reload schema';
