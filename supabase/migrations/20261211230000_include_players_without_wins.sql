-- Rank every player with a shared result, including players whose first match was a loss.
drop index public.castle_rank;
create index castle_rank on public.castle_standings (wins desc, losses, knight);

create or replace function public.castle_top()
returns table(name text, wins integer, losses integer)
language sql stable security definer set search_path = '' as $$
  select 'Knight ' || s.knight, s.wins, s.losses
  from public.castle_standings s
  order by s.wins desc, s.losses, s.knight limit 10
$$;

