-- ULT-110: spoločný denný výpis tabule po hráčoch pre nový rebríček (ALL TIME HIGH od 24. 12. 2026, WEEKLY,
-- DO VÝPLATY ĎALEKO). ČAKÁ NA SCHVÁLENIE MARTINA. NESPÚŠŤAŤ automaticky.
-- Len čítanie: nič nemení na board_day ani board_player, iba pridá RPC board_days(p_from).
-- Klient ho skúsi zavolať; kým neexistuje (404), poskladá kategórie z denných snímok board_today uložených v zariadení.

create or replace function public.board_days(p_from date)
returns table(day date, id text, nick text, wagered numeric, paid numeric, best numeric, best_how text, best_stake numeric)
language sql
stable
security definer
set search_path = public
as $$
  select d.day,
    left(encode(sha256(convert_to(p.id, 'UTF8')), 'hex'), 16) as id,
    p.nick, d.wagered, d.paid, d.best, d.best_how, d.best_stake
  from public.board_day d
  join public.board_player p on p.id = d.player_id
  where d.day >= greatest(coalesce(p_from, date '2026-12-24'), (timezone('Europe/Bratislava', now()))::date - 400)
    and d.day <= (timezone('Europe/Bratislava', now()))::date
  order by d.day, d.best desc;
$$;

revoke all on function public.board_days(date) from public;
grant execute on function public.board_days(date) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
