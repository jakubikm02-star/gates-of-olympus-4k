-- ULT-32 NÁVRH, NESPUSTENÉ. Čaká na schválenie Martina.
-- Problém: park_jackpot_spin vráti čakajúci FTTB lístok (meta.pending_tier) KAŽDÉMU hráčovi,
-- ktorý medzitým točí, a park_jackpot_claim nekontroluje, kto lístok vyžreboval
-- (meta.pending_player sa zapisuje, ale nikde nečíta). Iný hráč tak môže pot zobrať,
-- a pôvodný hráč dostane pri svojom claime prázdne hits (výplata 0).
-- Oprava: lístok dostane a uplatní len hráč, ktorému padol. Poistka proti zaseknutiu:
-- ak vlastník lístok neuplatní do 10 minút, čakanie sa zruší (pot ostáva, nič sa nevypláca).
-- Klient neposiela čas, netreba meniť klienta. Pred spustením uložiť aktuálne definície (rollback).

begin;

alter table public.park_jackpot_meta add column if not exists pending_at timestamptz;

create or replace function public.park_jackpot_spin(p_stake numeric, p_eligible boolean, p_skip boolean default false, p_player text default ''::text)
 returns json language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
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
begin
  if p_stake is null or p_stake < 0 or p_stake > 20000 then raise exception 'bad stake'; end if;
  pid := left(coalesce(p_player, ''), 64);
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
    if p_stake > 0 and coalesce(p_eligible, false) then
      add := round(p_stake * r.contrib * 100) / 100;
    end if;
    r.pool := least(r.cap, r.pool + add);
    if coalesce(p_eligible, false) and p_stake > 0 then
      if r.pool >= r.hidden and r.must_left is null then r.must_left := 15; end if;
      if r.must_left is not null then r.must_left := greatest(0, r.must_left - 1); end if;
    end if;
    update public.park_jackpots set pool = r.pool, must_left = r.must_left, updated_at = now() where id = r.id;
  end loop;

  if coalesce(meta.pending_tier, '') = '' then
    select id into rolled from public.park_jackpots where must_left = 0 order by seed limit 1;
    if rolled is not null then forced := true;
    elsif coalesce(p_eligible, false) and p_stake > 0 then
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
$function$;

create or replace function public.park_jackpot_claim(p_tier text, p_player text default ''::text)
 returns json language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  meta public.park_jackpot_meta;
  r public.park_jackpots;
  pid text;
  pool_before numeric := 0;
  payout numeric := 0;
  remain numeric := 0;
  slice numeric := 0;
  paid_out numeric := 0;
  back numeric := 0;
  share_n numeric := 1;
  others text[];
  n_others integer := 0;
  n_pay integer := 0;
  other text;
  floor_h numeric;
  new_hidden numeric;
  new_pool numeric;
  pots jsonb;
  hit_list jsonb := '[]'::jsonb;
begin
  pid := left(coalesce(p_player, ''), 64);
  if p_tier not in ('ulica','okres','kraj','stat') then raise exception 'bad tier'; end if;
  insert into public.park_jackpot_meta (id, reserve, players) values (1, 0, '{}') on conflict (id) do nothing;
  select * into meta from public.park_jackpot_meta where id = 1 for update;
  if coalesce(meta.pending_tier, '') <> p_tier
     or (coalesce(meta.pending_player, '') <> '' and meta.pending_player <> pid)
     or (meta.pending_at is not null and meta.pending_at < now() - interval '10 minutes') then
    return json_build_object('pots', '{}'::json, 'reserve', coalesce(meta.reserve,0), 'hits', '[]'::json, 'credit', 0, 'ticket', null);
  end if;
  perform 1 from public.park_jackpots for update;
  select * into r from public.park_jackpots where id = p_tier;

  pool_before := r.pool;
  share_n := least(1, greatest(0, coalesce(r.winner_share, 1)));
  others := array_remove(coalesce(meta.players, '{}'), pid);
  n_others := coalesce(array_length(others, 1), 0);
  if n_others > 2 then
    others := others[n_others - 1 : n_others];
    n_others := 2;
  end if;
  n_pay := least(n_others, 2);

  if share_n >= 1 then
    payout := pool_before; remain := 0; back := 0; paid_out := 0; n_pay := 0;
  else
    payout := round(pool_before * share_n * 100) / 100;
    remain := pool_before - payout;
    slice := round(remain / 2 * 100) / 100;
    if n_pay = 2 then
      insert into public.park_jackpot_credit (player, amount) values (others[1], slice)
        on conflict (player) do update set amount = public.park_jackpot_credit.amount + excluded.amount;
      insert into public.park_jackpot_credit (player, amount) values (others[2], remain - slice)
        on conflict (player) do update set amount = public.park_jackpot_credit.amount + excluded.amount;
      paid_out := remain; back := 0;
    elsif n_pay = 1 then
      insert into public.park_jackpot_credit (player, amount) values (others[1], slice)
        on conflict (player) do update set amount = public.park_jackpot_credit.amount + excluded.amount;
      paid_out := slice; back := remain - slice;
    else
      paid_out := 0; back := remain;
    end if;
  end if;

  floor_h := r.seed + 0.15 * (r.cap - r.seed);
  new_hidden := round((floor_h + random() * (r.cap - floor_h)) * 100) / 100;
  new_pool := least(r.cap, r.seed + back);
  hit_list := jsonb_build_array(jsonb_build_object('id', r.id, 'payout', payout, 'table', remain, 'poolBefore', pool_before, 'share', share_n));

  update public.park_jackpots set hits = r.hits + 1, last_hit = payout, last_hit_at = now(),
    pool = new_pool, hidden = new_hidden, must_left = null, updated_at = now()
  where id = r.id;

  insert into public.park_jackpot_wins (tier, player, pool_before, payout, share, others_n, others_paid, returned)
  values (r.id, pid, pool_before, payout, share_n, n_pay, paid_out, back);

  update public.park_jackpot_meta
    set reserve = meta.reserve, pending_tier = null, pending_player = null, pending_at = null, updated_at = now()
    where id = 1;

  select jsonb_object_agg(j.id, jsonb_build_object(
    'pool', j.pool, 'hits', j.hits, 'lastHit', j.last_hit,
    'hit', j.id = p_tier,
    'payout', case when j.id = p_tier then payout else 0 end
  )) into pots from public.park_jackpots j;

  return json_build_object('pots', pots, 'reserve', meta.reserve, 'hits', hit_list, 'credit', 0, 'ticket', null);
end;
$function$;

commit;
