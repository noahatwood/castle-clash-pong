-- Recover an active room from the current authenticated identity.
create function public.castle_room_current()
returns uuid
language sql stable security definer set search_path = '' as $$
 select r.id
 from castle_lobby.rooms r
 where r.expires_at > now()
   and auth.uid() in (r.host,r.guest)
 order by r.expires_at desc
 limit 1
$$;

revoke all on function public.castle_room_current() from public, anon, authenticated;
grant execute on function public.castle_room_current() to authenticated;
