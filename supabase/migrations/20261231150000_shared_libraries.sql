-- Allow users to opt-in share a custom library via a read-only public link.

alter table public.user_libraries
  add column if not exists is_public boolean not null default false;

create or replace function public.get_shared_library(p_library_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lib public.user_libraries;
  v_owner_name text;
  v_mini_ids uuid[];
begin
  if p_library_id is null then
    return null;
  end if;

  select *
  into v_lib
  from public.user_libraries
  where id = p_library_id
    and is_public = true;

  if not found then
    return null;
  end if;

  select p.username
  into v_owner_name
  from public.profiles p
  where p.id = v_lib.user_id;

  select array_agg(i.miniature_id order by i.added_at asc)
  into v_mini_ids
  from public.user_library_items i
  where i.library_id = v_lib.id;

  return jsonb_build_object(
    'id', v_lib.id,
    'name', v_lib.name,
    'description', v_lib.description,
    'owner_name', coalesce(v_owner_name, ''),
    'is_public', true,
    'miniature_ids', coalesce(v_mini_ids, array[]::uuid[]),
    'updated_at', v_lib.updated_at
  );
end;
$$;

revoke all on function public.get_shared_library(uuid) from public, anon, authenticated;
grant execute on function public.get_shared_library(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
