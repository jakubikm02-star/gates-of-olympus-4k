-- ULT-144: DO VÝPLATY ĎALEKO so všetkými pohybmi kreditu pre VŠETKÝCH hráčov.
-- PRIPRAVENÉ, NESPÚŠŤAŤ bez výslovného súhlasu Martina.
--
-- Dnes board_day nesie len wagered a paid (stávky a výhry zapísané cez bumpToday).
-- Pohyby mimo tabule (tikety, upgrady, odomknutia, nápoveda, kaucia VERSUS, exekúcia, darčeky,
-- rebate, odložená 1-FTTB) server neukladá. Klient ich má len vo vlastnom zariadení.
--
-- Bez tejto migrácie: vlastný riadok ráta všetky pohyby z lokálneho denníka, ostatní hráči
-- ostávajú na paid − wagered.
--
-- Po migrácii: klient pošle svoj denný súčet pohybov mimo tabule (extra) a board_days ho vráti.
-- extra môže byť záporné. board_put / board_put2 sa nemenia, takže ALL TIME HIGH a WEEKLY ostávajú.

alter table public.board_day add column if not exists extra numeric not null default 0;

create or replace function public.board_extra_put(p_id text, p_extra numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (timezone('Europe/Bratislava', now()))::date;
  extra numeric := round(coalesce(p_extra, 0), 2);
begin
  if p_id is null or char_length(p_id) < 8 or char_length(p_id) > 64 or p_id !~ '^[A-Za-z0-9-]+$' then
    raise exception 'id';
  end if;
  if extra < -100000000 or extra > 100000000 then
    raise exception 'extra';
  end if;
  if not exists (select 1 from public.board_player where id = p_id) then
    insert into public.board_player (id, nick) values (p_id, 'Anonym') on conflict (id) do nothing;
  end if;
  insert into public.board_day as d (player_id, day, wagered, paid, best, extra)
  values (p_id, today, 0, 0, 0, extra)
  on conflict (player_id, day) do update set extra = excluded.extra;
end;
$$;

revoke all on function public.board_extra_put(text, numeric) from public;
grant execute on function public.board_extra_put(text, numeric) to anon, authenticated, service_role;

-- Rozšírenie návrhu board_days (notes/ult110-board-days-migration.sql) o stĺpec extra.
-- Ak board_days ešte neexistuje, vytvorí sa; ak existuje bez extra, treba ho najprv zahodiť,
-- lebo návratový typ sa mení.
drop function if exists public.board_days(date);
create function public.board_days(p_from date)
returns table(day date, id text, nick text, wagered numeric, paid numeric, best numeric, best_how text, best_stake numeric, extra numeric)
language sql
stable
security definer
set search_path = public
as $$
  select d.day,
    left(encode(sha256(convert_to(p.id, 'UTF8')), 'hex'), 16) as id,
    p.nick, d.wagered, d.paid, d.best, d.best_how, d.best_stake, d.extra
  from public.board_day d
  join public.board_player p on p.id = d.player_id
  where d.day >= greatest(coalesce(p_from, date '2026-12-24'), (timezone('Europe/Bratislava', now()))::date - 400)
    and d.day <= (timezone('Europe/Bratislava', now()))::date
  order by d.day, d.best desc;
$$;

revoke all on function public.board_days(date) from public;
grant execute on function public.board_days(date) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
