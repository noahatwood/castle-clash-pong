-- Each room uses two private topics. Only the owner of a seat may send on its topic.
create function public.castle_match_topic_allowed(topic text, sending boolean)
returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(
  select from castle_lobby.rooms r
  where r.approved and r.expires_at > now()
    and auth.uid() in (r.host, r.guest)
    and (
     (topic = 'castle-match:' || r.id || ':host' and (not sending or auth.uid() = r.host))
     or (topic = 'castle-match:' || r.id || ':guest' and (not sending or auth.uid() = r.guest))
    )
 )
$$;
revoke all on function public.castle_match_topic_allowed(text,boolean) from public, anon, authenticated;
grant execute on function public.castle_match_topic_allowed(text,boolean) to authenticated;

create policy "Read own castle match topics" on realtime.messages for select to authenticated
 using (extension = 'broadcast' and public.castle_match_topic_allowed(realtime.topic(), false));
create policy "Send to own castle match seat" on realtime.messages for insert to authenticated
 with check (extension = 'broadcast' and public.castle_match_topic_allowed(realtime.topic(), true));
