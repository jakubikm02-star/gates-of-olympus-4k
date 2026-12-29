-- VERSUS: jeden autoritatívny výsledok, trvalý záznam spinov a živé lobby po zápase.
-- NOT APPLIED. Apply by hand to Parkizmus xgpnmxkquxzbhgktjipa only after approval.
--
-- 1) duel_rooms.hp_result: the final result of an HP match. The client writes it together with
--    phase = 'done' in one conditional UPDATE (phase = 'play' and round = N), so the first result
--    wins and a later forfeit (which also requires phase = 'play') can no longer overwrite a K.O.
--    versus_queue_beat already treats any phase other than wait/play as finished.
-- 2) versus_hp_seats: per seat max HP, append-only spin log and live state (spinning, lobby, packs).
--    Realtime stays the fast path; this table recovers spins when the socket drops or the winner left.

alter table public.duel_rooms add column if not exists hp_result jsonb;

-- A finished HP match keeps its result: only the next round may reopen the room.
create or replace function public.versus_hp_result_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.mode = 'hp' and old.hp_result is not null and old.phase in ('done', 'host_out', 'guest_out') then
    if new.phase = 'wait' and coalesce(new.guest_name, '') = '' and new.host_have = 0 and new.guest_have = 0 then
      -- The 4-letter code was reused for a brand new room.
      new.hp_result := null;
      delete from public.versus_hp_seats s where s.code = old.code;
    elsif new.round = old.round then
      new.phase := old.phase;
      new.hp_result := old.hp_result;
      new.host_have := old.host_have;
      new.guest_have := old.guest_have;
      new.host_score := old.host_score;
      new.guest_score := old.guest_score;
    else
      new.hp_result := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists versus_hp_result_guard on public.duel_rooms;
create trigger versus_hp_result_guard before update on public.duel_rooms
  for each row execute function public.versus_hp_result_guard();

create table if not exists public.versus_hp_seats (
  code text not null references public.duel_rooms(code) on delete cascade,
  round int not null,
  seat int not null check (seat in (0, 1)),
  max_hp double precision not null,
  spins jsonb not null default '[]'::jsonb,
  state jsonb not null default '{}'::jsonb,
  seen timestamptz not null default now(),
  primary key (code, round, seat)
);
alter table public.versus_hp_seats enable row level security;
revoke all on public.versus_hp_seats from anon, authenticated;

-- Store my state + new spins and return what I miss from the opponent.
-- p_from = index of the first spin in p_spins; p_known = how many opponent spins I already have.
create or replace function public.versus_hp_sync(
  p_code text, p_round int, p_seat int, p_max_hp double precision,
  p_from int, p_spins jsonb, p_known int, p_state jsonb
)
returns table (stored int, peer_max_hp double precision, peer_total int, peer_from int, peer_spins jsonb, peer_state jsonb, peer_age_ms int)
language plpgsql
security definer
set search_path = public
as $$
declare
  mine int;
  add_n int := 0;
  peer public.versus_hp_seats%rowtype;
  total int := 0;
  known int := greatest(0, coalesce(p_known, 0));
  tail jsonb := '[]'::jsonb;
begin
  if p_seat not in (0, 1) or p_max_hp is null or p_max_hp <= 0 or p_max_hp > 1e12 then return; end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' or pg_column_size(p_state) > 8000 then p_state := '{}'::jsonb; end if;
  if not exists (select 1 from public.duel_rooms d where d.code = p_code and d.mode = 'hp' and d.round = p_round) then return; end if;
  delete from public.versus_hp_seats s where s.code = p_code and s.round < p_round - 1;

  insert into public.versus_hp_seats (code, round, seat, max_hp, state)
  values (p_code, p_round, p_seat, p_max_hp, p_state)
  on conflict (code, round, seat) do update set state = excluded.state, seen = now()
  returning jsonb_array_length(spins) into mine;

  if p_spins is not null and jsonb_typeof(p_spins) = 'array' and pg_column_size(p_spins) < 200000 then
    add_n := jsonb_array_length(p_spins);
    if add_n > 0 and p_from >= 0 and p_from <= mine and p_from + add_n > mine and mine < 2000 then
      update public.versus_hp_seats s
        set spins = s.spins || coalesce((
          select jsonb_agg(e.value order by e.ord)
          from jsonb_array_elements(p_spins) with ordinality e(value, ord)
          where p_from + e.ord - 1 >= mine and p_from + e.ord - 1 < 2000), '[]'::jsonb)
        where s.code = p_code and s.round = p_round and s.seat = p_seat
        returning jsonb_array_length(s.spins) into mine;
    end if;
  end if;

  select * into peer from public.versus_hp_seats s where s.code = p_code and s.round = p_round and s.seat = 1 - p_seat;
  if not found then
    return query select mine, null::double precision, 0, known, tail, null::jsonb, null::int;
    return;
  end if;
  total := jsonb_array_length(peer.spins);
  if total > known then
    select coalesce(jsonb_agg(e.value order by e.ord), '[]'::jsonb) into tail
    from jsonb_array_elements(peer.spins) with ordinality e(value, ord)
    where e.ord > known and e.ord <= known + 40;
  end if;
  return query select mine, peer.max_hp, total, known, tail, peer.state,
    least(2000000000, (extract(epoch from (now() - peer.seen)) * 1000))::int;
end;
$$;

revoke all on function public.versus_hp_sync(text, int, int, double precision, int, jsonb, int, jsonb) from public;
grant execute on function public.versus_hp_sync(text, int, int, double precision, int, jsonb, int, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- Rollback (manual):
-- drop function if exists public.versus_hp_sync(text, int, int, double precision, int, jsonb, int, jsonb);
-- drop table if exists public.versus_hp_seats;
-- drop trigger if exists versus_hp_result_guard on public.duel_rooms;
-- drop function if exists public.versus_hp_result_guard();
-- alter table public.duel_rooms drop column if exists hp_result;
