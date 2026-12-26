-- VERSUS: heartbeat must not relaunch an old pairing (ULT-180).
-- Applied to Parkizmus xgpnmxkquxzbhgktjipa as part of the requested fix.
--
-- versus_queue_beat used to return a stored paired_with + room forever, because the
-- heartbeat refreshed `seen` and never cleared the pairing. Opening VERSUS then
-- auto-started the old room, even if that match had already ended and the opponent
-- was offline.
--
-- A pairing is returned only while the room is still a live lobby or a live fight
-- whose opponent seat was seen recently. A finished room, or a pairing whose room
-- is gone and whose search is older than 2 minutes, is cleared and not returned.

create or replace function public.versus_seat_seen_ms(packed text)
returns bigint
language plpgsql
immutable
as $$
declare
  part text;
begin
  if packed is null or packed = '' then
    return 0;
  end if;
  part := split_part(packed, '|', 4);
  if part ~ '^[0-9]+$' then
    return part::bigint;
  end if;
  return 0;
end;
$$;

create or replace function public.versus_queue_beat(p_id text, p_nick text, p_tier int)
returns table (online int, searching int, searching_tier int, paired_with text, room text)
language plpgsql
security definer
set search_path = public
as $$
declare
  pid text := left(coalesce(p_id, ''), 64);
  mine public.versus_queue%rowtype;
  rm public.duel_rooms%rowtype;
  partner_packed text;
  partner_seen bigint;
  live boolean := false;
begin
  if pid !~ '^[A-Za-z0-9-]{8,64}$' then
    return;
  end if;
  insert into public.versus_queue (player_id, nick, tier, seen)
  values (pid, left(coalesce(nullif(btrim(p_nick), ''), 'HRÁČ'), 16), least(8, greatest(0, coalesce(p_tier, 0))), now())
  on conflict (player_id) do update
    set nick = excluded.nick, tier = excluded.tier, seen = now();
  delete from public.versus_queue where seen < now() - interval '3 minutes';

  select * into mine from public.versus_queue q where q.player_id = pid;
  if mine.paired_with is not null and mine.room is not null then
    select * into rm from public.duel_rooms d where d.code = mine.room;
    if found then
      if rm.phase = 'wait' then
        live := true;
      elsif rm.phase = 'play' then
        -- Opponent seat heartbeat is packed into the seat name.
        if mine.player_id < mine.paired_with then
          partner_packed := rm.guest_name;
        else
          partner_packed := rm.host_name;
        end if;
        partner_seen := public.versus_seat_seen_ms(partner_packed);
        live := partner_packed is not null and partner_packed <> ''
          and partner_seen > (extract(epoch from now()) * 1000 - 90000);
      else
        live := false;
      end if;
    else
      -- Room not created yet right after pairing. An old pairing whose room is gone is stale.
      live := mine.since > now() - interval '2 minutes';
    end if;
    if not live then
      update public.versus_queue
        set paired_with = null, room = null, searching = false
        where player_id = pid or player_id = mine.paired_with;
      mine.paired_with := null;
      mine.room := null;
    end if;
  end if;

  return query
    select
      (select count(*)::int from public.versus_queue q where q.seen >= now() - interval '50 seconds'),
      (select count(*)::int from public.versus_queue q where q.searching and q.paired_with is null and q.seen >= now() - interval '45 seconds'),
      (select count(*)::int from public.versus_queue q where q.searching and q.paired_with is null and q.tier = least(8, greatest(0, coalesce(p_tier, 0))) and q.seen >= now() - interval '45 seconds'),
      (select q.paired_with from public.versus_queue q where q.player_id = pid),
      (select q.room from public.versus_queue q where q.player_id = pid);
end;
$$;

revoke all on function public.versus_queue_beat(text, text, int) from public;
grant execute on function public.versus_queue_beat(text, text, int) to anon, authenticated;
revoke all on function public.versus_seat_seen_ms(text) from public;
