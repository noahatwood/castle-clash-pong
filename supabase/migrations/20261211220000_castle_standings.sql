-- Only the two RPCs below are exposed to the game.
create table public.castle_standings (
  knight bigint generated always as identity primary key,
  token_hash bytea unique not null,
  wins integer not null default 0,
  losses integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.castle_standings enable row level security;
revoke all on public.castle_standings from public, anon, authenticated;
create index castle_rank on public.castle_standings (wins desc, losses, knight) where wins > 0;

create function public.castle_top()
returns table(name text, wins integer, losses integer)
language sql stable security definer set search_path = '' as $$
  select 'Knight ' || s.knight, s.wins, s.losses
  from public.castle_standings s where s.wins > 0
  order by s.wins desc, s.losses, s.knight limit 10
$$;

-- Each browser generates a private random token per local nickname.
-- A null seat is a computer opponent or a duplicate nickname.
create function public.castle_result(winner uuid, loser uuid)
returns table(won boolean, name text)
language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if winner is not distinct from loser then
    raise exception 'Invalid players';
  end if;
  return query
  insert into public.castle_standings as s (token_hash, wins, losses)
    select sha256(uuid_send(t)), (t is not distinct from winner)::int,
           (t is not distinct from loser)::int
    from unnest(array[winner, loser]) t where t is not null order by 1
  on conflict (token_hash) do update
    set wins = s.wins + excluded.wins, losses = s.losses + excluded.losses, updated_at = now()
    where s.updated_at <= now() - interval '5 seconds'
  returning s.token_hash is not distinct from sha256(uuid_send(winner)), 'Knight ' || s.knight;
  get diagnostics changed = row_count;
  if changed <> num_nonnulls(winner, loser) then
    raise exception 'Results too close together';
  end if;
end
$$;
revoke all on function public.castle_top(), public.castle_result(uuid,uuid) from public, anon, authenticated;
grant execute on function public.castle_top(), public.castle_result(uuid,uuid) to anon;
