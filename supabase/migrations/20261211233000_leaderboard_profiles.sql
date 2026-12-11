alter table public.castle_standings add column public_nickname text, add column nameplate text;

create function public.castle_top_profiles()
returns table(name text, wins integer, losses integer, nameplate text)
language sql stable security definer set search_path = '' as $$
  select coalesce(s.public_nickname, 'Knight ' || s.knight), s.wins, s.losses, s.nameplate
  from public.castle_standings s
  order by s.wins desc, s.losses, s.knight limit 10
$$;

-- NULL leaves a field alone. An empty string clears it.
create function public.castle_update_profile(player_token uuid, nickname text, plate text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  nickname := btrim(nickname);
  if char_length(nickname) > 14 or nickname ~ '[[:cntrl:]]' then
    raise exception 'Invalid public nickname';
  end if;
  if plate <> '' and plate not in ('knight', 'skull', 'tower', 'coin', 'log', 'heart', 'sword', 'chest', 'campfire', 'crystal', 'duck', 'blue_flame', 'cat', 'shield', 'skull_sword', 'flag', 'duck_hat', 'blue_swirl', 'warrior', 'island', 'star', 'potion', 'red_gem', 'duck_king') then
    raise exception 'Unknown nameplate';
  end if;
  update public.castle_standings s
  set public_nickname = case when nickname is null then s.public_nickname else nullif(nickname, '') end,
      nameplate = case when plate is null then s.nameplate else nullif(plate, '') end
  where s.token_hash = sha256(uuid_send(player_token));
  return found;
end
$$;
revoke all on function public.castle_top_profiles(), public.castle_update_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.castle_top_profiles(), public.castle_update_profile(uuid,text,text) to anon;
