-- Private lobby storage. Clients can only use the authenticated functions below.
create schema castle_lobby;
revoke all on schema castle_lobby from public, anon, authenticated;

create table castle_lobby.rooms (
  id uuid primary key default gen_random_uuid(),
  invite_hash bytea unique not null,
  host uuid unique not null,
  guest uuid,
  request_id uuid,
  approved boolean not null default false,
  expires_at timestamptz not null default now() + interval '10 minutes',
  check (guest is distinct from host),
  check ((guest is null) = (request_id is null)),
  check (not approved or guest is not null)
);

create table castle_lobby.join_attempts (
  player uuid primary key,
  attempted_at timestamptz not null
);
alter table castle_lobby.rooms enable row level security;
alter table castle_lobby.join_attempts enable row level security;

create function public.castle_room_create()
returns table(room_id uuid, invite uuid)
language plpgsql security definer set search_path = '' as $$
declare
  player uuid := auth.uid();
  secret uuid := gen_random_uuid();
begin
  if player is null then return; end if;
  -- Serialize creation so simultaneous requests cannot exceed the lobby cap.
  perform pg_advisory_xact_lock(94512, 1);
  delete from castle_lobby.rooms r where r.expires_at <= now();
  delete from castle_lobby.join_attempts a where a.attempted_at < now() - interval '10 minutes';
  if exists (select from castle_lobby.rooms r where r.host = player or r.guest = player) then
    raise exception 'Leave the current room first';
  end if;
  if (select count(*) from castle_lobby.rooms) >= 2 then
    raise exception 'The waiting rooms are full';
  end if;
  return query
    insert into castle_lobby.rooms (host, invite_hash)
    values (player, sha256(uuid_send(secret)))
    returning id, secret;
end
$$;

create function public.castle_room_join(invite uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  player uuid := auth.uid();
  joined_room uuid;
begin
  if player is null then return null; end if;
  -- Apply the cooldown to failed attempts as well as successful joins.
  insert into castle_lobby.join_attempts as a values (player, now())
  on conflict on constraint join_attempts_pkey do update set attempted_at = excluded.attempted_at
  where a.attempted_at <= now() - interval '2 seconds';
  if not found then return null; end if;

  perform pg_advisory_xact_lock(94512, 1);
  if exists (
    select from castle_lobby.rooms r
    where r.expires_at > now() and (r.host = player or r.guest = player)
      and r.invite_hash is distinct from sha256(uuid_send(invite))
  ) then return null; end if;

  update castle_lobby.rooms r
  set guest = player, request_id = coalesce(r.request_id, gen_random_uuid())
  where r.invite_hash = sha256(uuid_send(invite))
    and r.expires_at > now() and r.host <> player and (r.guest is null or r.guest = player)
  returning r.id into joined_room;
  return joined_room;
end
$$;

create function public.castle_room_status(room_id uuid)
returns table(seat text, state text, expires_at timestamptz, pending_request uuid)
language sql stable security definer set search_path = '' as $$
  select case when r.host = auth.uid() then 'host' else 'guest' end,
         case when r.approved then 'ready'
              when r.guest is not null then 'awaiting_approval'
              else 'waiting' end,
         r.expires_at,
         case when r.host = auth.uid() and not r.approved then r.request_id end
  from castle_lobby.rooms r
  where r.id = room_id and r.expires_at > now() and auth.uid() in (r.host, r.guest)
$$;

create function public.castle_room_approve(room_id uuid, pending_request uuid, allow_guest boolean)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if allow_guest is null then return false; end if;
  update castle_lobby.rooms r
  set approved = allow_guest,
      guest = case when allow_guest then r.guest end,
      request_id = case when allow_guest then r.request_id end
  where r.id = room_id and r.expires_at > now()
    and r.host = auth.uid() and not r.approved and r.request_id = pending_request;
  return found;
end
$$;

create function public.castle_room_leave(room_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from castle_lobby.rooms r where r.id = room_id and r.host = auth.uid();
  if found then return true; end if;
  update castle_lobby.rooms r set guest = null, request_id = null, approved = false
  where r.id = room_id and r.guest = auth.uid() and r.expires_at > now();
  return found;
end
$$;

revoke all on function public.castle_room_create(), public.castle_room_join(uuid),
  public.castle_room_status(uuid), public.castle_room_approve(uuid, uuid, boolean),
  public.castle_room_leave(uuid) from public, anon, authenticated;
grant execute on function public.castle_room_create(), public.castle_room_join(uuid),
  public.castle_room_status(uuid), public.castle_room_approve(uuid, uuid, boolean),
  public.castle_room_leave(uuid) to authenticated;
