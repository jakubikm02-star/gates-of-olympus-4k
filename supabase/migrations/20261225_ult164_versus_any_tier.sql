-- VERSUS: pair any two waiting players, regardless of tier (ULT-164).
--
-- APPLIED to Parkizmus database xgpnmxkquxzbhgktjipa on 2026-12-25 after Martin said a fix he asks for does not need a separate approval.
-- Replaces versus_queue_search and versus_queue_poll from 20261225_ult148_versus_queue.sql.
-- Function signatures stay the same, so the client keeps calling the same RPCs.
--
-- What this changes:
-- 1. versus_queue_search no longer requires q.tier = the searcher's tier.
--    HĽADAŤ and PRIJAŤ pair with the oldest fresh waiting player of any tier.
-- 2. versus_queue_poll no longer returns only challenges from the same tier.
--    The "hľadá výzvu, prijať?" popup can show a waiting player of another tier.
--
-- What this does not change:
-- - The tier column is still stored.
-- - versus_queue_beat still returns searching_tier = waiting players of the caller's tier.
--   The lobby no longer shows that number.
-- - versus_queue_cancel, room codes, entry, HP fight and alternating turns.
-- - Table, RLS and grants.
--
-- Applied: production pairing is no longer limited to the same tier.

-- Heartbeat: mark me online (not searching) and return counts.
create or replace function public.versus_queue_beat(p_id text, p_nick text, p_tier int)
returns table (online int, searching int, searching_tier int, paired_with text, room text)
language plpgsql
security definer
set search_path = public
as $$
declare
  pid text := left(coalesce(p_id, ''), 64);
begin
  if pid !~ '^[A-Za-z0-9-]{8,64}$' then
    return;
  end if;
  insert into public.versus_queue (player_id, nick, tier, seen)
  values (pid, left(coalesce(nullif(btrim(p_nick), ''), 'HRÁČ'), 16), least(8, greatest(0, coalesce(p_tier, 0))), now())
  on conflict (player_id) do update
    set nick = excluded.nick, tier = excluded.tier, seen = now();
  delete from public.versus_queue where seen < now() - interval '3 minutes';
  return query
    select
      (select count(*)::int from public.versus_queue q where q.seen >= now() - interval '50 seconds'),
      (select count(*)::int from public.versus_queue q where q.searching and q.paired_with is null and q.seen >= now() - interval '45 seconds'),
      (select count(*)::int from public.versus_queue q where q.searching and q.paired_with is null and q.tier = least(8, greatest(0, coalesce(p_tier, 0))) and q.seen >= now() - interval '45 seconds'),
      (select q.paired_with from public.versus_queue q where q.player_id = pid),
      (select q.room from public.versus_queue q where q.player_id = pid);
end;
$$;

-- HĽADAŤ (also PRIJAŤ): start searching and pair with the oldest waiting player of any tier.
create or replace function public.versus_queue_search(p_id text, p_nick text, p_tier int)
returns table (paired_with text, paired_nick text, room text)
language plpgsql
security definer
set search_path = public
as $$
declare
  pid text := left(coalesce(p_id, ''), 64);
  t int := least(8, greatest(0, coalesce(p_tier, 0)));
  other public.versus_queue%rowtype;
  code text;
begin
  if pid !~ '^[A-Za-z0-9-]{8,64}$' then
    return;
  end if;
  insert into public.versus_queue (player_id, nick, tier, searching, since, seen, paired_with, room)
  values (pid, left(coalesce(nullif(btrim(p_nick), ''), 'HRÁČ'), 16), t, true, now(), now(), null, null)
  on conflict (player_id) do update
    set nick = excluded.nick, tier = excluded.tier, searching = true,
        since = case when public.versus_queue.searching then public.versus_queue.since else now() end,
        seen = now(), paired_with = null, room = null;

  select * into other
  from public.versus_queue q
  where q.player_id <> pid and q.searching and q.paired_with is null
    and q.seen >= now() - interval '45 seconds'
  order by q.since
  limit 1
  for update skip locked;

  if found then
    -- Room code stays internal (existing duel_rooms flow); players never type it.
    code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    update public.versus_queue set searching = false, paired_with = other.player_id, room = code where player_id = pid;
    update public.versus_queue set searching = false, paired_with = pid, room = code where player_id = other.player_id;
    return query select other.player_id, other.nick, code;
  else
    return query select null::text, null::text, null::text;
  end if;
end;
$$;

-- Other players poll fresh challenges from any tier.
create or replace function public.versus_queue_poll(p_self text, p_tier int)
returns table (player_id text, nick text, tier int, since timestamptz)
language sql
security definer
set search_path = public
as $$
  select q.player_id, q.nick, q.tier, q.since
  from public.versus_queue q
  where q.player_id <> left(coalesce(p_self, ''), 64)
    and q.searching and q.paired_with is null
    and q.since > now() - interval '30 seconds'
    and q.seen >= now() - interval '45 seconds'
  order by q.since desc
  limit 3;
$$;

create or replace function public.versus_queue_cancel(p_id text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.versus_queue set searching = false, paired_with = null, room = null
  where player_id = left(coalesce(p_id, ''), 64);
$$;

revoke all on function public.versus_queue_beat(text, text, int) from public;
revoke all on function public.versus_queue_search(text, text, int) from public;
revoke all on function public.versus_queue_poll(text, int) from public;
revoke all on function public.versus_queue_cancel(text) from public;
grant execute on function public.versus_queue_beat(text, text, int) to anon, authenticated;
grant execute on function public.versus_queue_search(text, text, int) to anon, authenticated;
grant execute on function public.versus_queue_poll(text, int) to anon, authenticated;
grant execute on function public.versus_queue_cancel(text) to anon, authenticated;
