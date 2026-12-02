-- Hide borrower information from public/anon queries while preserving public availability counts.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.miniature_availability (
  miniature_id uuid primary key references public.miniatures(id) on delete cascade,
  borrowed_quantity integer not null check (borrowed_quantity > 0)
);

alter table public.miniature_availability enable row level security;

drop policy if exists "Public can view miniature availability" on public.miniature_availability;
create policy "Public can view miniature availability"
  on public.miniature_availability
  for select
  to anon, authenticated
  using (true);

revoke all on public.miniature_availability from public, anon, authenticated;
grant select on public.miniature_availability to anon, authenticated;

create or replace function private.refresh_miniature_availability(target_miniature_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  total_borrowed integer;
begin
  if target_miniature_id is null then
    return;
  end if;

  if not exists (
    select 1
    from public.miniatures
    where id = target_miniature_id
  ) then
    delete from public.miniature_availability
    where miniature_id = target_miniature_id;
    return;
  end if;

  select coalesce(sum(quantity), 0)::integer
  into total_borrowed
  from public.loans
  where miniature_id = target_miniature_id
    and status = 'active';

  if total_borrowed > 0 then
    insert into public.miniature_availability (miniature_id, borrowed_quantity)
    values (target_miniature_id, total_borrowed)
    on conflict (miniature_id) do update
      set borrowed_quantity = excluded.borrowed_quantity;
  else
    delete from public.miniature_availability
    where miniature_id = target_miniature_id;
  end if;
end;
$$;

revoke execute on function private.refresh_miniature_availability(uuid) from public, anon, authenticated;

create or replace function private.trg_sync_miniature_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'active' then
      perform private.refresh_miniature_availability(old.miniature_id);
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'active' then
      perform private.refresh_miniature_availability(new.miniature_id);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'active' or new.status = 'active' then
      if old.miniature_id is distinct from new.miniature_id then
        perform private.refresh_miniature_availability(old.miniature_id);
      end if;
      perform private.refresh_miniature_availability(new.miniature_id);
    end if;
    return new;
  end if;

  return null;
end;
$$;

revoke execute on function private.trg_sync_miniature_availability() from public, anon, authenticated;

drop trigger if exists trg_loans_sync_availability on public.loans;
create trigger trg_loans_sync_availability
  after insert or update or delete on public.loans
  for each row
  execute function private.trg_sync_miniature_availability();

delete from public.miniature_availability;
insert into public.miniature_availability (miniature_id, borrowed_quantity)
select miniature_id, sum(quantity)::integer
from public.loans
where status = 'active'
group by miniature_id
having sum(quantity) > 0;

drop policy if exists "Public can view active loans; participants and owners view theirs" on public.loans;
drop policy if exists "Borrowers and owners can view their loans" on public.loans;
create policy "Borrowers and owners can view their loans"
  on public.loans
  for select
  to authenticated
  using (
    borrower_id = (select auth.uid())
    or public.can_manage_loan_miniature(miniature_id)
  );

notify pgrst, 'reload schema';
