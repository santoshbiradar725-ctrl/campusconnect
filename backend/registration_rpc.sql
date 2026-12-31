-- Apply this once in the Supabase SQL Editor. IDs in the supplied Flask API
-- are UUIDs. Existing duplicate registrations must be resolved before the
-- unique index can be created.
alter table public.events add column if not exists description text;
alter table public.events add column if not exists event_date date;
alter table public.events add column if not exists event_time time;
alter table public.events add column if not exists location text;

-- The UI has no sign-in or account picker. Create one stable anonymous role
-- profile per browser installation so registrations still reference users.id.
create or replace function public.ensure_workspace_profile(p_profile_id uuid, p_role text)
returns setof public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  current_profile public.users%rowtype;
  normalized_role text := lower(trim(p_role));
begin
  if normalized_role not in ('student', 'organizer') then
    raise exception 'Only student and organizer workspace profiles can be provisioned';
  end if;

  select * into current_profile from public.users where id = p_profile_id;
  if found then
    if lower(trim(current_profile.role::text)) <> normalized_role then
      raise exception 'This workspace profile is already assigned to another role';
    end if;
    return next current_profile;
    return;
  end if;

  insert into public.users (id, email, role)
  values (
    p_profile_id,
    'guest.' || replace(p_profile_id::text, '-', '') || '@anonymous.invalid',
    normalized_role
  )
  on conflict (id) do nothing;

  return query select * from public.users where id = p_profile_id;
end;
$$;

revoke all on function public.ensure_workspace_profile(uuid, text) from public;
grant execute on function public.ensure_workspace_profile(uuid, text) to anon, authenticated;

create unique index if not exists registrations_user_event_unique
  on public.registrations (user_id, event_id);

create or replace function public.register_for_event(p_user_id uuid, p_event_id uuid)
returns setof public.registrations
language plpgsql
security definer
set search_path = public
as $$
declare
  current_event public.events%rowtype;
  registered_count bigint;
begin
  select * into current_event
  from public.events
  where id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;
  if lower(coalesce(current_event.status::text, 'open')) <> 'open' then
    raise exception 'Registration is closed for this event';
  end if;

  if exists (
    select 1 from public.registrations
    where user_id = p_user_id and event_id = p_event_id
  ) then
    raise exception 'You are already registered for this event';
  end if;

  if current_event.capacity is not null then
    select count(*) into registered_count
    from public.registrations where event_id = p_event_id;
    if registered_count >= current_event.capacity then
      raise exception 'This event is full';
    end if;
  end if;

  return query
  insert into public.registrations (user_id, event_id)
  values (p_user_id, p_event_id)
  returning *;
end;
$$;

revoke all on function public.register_for_event(uuid, uuid) from public;
grant execute on function public.register_for_event(uuid, uuid) to anon, authenticated;

-- Cancel only the requested student/event pair. This RPC is used because the
-- current anonymous demo has no table DELETE policy; it deliberately does not
-- delete by event_id alone or remove the event itself.
create or replace function public.cancel_registration(p_user_id uuid, p_event_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  delete from public.registrations
  where user_id = p_user_id and event_id = p_event_id;

  get diagnostics deleted_count = row_count;
  return deleted_count > 0;
end;
$$;

revoke all on function public.cancel_registration(uuid, uuid) from public;
grant execute on function public.cancel_registration(uuid, uuid) to anon, authenticated;

-- Keep edits from reducing capacity below the number already registered.
create or replace function public.prevent_capacity_below_registrations()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  registered_count bigint;
begin
  if new.capacity is not null and (tg_op = 'INSERT' or new.capacity is distinct from old.capacity) then
    select count(*) into registered_count
    from public.registrations where event_id = new.id;
    if registered_count > new.capacity then
      raise exception 'Capacity cannot be lower than the current registration count (%)', registered_count;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists events_capacity_guard on public.events;
create trigger events_capacity_guard
before insert or update of capacity on public.events
for each row execute function public.prevent_capacity_below_registrations();

create or replace function public.delete_event_with_registrations(p_event_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.events where id = p_event_id for update;
  if not found then
    return false;
  end if;
  delete from public.registrations where event_id = p_event_id;
  delete from public.events where id = p_event_id;
  return true;
end;
$$;

revoke all on function public.delete_event_with_registrations(uuid) from public;
grant execute on function public.delete_event_with_registrations(uuid) to anon, authenticated;

-- Make newly-created RPC signatures visible to Supabase/PostgREST immediately.
notify pgrst, 'reload schema';
