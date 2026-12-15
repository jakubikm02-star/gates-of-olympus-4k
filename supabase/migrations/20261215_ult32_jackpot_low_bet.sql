-- ULT-32: 1-FTTB môže padnúť už od stávky 1 € (nizke stávky: len 1-FTTB, šanca × stávka/100). Owner-only pending ostáva.
-- Schválené Martinom 15. 12. 2026 20:47. Pred spustením backup: backup-before-lowbet-*.sql
begin;
CREATE OR REPLACE FUNCTION public.park_jackpot_spin(p_stake numeric, p_eligible boolean, p_skip boolean DEFAULT false, p_player text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  meta public.park_jackpot_meta;
  r public.park_jackpots;
  add numeric;
  resv numeric;
  credit_now numeric := 0;
  pots jsonb;
  pid text;
  rolled text := null;
  forced boolean := false;
  roll numeric;
  must jsonb;
  mine boolean := false;
  low boolean := false;
  scale numeric := 1;
begin
  if p_stake is null or p_stake < 0 or p_stake > 20000 then raise exception 'bad stake'; end if;
  pid := left(coalesce(p_player, ''), 64);
  -- ULT-32 low bet: platený spin pod stávkou 100 (klient posiela p_eligible = false) hrá len o 1-FTTB,
  -- s príspevkom úmerným stávke a šancou na lístok × stávka/100 (stávka odhadnutá z vkladu spinu).
  low := not coalesce(p_eligible, false) and p_stake > 0;
  scale := least(1, p_stake / 100.0);
  insert into public.park_jackpot_meta (id, reserve, players) values (1, 0, '{}') on conflict (id) do nothing;
  select * into meta from public.park_jackpot_meta where id = 1 for update;
  perform 1 from public.park_jackpots for update;

  -- Poistka: opustený lístok starší ako 10 minút sa zahodí.
  if coalesce(meta.pending_tier, '') <> '' and meta.pending_at is not null and meta.pending_at < now() - interval '10 minutes' then
    meta.pending_tier := null;
    meta.pending_player := null;
    meta.pending_at := null;
  end if;

  if pid <> '' then
    select coalesce(amount, 0) into credit_now from public.park_jackpot_credit where player = pid;
    if coalesce(credit_now, 0) > 0 then
      delete from public.park_jackpot_credit where player = pid;
    else credit_now := 0; end if;
  end if;

  resv := case when p_stake > 0 then round(p_stake * 0.003 * 100) / 100 else 0 end;
  meta.reserve := coalesce(meta.reserve, 0) + resv;
  if pid <> '' and coalesce(p_eligible, false) then
    meta.players := array_remove(coalesce(meta.players, '{}'), pid) || pid;
    if coalesce(array_length(meta.players, 1), 0) > 3 then
      meta.players := meta.players[array_length(meta.players, 1) - 2 : array_length(meta.players, 1)];
    end if;
  end if;

  for r in select * from public.park_jackpots order by seed loop
    add := 0;
    if p_stake > 0 and (coalesce(p_eligible, false) or (low and r.id = 'ulica')) then
      add := round(p_stake * r.contrib * 100) / 100;
    end if;
    r.pool := least(r.cap, r.pool + add);
    if coalesce(p_eligible, false) and p_stake > 0 then
      if r.pool >= r.hidden and r.must_left is null then r.must_left := 15; end if;
      if r.must_left is not null then r.must_left := greatest(0, r.must_left - 1); end if;
    elsif low and r.id = 'ulica' then
      -- Nízka stávka: must-hit okno 1-FTTB sa kráti len s pravdepodobnosťou stávka/100.
      if r.pool >= r.hidden and r.must_left is null then r.must_left := 15; end if;
      if r.must_left is not null and random() < scale then r.must_left := greatest(0, r.must_left - 1); end if;
    end if;
    update public.park_jackpots set pool = r.pool, must_left = r.must_left, updated_at = now() where id = r.id;
  end loop;

  if coalesce(meta.pending_tier, '') = '' then
    select id into rolled from public.park_jackpots where must_left = 0 and (not low or id = 'ulica') order by seed limit 1;
    if rolled is not null then
      forced := true;
      -- Nízka stávka dostane vynútený must-hit lístok 1-FTTB len s pravdepodobnosťou stávka/100; inak ostáva must_left = 0 pre ďalší spin.
      if low and random() >= scale then rolled := null; forced := false; end if;
    end if;
    if rolled is null and not forced and low then
      if random() < scale / 2400.0 then rolled := 'ulica'; end if;
    elsif rolled is null and not forced and coalesce(p_eligible, false) and p_stake > 0 then
      roll := random();
      if roll < (1.0/2400) then rolled := 'ulica';
      elsif roll < (1.0/2400 + 1.0/8000) then rolled := 'okres';
      elsif roll < (1.0/2400 + 1.0/8000 + 1.0/22000) then rolled := 'kraj';
      elsif roll < (1.0/2400 + 1.0/8000 + 1.0/22000 + 1.0/80000) then rolled := 'stat';
      end if;
    end if;
    if rolled is not null then
      meta.pending_tier := rolled;
      meta.pending_player := pid;
      meta.pending_at := now();
    end if;
    mine := rolled is not null;
  else
    -- Čakajúci lístok patrí len hráčovi, ktorému padol (starý záznam bez vlastníka ostáva spoločný).
    mine := coalesce(meta.pending_player, '') = '' or meta.pending_player = pid;
    if mine then rolled := meta.pending_tier; end if;
  end if;

  update public.park_jackpot_meta set reserve = meta.reserve, players = meta.players,
    pending_tier = meta.pending_tier, pending_player = meta.pending_player, pending_at = meta.pending_at, updated_at = now() where id = 1;

  select jsonb_object_agg(j.id, jsonb_build_object('pool', j.pool, 'hits', j.hits, 'lastHit', j.last_hit, 'hit', false, 'payout', 0))
    into pots from public.park_jackpots j;
  select jsonb_object_agg(j.id, j.must_left) into must from public.park_jackpots j;

  return json_build_object('pots', pots, 'reserve', meta.reserve, 'hits', '[]'::json, 'credit', credit_now,
    'ticket', rolled, 'force', forced and mine, 'must', must);
end;
$function$
;
commit;
