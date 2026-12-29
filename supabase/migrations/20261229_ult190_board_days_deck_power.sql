-- ULT-190: rebríček – posledný známy tier aj pre hráča, ktorý dnes ešte nehral.
-- PRIPRAVENÉ, NESPÚŠŤAŤ bez výslovného súhlasu Martina.
--
-- Príčina: board_days nevracia deck_power. Klient doplní silu Zostavy len z dnešnej board_today,
-- takže hráč, ktorý dnes ešte nie je v board_today, má v ALL TIME HIGH / WEEKLY / DO VÝPLATY ĎALEKO „TIER —“.
-- deck_power je uložené na board_player (posledná sila, ktorú hráč poslal cez board_power_put).
--
-- Klient funguje aj bez tejto migrácie: doplní poslednú známu silu z board_all (vracia deck_power)
-- a z lokálneho archívu. Táto migrácia to robí priamo v board_days.
-- Mení sa len návratový typ board_days (pridaný stĺpec), dáta sa nemenia.

begin;

drop function if exists public.board_days(date);
create function public.board_days(p_from date)
returns table(day date, id text, nick text, wagered numeric, paid numeric, best numeric, best_how text, best_stake numeric, extra numeric, deck_power integer)
language sql
stable
security definer
set search_path = public
as $$
  select d.day,
    left(encode(sha256(convert_to(p.id, 'UTF8')), 'hex'), 16) as id,
    p.nick, d.wagered, d.paid, d.best, d.best_how, d.best_stake, d.extra,
    p.deck_power
  from public.board_day d
  join public.board_player p on p.id = d.player_id
  where d.day >= greatest(coalesce(p_from, date '2026-12-24'), (timezone('Europe/Bratislava', now()))::date - 400)
    and d.day <= (timezone('Europe/Bratislava', now()))::date
  order by d.day, d.best desc;
$$;

revoke all on function public.board_days(date) from public;
grant execute on function public.board_days(date) to anon, authenticated, service_role;

commit;

notify pgrst, 'reload schema';

-- Kontrola po spustení (len čítanie):
-- select day, nick, deck_power from public.board_days(date '2026-12-24') order by day desc limit 20;
