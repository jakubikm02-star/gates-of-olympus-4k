-- VERSUS online matchmaking without room codes (ULT-148).
--
-- NOT APPLIED. This file is a proposal only. Do not run it against production until reviewed.
-- The client preview (src/lib/slot/versus-match.ts) does NOT call these functions: until this
-- migration is applied, pairing runs only as a local preview inside one browser.
--
-- Queue: one row per phone. searching = the player pressed HĽADAŤ. Pairing is same tier only.
-- A challenge is a searching row; other phones poll versus_queue_poll and show
-- "[nick] hľadá výzvu, prijať?". PRIJAŤ calls versus_queue_search, which pairs if the
-- challenger still waits in the same tier.

create table if not exists public.versus_queue (
  player_id text primary key,
  nick text not null default 'HRÁČ',
  tier int not null default 0 check (tier between 0 and 8),
  searching boolean not null default false,
  since timestamptz not null default now(),
  seen timestamptz not null default now(),
  paired_with text,
  room text
);

create index if not exists versus_queue_tier_idx on public.versus_queue (tier, searching, since);

alter table public.versus_queue enable row level security;
revoke all on public.versus_queue from anon, authenticated;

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

-- HĽADAŤ (also PRIJAŤ): start searching in my tier and pair with the oldest waiting player of the same tier.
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
  where q.player_id <> pid and q.tier = t and q.searching and q.paired_with is null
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

-- Other players poll fresh challenges from the same tier.
create or replace function public.versus_queue_poll(p_self text, p_tier int)
returns table (player_id text, nick text, tier int, since timestamptz)
language sql
security definer
set search_path = public
as $$
  select q.player_id, q.nick, q.tier, q.since
  from public.versus_queue q
  where q.player_id <> left(coalesce(p_self, ''), 64)
    and q.tier = least(8, greatest(0, coalesce(p_tier, 0)))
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
