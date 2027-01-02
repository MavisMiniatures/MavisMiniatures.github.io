-- Restrict invite codes to Super Admin, add private vs. public miniature visibility (#62),
-- allow unapproved unblocked users up to 5 private non-lendable images,
-- and require at least 1 upload before manual contributor approval.

-- 1. Restrict public.invite_codes RLS policies to Super Admin only
alter policy "Moderators can view invite codes"
  on public.invite_codes
  using (public.is_admin_user());

alter policy "Moderators can create invite codes"
  on public.invite_codes
  with check (public.is_admin_user());

alter policy "Moderators can update invite codes"
  on public.invite_codes
  using (public.is_admin_user())
  with check (public.is_admin_user());

alter policy "Moderators can delete invite codes"
  on public.invite_codes
  using (public.is_admin_user());

-- 2. Add is_public visibility column, private-not-lendable constraint, and partial index
alter table public.miniatures
  add column if not exists is_public boolean not null default true;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.miniatures'::regclass
      and conname = 'miniatures_private_not_lendable'
  ) then
    alter table public.miniatures
      add constraint miniatures_private_not_lendable
      check (is_public = true or lendable = false);
  end if;
end;
$$;

create index if not exists idx_miniatures_is_public_private
  on public.miniatures (owner_id, created_by)
  where is_public = false;

-- 3. Auth helper for unblocked authenticated users & updated can_manage_miniature
create or replace function public.is_authenticated_unblocked_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.is_blocked, false) = false
  );
$$;

revoke all on function public.is_authenticated_unblocked_user() from public, anon;
grant execute on function public.is_authenticated_unblocked_user() to authenticated;

create or replace function public.can_manage_miniature(
  mini_created_by uuid,
  mini_owner text,
  mini_owner_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and coalesce(p.is_blocked, false) = false
      and (
        (coalesce(p.approved, false) = true and (coalesce(p.is_admin, false) = true or p.role = 'admin'))
        or (mini_owner_id is not null and mini_owner_id = (select auth.uid()))
        or (mini_created_by is not null and mini_created_by = (select auth.uid()))
        or (
          mini_owner_id is null
          and mini_owner is not null
          and lower(btrim(p.username)) = lower(btrim(mini_owner))
        )
      )
  );
$$;

-- 4. Update RLS policies on public.miniatures and storage.objects (using ALTER POLICY)
alter policy "Public can view miniatures"
  on public.miniatures
  using (
    (is_active = true and is_public = true)
    or public.is_community_admin_or_above()
    or public.can_manage_miniature(created_by, owner, owner_id)
  );

alter policy "Approved users can add miniatures"
  on public.miniatures
  with check (
    public.is_authenticated_unblocked_user()
    and (is_public = true or lendable = false)
    and (
      (
        public.is_approved_user()
        and (public.is_admin_user() or created_by = (select auth.uid()))
      )
      or (
        not public.is_approved_user()
        and created_by = (select auth.uid())
        and is_public = false
        and lendable = false
      )
    )
  );

alter policy "Approved users can update miniatures"
  on public.miniatures
  using (public.can_manage_miniature(created_by, owner, owner_id))
  with check (
    public.can_manage_miniature(created_by, owner, owner_id)
    and (is_public = true or lendable = false)
    and (
      public.is_approved_user()
      or (is_public = false and lendable = false)
    )
  );

alter policy "Approved users can upload miniature images"
  on storage.objects
  with check (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

alter policy "Approved users can update miniature images"
  on storage.objects
  using (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

alter policy "Approved users can delete miniature images"
  on storage.objects
  using (
    bucket_id = 'miniature-images'::text
    and public.is_authenticated_unblocked_user()
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = ((select auth.uid()))::text
    )
  );

-- 5. Trigger enforcing private-not-lendable and unapproved 5-image cap
create or replace function private.enforce_unapproved_miniature_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_new_images integer := 1;
  v_existing_images integer := 0;
begin
  if v_uid is null then
    if coalesce(new.is_public, true) = false then
      new.lendable := false;
    end if;
    return new;
  end if;

  select p.approved, p.username, p.is_blocked
  into v_profile
  from public.profiles p
  where p.id = v_uid;

  if not found or coalesce(v_profile.is_blocked, false) then
    raise exception 'Account is blocked or unavailable.' using errcode = '42501';
  end if;

  if coalesce(new.is_public, true) = false then
    new.lendable := false;
  end if;

  if not coalesce(v_profile.approved, false) then
    new.is_public := false;
    new.lendable := false;
    new.owner_id := v_uid;
    new.created_by := v_uid;
    new.owner := v_profile.username;

    v_new_images := 1 + case
      when new.additional_images is not null and pg_catalog.jsonb_typeof(new.additional_images) = 'array'
        then pg_catalog.jsonb_array_length(new.additional_images)
      else 0
    end;

    select coalesce(sum(
      1 + case
        when m.additional_images is not null and pg_catalog.jsonb_typeof(m.additional_images) = 'array'
          then pg_catalog.jsonb_array_length(m.additional_images)
        else 0
      end
    ), 0)::integer
    into v_existing_images
    from public.miniatures m
    where (m.owner_id = v_uid or m.created_by = v_uid)
      and (tg_op = 'INSERT' or m.id is distinct from old.id);

    if v_existing_images + v_new_images > 5 then
      raise exception 'Unapproved accounts can upload at most 5 private images.'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger trg_miniatures_enforce_unapproved_rules
  before insert or update
  on public.miniatures
  for each row
  execute function private.enforce_unapproved_miniature_rules();

-- 6. Block borrowing private miniatures and hide private miniatures from public RPCs
create or replace function public.request_loan_batch(
  p_items jsonb,
  p_needed_by date default null::date,
  p_note text default null::text
)
returns setof public.loans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_item jsonb;
  v_mini_id_text text;
  v_mini_id uuid;
  v_qty integer;
  v_requested jsonb := '{}'::jsonb;
  v_existing_qty integer;
  v_item_count integer;
  v_mini public.miniatures;
  v_borrowed integer;
  v_available integer;
  v_owner_key text;
  v_owner_group record;
  v_group_id uuid;
  v_inserted_loan_id uuid;
  v_inserted_ids uuid[] := array[]::uuid[];
  v_owner_profile public.profiles;
  v_items_payload jsonb;
  v_bullets text;
  v_first_name text;
  v_first_qty integer;
  v_group_count integer;
  v_group_total_qty integer;
  v_subject text;
  v_body text;
  v_req_row record;
  v_owner_label text;
  v_first_owner_id uuid;
  v_first_created_by uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_approved_user() then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid;

  if not found or not v_profile.approved then
    raise exception 'Only approved contributors can request to borrow miniatures.' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Borrow bag items must be a JSON array.' using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 100 then
    raise exception 'Borrow bag must contain between 1 and 100 items.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each borrow bag entry must be an object.' using errcode = '22023';
    end if;

    v_mini_id_text := btrim(coalesce(v_item ->> 'miniature_id', ''));
    begin
      v_mini_id := v_mini_id_text::uuid;
    exception when others then
      raise exception 'Invalid miniature_id in borrow bag.' using errcode = '22023';
    end;

    begin
      v_qty := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception 'Invalid quantity for miniature %.', v_mini_id using errcode = '22023';
    end;

    if v_qty is null or v_qty < 1 then
      raise exception 'Quantity must be at least 1 for miniature %.', v_mini_id using errcode = '22023';
    end if;

    v_existing_qty := coalesce((v_requested ->> v_mini_id::text)::integer, 0);
    v_requested := jsonb_set(
      v_requested,
      array[v_mini_id::text],
      to_jsonb(v_existing_qty + v_qty),
      true
    );
  end loop;

  create temp table if not exists _borrow_bag_stage (
    owner_key text not null,
    owner_label text not null,
    owner_id uuid,
    miniature_id uuid not null,
    miniature_name text not null,
    created_by uuid,
    quantity integer not null
  ) on commit drop;
  truncate table _borrow_bag_stage;

  for v_req_row in
    select key, value
    from jsonb_each_text(v_requested)
    order by key::uuid asc
  loop
    v_mini_id := v_req_row.key::uuid;
    v_qty := v_req_row.value::integer;

    select *
    into v_mini
    from public.miniatures
    where id = v_mini_id
    for update;

    if not found then
      raise exception 'Miniature not found (%).', v_mini_id using errcode = '22023';
    end if;

    if coalesce(v_mini.is_public, true) = false then
      raise exception '"%" is private and cannot be borrowed.', v_mini.name using errcode = '22023';
    end if;

    if v_mini.lendable = false then
      raise exception '"%" is marked as Display Only.', v_mini.name using errcode = '22023';
    end if;

    if (
      (v_mini.owner_id is not null and v_mini.owner_id = v_uid)
      or (v_mini.owner_id is null and lower(btrim(coalesce(v_mini.owner, ''))) = lower(btrim(v_profile.username)))
      or (not v_profile.is_admin and v_mini.created_by is not null and v_mini.created_by = v_uid)
    ) then
      raise exception 'You cannot request to borrow your own miniature ("%").', v_mini.name using errcode = '42501';
    end if;

    select coalesce(sum(l.quantity), 0)::integer
    into v_borrowed
    from public.loans l
    where l.miniature_id = v_mini.id
      and l.status = 'active';

    v_available := greatest(0, v_mini.quantity - v_borrowed);
    if v_qty > v_available then
      raise exception 'Only % of "%" available to borrow.', v_available, v_mini.name using errcode = '22023';
    end if;

    v_owner_label := coalesce(nullif(btrim(v_mini.owner), ''), 'Unknown');
    v_owner_key := coalesce(v_mini.owner_id::text, lower(v_owner_label));

    insert into _borrow_bag_stage (
      owner_key,
      owner_label,
      owner_id,
      miniature_id,
      miniature_name,
      created_by,
      quantity
    )
    values (
      v_owner_key,
      v_owner_label,
      v_mini.owner_id,
      v_mini.id,
      v_mini.name,
      v_mini.created_by,
      v_qty
    );
  end loop;

  for v_owner_group in
    select s.owner_key
    from _borrow_bag_stage s
    group by s.owner_key
    order by s.owner_key asc
  loop
    v_group_id := gen_random_uuid();
    v_owner_label := null;
    v_first_owner_id := null;
    v_first_created_by := null;
    v_first_name := null;
    v_first_qty := 1;
    v_group_count := 0;
    v_group_total_qty := 0;
    v_bullets := '';
    v_items_payload := '[]'::jsonb;

    for v_req_row in
      select *
      from _borrow_bag_stage s
      where s.owner_key = v_owner_group.owner_key
      order by lower(s.miniature_name) asc, s.miniature_name asc
    loop
      if v_owner_label is null then
        v_owner_label := v_req_row.owner_label;
        v_first_owner_id := v_req_row.owner_id;
        v_first_created_by := v_req_row.created_by;
        v_first_name := v_req_row.miniature_name;
        v_first_qty := v_req_row.quantity;
      end if;

      insert into public.loans (
        miniature_id,
        borrower_id,
        borrower_name,
        quantity,
        status,
        note,
        needed_by,
        request_group_id
      )
      values (
        v_req_row.miniature_id,
        v_uid,
        v_profile.username,
        v_req_row.quantity,
        'pending',
        v_clean_note,
        p_needed_by,
        v_group_id
      )
      returning id into v_inserted_loan_id;

      v_inserted_ids := array_append(v_inserted_ids, v_inserted_loan_id);
      v_group_count := v_group_count + 1;
      v_group_total_qty := v_group_total_qty + v_req_row.quantity;
      v_bullets := v_bullets || format(E'\n- %s (qty: %s)', v_req_row.miniature_name, v_req_row.quantity);
      v_items_payload := v_items_payload || jsonb_build_array(
        jsonb_build_object(
          'miniature_id', v_req_row.miniature_id,
          'miniature_name', v_req_row.miniature_name,
          'quantity', v_req_row.quantity
        )
      );
    end loop;

    select p.*
    into v_owner_profile
    from public.profiles p
    where (v_first_owner_id is not null and p.id = v_first_owner_id)
       or lower(btrim(p.username)) = lower(btrim(v_owner_label))
       or (v_first_created_by is not null and p.id = v_first_created_by)
    order by case
      when v_first_owner_id is not null and p.id = v_first_owner_id then 0
      when lower(btrim(p.username)) = lower(btrim(v_owner_label)) then 1
      else 2
    end
    limit 1;

    if found
      and v_owner_profile.id <> v_uid
      and private.is_real_email(v_owner_profile.email)
      and v_owner_profile.email_confirmed_at is not null
      and v_owner_profile.notify_borrow_requests = true
    then
      if v_group_count = 1 then
        v_subject := format('Borrow request for %s', v_first_name);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s (qty: %s).%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_first_name,
          v_first_qty,
          case when p_needed_by is not null then format(E'\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      else
        v_subject := format('Borrow request for %s miniatures from %s', v_group_count, v_profile.username);
        v_body := format(
          E'Hi %s,\n\n%s requested to borrow %s miniatures (%s total):%s%s%s\n\nReview incoming requests:\nhttps://mavisminiatures.github.io/?modal=loans&tab=incoming\n',
          v_owner_profile.username,
          v_profile.username,
          v_group_count,
          v_group_total_qty,
          v_bullets,
          case when p_needed_by is not null then format(E'\n\nNeeded by: %s', p_needed_by) else '' end,
          case when v_clean_note is not null then format(E'\nNote: %s', v_clean_note) else '' end
        );
      end if;

      insert into public.notification_queue (recipient_id, event_type, subject, body_text, payload)
      values (
        v_owner_profile.id,
        'borrow_requested',
        v_subject,
        v_body,
        jsonb_build_object(
          'request_group_id', v_group_id,
          'miniature_name', v_first_name,
          'quantity', v_first_qty,
          'owner_name', v_owner_label,
          'borrower_name', v_profile.username,
          'needed_by', p_needed_by,
          'note', v_clean_note,
          'item_count', v_group_count,
          'total_quantity', v_group_total_qty,
          'items', v_items_payload
        )
      );
    end if;
  end loop;

  return query
    select *
    from public.loans
    where id = any(v_inserted_ids)
    order by created_at asc, id asc;
end;
$$;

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
  join public.miniatures m on m.id = i.miniature_id
  where i.library_id = v_lib.id
    and coalesce(m.is_active, true) = true
    and coalesce(m.is_public, true) = true;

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

create or replace function public.get_public_contributor_profiles()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'username', p.username,
        'role', case
          when p.is_admin or p.role = 'admin' then 'admin'
          when p.role = 'community_admin' then 'community_admin'
          else 'contributor'
        end,
        'show_username_symbol', coalesce(p.show_username_symbol, true),
        'username_symbol', p.username_symbol,
        'location_place_id', p.location_place_id,
        'location_country', p.location_country,
        'location_region', p.location_region,
        'location_city', p.location_city,
        'local_game_store', p.local_game_store,
        'pickup_hubs', p.pickup_hubs,
        'exchange_preferences', p.exchange_preferences,
        'exchange_notes', p.exchange_notes,
        'bio', p.bio,
        'favorite_systems', p.favorite_systems,
        'specialties', p.specialties,
        'badges', p.badges,
        'avatar_url', p.avatar_url,
        'avatar_miniature_id', p.avatar_miniature_id,
        'avatar_frame', p.avatar_frame,
        'profile_backdrop', p.profile_backdrop,
        'profile_theme', p.profile_theme,
        'profile_title', p.profile_title,
        'featured_miniature_ids', p.featured_miniature_ids,
        'featured_badge', p.featured_badge,
        'show_decorations_on_cards', coalesce(p.show_decorations_on_cards, true),
        'miniatures_total_count', coalesce(mini_stats.total_count, 0),
        'terrain_total_count', coalesce(mini_stats.terrain_count, 0),
        'all_miniatures_painted', coalesce(mini_stats.all_painted, false),
        'menagerie_types_count', coalesce(mini_stats.menagerie_types_count, 0),
        'public_libraries', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', ul.id,
                'name', ul.name,
                'description', ul.description,
                'miniature_ids', coalesce(lib_items.miniature_ids, array[]::uuid[]),
                'miniature_count', coalesce(lib_items.miniature_count, 0)
              )
              order by lower(btrim(ul.name)) asc
            )
            from public.user_libraries ul
            left join lateral (
              select
                array_agg(uli.miniature_id order by uli.added_at asc) as miniature_ids,
                coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as miniature_count
              from public.user_library_items uli
              join public.miniatures m on m.id = uli.miniature_id
              where uli.library_id = ul.id
                and coalesce(m.is_active, true) = true
                and coalesce(m.is_public, true) = true
            ) lib_items on true
            where ul.user_id = p.id
              and ul.is_public = true
          ),
          '[]'::jsonb
        ),
        'libraries_count', (
          select count(*)::int
          from public.user_libraries ul
          where ul.user_id = p.id
        ),
        'lfg_games_count', (
          select count(*)::int
          from public.game_listings gl
          where gl.host_id = p.id
        ),
        'lfg_signups_count', (
          select count(*)::int
          from public.game_signups gs
          where gs.user_id = p.id
            and gs.status = 'confirmed'
        ),
        'forum_activity_count', (
          select count(*)::int
          from public.forum_posts fp
          where fp.author_id = p.id
        ) + (
          select count(*)::int
          from public.forum_comments fc
          where fc.author_id = p.id
        ),
        'completed_loans_count', (
          select count(*)::int
          from public.loans l
          join public.miniatures m on m.id = l.miniature_id
          where l.status = 'returned'
            and (
              m.owner_id = p.id
              or (
                m.owner_id is null
                and lower(btrim(m.owner)) = lower(btrim(p.username))
              )
            )
        ),
        'created_at', p.created_at
      )
      order by lower(btrim(p.username)) asc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  left join lateral (
    select
      coalesce(sum(greatest(1, coalesce(m.quantity, 1))), 0)::int as total_count,
      coalesce(
        sum(greatest(1, coalesce(m.quantity, 1)))
          filter (where btrim(coalesce(m.creature_type, '')) = 'Terrain'),
        0
      )::int as terrain_count,
      (
        count(*) > 0
        and bool_and('painted' = any(coalesce(m.tags, array[]::text[])))
      ) as all_painted,
      count(distinct btrim(m.creature_type)) filter (
        where btrim(coalesce(m.creature_type, '')) in (
          'Aberration',
          'Beast',
          'Celestial',
          'Construct',
          'Dragon',
          'Elemental',
          'Fey',
          'Fiend',
          'Giant',
          'Humanoid',
          'Monstrosity',
          'Ooze',
          'Plant',
          'Undead'
        )
      )::int as menagerie_types_count
    from public.miniatures m
    where coalesce(m.is_active, true) = true
      and coalesce(m.is_public, true) = true
      and (
        m.owner_id = p.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(p.username))
        )
      )
  ) mini_stats on true
  where p.approved = true
    and coalesce(p.is_blocked, false) = false;
$$;

-- 7. Add p_visibility filtering via search_miniatures_v2 and delegate 13-arg search_miniatures
create or replace function public.search_miniatures_v2(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100,
  p_visibility text default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_escaped_query text := '';
  v_creature_type text := nullif(btrim(coalesce(p_creature_type, '')), '');
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
  v_system text := nullif(btrim(coalesce(p_system, '')), '');
  v_location text := nullif(lower(btrim(coalesce(p_location, ''))), '');
  v_availability text := nullif(lower(btrim(coalesce(p_availability, ''))), '');
  v_visibility text := nullif(lower(btrim(coalesce(p_visibility, ''))), '');
  v_tag_mode text := case when lower(btrim(coalesce(p_tag_mode, 'and'))) = 'or' then 'or' else 'and' end;
  v_sort_by text := lower(btrim(coalesce(p_sort_by, 'name-asc')));
  v_page_size integer := least(greatest(coalesce(p_page_size, 100), 1), 500);
  v_owners text[];
  v_tags text[];
  v_has_ids boolean := p_ids is not null;
  v_requested_page integer := greatest(coalesce(p_page, 1), 1);
  v_result jsonb;
begin
  if v_query is not null then
    v_escaped_query := pg_catalog.regexp_replace(v_query, '([\\%_])', '\\\1', 'g');
  end if;

  if p_owners is not null then
    select coalesce(array_agg(distinct lower(btrim(o))), array[]::text[])
    into v_owners
    from unnest(p_owners) as o
    where btrim(coalesce(o, '')) <> '';
  else
    v_owners := array[]::text[];
  end if;

  if p_tags is not null then
    select coalesce(array_agg(distinct lower(btrim(tg))), array[]::text[])
    into v_tags
    from unnest(p_tags) as tg
    where btrim(coalesce(tg, '')) <> '';
  else
    v_tags := array[]::text[];
  end if;

  if v_has_ids and cardinality(p_ids) = 0 then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'total_count', 0,
      'page', 1,
      'page_size', v_page_size,
      'total_pages', 1,
      'stats', jsonb_build_object(
        'unique_count', 0,
        'total_units', 0,
        'painted_count', 0,
        'lendable_count', 0,
        'display_only_count', 0,
        'available_count', 0,
        'borrowed_count', 0,
        'borrowed_units', 0
      )
    );
  end if;

  with filtered as (
    select
      m.*,
      greatest(1, coalesce(m.quantity, 1)) as _qty,
      (coalesce(m.is_public, true) and coalesce(m.lendable, true)) as _lendable,
      least(greatest(1, coalesce(m.quantity, 1)), greatest(0, coalesce(ma.borrowed_quantity, 0))) as _borrowed_qty
    from public.miniatures m
    left join public.miniature_availability ma on ma.miniature_id = m.id
    left join public.get_public_contributor_locations() pr
      on (m.owner_id is not null and pr.id = m.owner_id)
      or (m.owner_id is null and lower(btrim(pr.username)) = lower(btrim(m.owner)))
    where (not v_has_ids or m.id = any(p_ids))
      and (
        v_visibility is null
        or (v_visibility = 'public' and coalesce(m.is_public, true) = true)
        or (v_visibility = 'private' and coalesce(m.is_public, true) = false)
      )
      and (
        cardinality(v_owners) = 0
        or lower(btrim(m.owner)) = any(v_owners)
      )
      and (v_creature_type is null or lower(btrim(m.creature_type)) = lower(v_creature_type))
      and (v_size is null or lower(btrim(m.size)) = lower(v_size))
      and (v_system is null or lower(btrim(m.system)) = lower(v_system))
      and (
        v_location is null
        or lower(btrim(coalesce(
          nullif(btrim(m.location_override), ''),
          nullif(btrim(concat_ws(
            ', ',
            nullif(btrim(pr.location_city), ''),
            case
              when lower(btrim(coalesce(pr.location_region, ''))) = lower(btrim(coalesce(pr.location_city, '')))
                then null
              else nullif(btrim(pr.location_region), '')
            end,
            nullif(btrim(pr.location_country), '')
          )), ''),
          ''
        ))) = v_location
      )
      and (
        v_availability is null
        or (v_availability = 'display-only' and (not coalesce(m.is_public, true) or coalesce(m.lendable, true) = false))
        or (
          v_availability = 'available'
          and coalesce(m.is_public, true) = true
          and coalesce(m.lendable, true) = true
          and greatest(0, coalesce(m.quantity, 1) - coalesce(ma.borrowed_quantity, 0)) > 0
        )
        or (
          v_availability = 'borrowed'
          and coalesce(m.is_public, true) = true
          and coalesce(m.lendable, true) = true
          and coalesce(ma.borrowed_quantity, 0) > 0
        )
      )
      and (
        cardinality(v_tags) = 0
        or (v_tag_mode = 'or' and coalesce(m.tags, array[]::text[]) && v_tags)
        or (v_tag_mode = 'and' and coalesce(m.tags, array[]::text[]) @> v_tags)
      )
      and (
        v_query is null
        or m.search_tsv @@ pg_catalog.plainto_tsquery('simple', v_query)
        or m.search_text like '%' || lower(v_escaped_query) || '%' escape '\'
      )
  ),
  summary as (
    select
      count(*)::bigint as total_count,
      jsonb_build_object(
        'unique_count', count(*)::int,
        'total_units', coalesce(sum(_qty), 0)::int,
        'painted_count', coalesce(sum(_qty) filter (where 'painted' = any(coalesce(tags, array[]::text[]))), 0)::int,
        'lendable_count', coalesce(sum(_qty) filter (where _lendable), 0)::int,
        'display_only_count', coalesce(sum(_qty) filter (where not _lendable), 0)::int,
        'available_count', coalesce(sum(greatest(0, _qty - _borrowed_qty)) filter (where _lendable), 0)::int,
        'borrowed_count', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int,
        'borrowed_units', coalesce(sum(_borrowed_qty) filter (where _lendable), 0)::int
      ) as stats
    from filtered
  ),
  paging as (
    select
      total_count,
      stats,
      greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer) as total_pages,
      least(
        v_requested_page,
        greatest(1, ceil(total_count::numeric / v_page_size::numeric)::integer)
      ) as clamped_page
    from summary
  ),
  paged as (
    select
      f.*,
      row_number() over (
        order by
          case when v_sort_by = 'name-desc' then lower(f.name) end desc,
          case when v_sort_by = 'newest' then f.created_at end desc,
          case when v_sort_by = 'owner-asc' then lower(f.owner) end asc,
          lower(f.name) asc,
          f.id asc
      ) as _rn
    from filtered f
    order by _rn
    limit v_page_size
    offset ((select clamped_page from paging) - 1) * v_page_size
  )
  select jsonb_build_object(
    'items', coalesce(
      (
        select jsonb_agg(
          pg_catalog.to_jsonb(paged) - 'search_text' - 'search_tsv' - '_qty' - '_lendable' - '_borrowed_qty' - '_rn'
          order by paged._rn
        )
        from paged
      ),
      '[]'::jsonb
    ),
    'total_count', (select total_count from paging),
    'page', (select clamped_page from paging),
    'page_size', v_page_size,
    'total_pages', (select total_pages from paging),
    'stats', (select stats from paging)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.search_miniatures_v2(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer, text) from public;
grant execute on function public.search_miniatures_v2(text, text[], text, text, text, text, text, text[], text, uuid[], text, integer, integer, text) to anon, authenticated;

create or replace function public.search_miniatures(
  p_query text default null,
  p_owners text[] default null,
  p_creature_type text default null,
  p_size text default null,
  p_system text default null,
  p_location text default null,
  p_availability text default null,
  p_tags text[] default null,
  p_tag_mode text default 'and',
  p_ids uuid[] default null,
  p_sort_by text default 'name-asc',
  p_page integer default 1,
  p_page_size integer default 100
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.search_miniatures_v2(
    p_query,
    p_owners,
    p_creature_type,
    p_size,
    p_system,
    p_location,
    p_availability,
    p_tags,
    p_tag_mode,
    p_ids,
    p_sort_by,
    p_page,
    p_page_size,
    null
  );
$$;

-- 8. Upload counts RPC + require >= 1 upload for manual approval
create or replace function public.get_profile_upload_counts(p_user_ids uuid[])
returns table (
  user_id uuid,
  upload_count integer,
  image_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_community_admin_or_above() then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    return;
  end if;

  return query
    select
      p.id as user_id,
      count(m.id)::integer as upload_count,
      coalesce(sum(
        case
          when m.id is null then 0
          else 1 + case
            when m.additional_images is not null and pg_catalog.jsonb_typeof(m.additional_images) = 'array'
              then pg_catalog.jsonb_array_length(m.additional_images)
            else 0
          end
        end
      ), 0)::integer as image_count
    from public.profiles p
    left join public.miniatures m
      on m.owner_id = p.id
      or m.created_by = p.id
      or (
        m.owner_id is null
        and lower(btrim(m.owner)) = lower(btrim(p.username))
      )
    where p.id = any(p_user_ids)
    group by p.id;
end;
$$;

revoke all on function public.get_profile_upload_counts(uuid[]) from public, anon;
grant execute on function public.get_profile_upload_counts(uuid[]) to authenticated;

create or replace function public.moderate_user_account(
  p_profile_id uuid,
  p_approved boolean default null::boolean,
  p_is_blocked boolean default null::boolean,
  p_blocked_reason text default null::text,
  p_role text default null::text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_super boolean := public.is_admin_user();
  v_is_mod boolean := public.is_community_admin_or_above();
  v_target public.profiles;
  v_clean_reason text := nullif(btrim(coalesce(p_blocked_reason, '')), '');
  v_has_upload boolean := false;
begin
  if v_uid is null or not v_is_mod then
    raise exception 'Moderator or admin privileges required.' using errcode = '42501';
  end if;

  if p_profile_id = v_uid then
    raise exception 'You cannot moderate your own account.' using errcode = '22023';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;

  if (v_target.is_admin or v_target.role = 'admin') and not v_is_super then
    raise exception 'Community Admins cannot modify Super Admins.' using errcode = '42501';
  end if;

  if p_role is not null then
    if not v_is_super then
      raise exception 'Only Super Admins can change user roles.' using errcode = '42501';
    end if;
    if p_role not in ('contributor', 'community_admin', 'admin') then
      raise exception 'Invalid role value.' using errcode = '22023';
    end if;
  end if;

  if p_approved = true and not coalesce(v_target.approved, false) then
    select exists (
      select 1
      from public.miniatures m
      where m.owner_id = v_target.id
        or m.created_by = v_target.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(v_target.username))
        )
    )
    into v_has_upload;

    if not v_has_upload then
      raise exception 'User must upload at least one miniature before they can be approved.'
        using errcode = '22023';
    end if;
  end if;

  update public.profiles
  set
    approved = coalesce(p_approved, approved),
    role = coalesce(p_role, role),
    is_admin = case
      when p_role is not null then (p_role = 'admin')
      else is_admin
    end,
    is_blocked = coalesce(p_is_blocked, is_blocked),
    blocked_at = case
      when p_is_blocked = true then now()
      when p_is_blocked = false then null
      else blocked_at
    end,
    blocked_by = case
      when p_is_blocked = true then v_uid
      when p_is_blocked = false then null
      else blocked_by
    end,
    blocked_reason = case
      when p_is_blocked = true then v_clean_reason
      when p_is_blocked = false then null
      else blocked_reason
    end
  where id = p_profile_id
  returning * into v_target;

  return v_target;
end;
$$;

create or replace function private.enforce_approval_requires_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_upload boolean := false;
begin
  if coalesce(old.approved, false) = false
    and new.approved = true
    and new.invited_by_code_id is not distinct from old.invited_by_code_id
  then
    select exists (
      select 1
      from public.miniatures m
      where m.owner_id = new.id
        or m.created_by = new.id
        or (
          m.owner_id is null
          and lower(btrim(m.owner)) = lower(btrim(new.username))
        )
    )
    into v_has_upload;

    if not v_has_upload then
      raise exception 'User must upload at least one miniature before they can be approved.'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger trg_profiles_approval_requires_upload
  before update of approved
  on public.profiles
  for each row
  execute function private.enforce_approval_requires_upload();

notify pgrst, 'reload schema';
