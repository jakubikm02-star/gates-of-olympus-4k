-- ULT-217: Zdvihnutie stropu deck_power z 20 000 na 200 000 pre jednotnú silu karty.
-- Projekt: xgpnmxkquxzbhgktjipa (Parkizmus). Schválil Martin 30. 12. 2026.

alter table public.board_player
  drop constraint if exists board_player_deck_power_chk;

alter table public.board_player
  add constraint board_player_deck_power_chk check (deck_power >= 0 and deck_power <= 200000);

create or replace function public.board_power_put(p_id text, p_power integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pw integer := coalesce(p_power, 0);
begin
  if p_id is null or char_length(p_id) < 8 or char_length(p_id) > 64 or p_id !~ '^[A-Za-z0-9-]+$' then
    raise exception 'id';
  end if;
  if pw < 1 or pw > 200000 then
    raise exception 'power';
  end if;
  insert into public.board_player as p (id, nick, deck_power)
  values (p_id, 'Anonym', pw)
  on conflict (id) do update
    set deck_power = excluded.deck_power
    where p.deck_power is distinct from excluded.deck_power;
end;
$$;

revoke all on function public.board_power_put(text, integer) from public;
grant execute on function public.board_power_put(text, integer) to anon, authenticated, service_role;
