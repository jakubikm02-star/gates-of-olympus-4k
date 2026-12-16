-- ULT-35: Tabuľa – skutočné symboly Zostavy pri najväčšej výhre dňa (best_recipe.deck).
-- Schválil Martin 16. 12. 2026 06:51. Projekt xgpnmxkquxzbhgktjipa (Parkizmus). Migrácia: ult35_board_deck.
-- board_recipe_clean je postavená na produkčnej definícii (záloha backup-20261216-board-functions.sql);
-- produkcia sa od návrhu líšila len komentármi. board_put2 sa nemení (volá board_recipe_clean).
-- Návrh nemal ukončenie tela $$; tu je doplnené.

begin;

create or replace function public.board_deck_clean(d jsonb)
returns jsonb
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  -- slot 1..9 -> povolené id kariet (DECK_SYMBOLS v src/lib/slot/deck.ts, stav 15. 12. 2026)
  slot_ids constant text[][] := array[
    array['rj45','rj45-t2','rj45-sc-patchcord'],
    array['router','router-t2','router-sfp-modul'],
    array['hap','hap-t2','hap-9mm-pro','hap-securoserv'],
    array['roof','roof-t2','roof-pozostalost-komoda'],
    array['arris','arris-t2','arris-heny-kuracie','arris-santa-wolt'],
    array['case','case-t2','case-santa-mikulas'],
    array['meter','meter-t2','meter-zvaracka-fx39'],
    array['pdf','pdf-t2','pdf-excel','pdf-doktor-magneto'],
    array['dacia','dacia-t2','dacia-motorak-812','dacia-lambo-777']
  ];
  ids jsonb := '[]'::jsonb;
  lv jsonb := '[]'::jsonb;
  i int;
  id text;
  l int;
begin
  if d is null or jsonb_typeof(d) <> 'object' then return null; end if;
  if jsonb_typeof(d -> 'ids') <> 'array' or jsonb_array_length(d -> 'ids') <> 9 then return null; end if;
  for i in 1..9 loop
    id := d -> 'ids' ->> (i - 1);
    if id is null or not (id = any (slot_ids[i])) then return null; end if;
    ids := ids || to_jsonb(id);
    l := coalesce(public.board_jint(d -> 'lv' -> (i - 1), 1, 10), 1);
    lv := lv || to_jsonb(l);
  end loop;
  return jsonb_build_object('ids', ids, 'lv', lv);
end;
$$;

revoke all on function public.board_deck_clean(jsonb) from public;

create or replace function public.board_recipe_clean(r jsonb, p_best numeric, p_stake numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare
  pay_ids constant text[] := array['rj45','router','hap','roof','arris','case','meter','pdf','dacia'];
  orbs constant int[] := array[2,3,4,5,6,8,10,12,15,20,25,50,100,250,500];
  m text;
  o jsonb;
  pays jsonb := '[]'::jsonb;
  cans int[] := '{}';
  p jsonb;
  n int;
  modv numeric;
  deck jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' or pg_column_size(r) > 2048 then
    return null;
  end if;
  if public.board_jint(r -> 'v', 1, 1) is null then
    return null;
  end if;
  m := r ->> 'mode';
  if m is null or m not in ('base', 'fs', 'buy', 'zasah', 'duel', 'ticket') then
    return null;
  end if;
  if m in ('base', 'fs', 'buy', 'zasah')
     and (coalesce(p_stake, 0) <= 0 or coalesce(p_best, 0) > p_stake * 6200) then
    return null;
  end if;
  o := jsonb_build_object('v', 1, 'mode', m);
  if jsonb_typeof(r -> 'pays') = 'array' then
    for p in select value from jsonb_array_elements(r -> 'pays') with ordinality as t(value, i) where i <= 12 order by i loop
      exit when jsonb_array_length(pays) >= 3;
      continue when jsonb_typeof(p) <> 'object';
      n := public.board_jint(p -> 'n', 8, 30);
      if n is not null
         and (p ->> 'id') = any (pay_ids)
         and not pays @> jsonb_build_array(jsonb_build_object('id', p ->> 'id')) then
        pays := pays || jsonb_build_array(jsonb_build_object('id', p ->> 'id', 'n', n));
      end if;
    end loop;
  end if;
  o := o || jsonb_build_object('pays', pays);
  if jsonb_typeof(r -> 'cans') = 'array' then
    select coalesce(array_agg(c order by i), '{}') into cans
    from (
      select public.board_jint(value, 2, 500) as c, i
      from jsonb_array_elements(r -> 'cans') with ordinality as t(value, i)
      where i <= 24
    ) s
    where c = any (orbs);
    if cardinality(cans) > 0 then
      o := o || jsonb_build_object('cans', to_jsonb(cans[1:6]));
    end if;
  end if;
  n := public.board_jint(r -> 'mult', 2, 100000);
  if n is not null then o := o || jsonb_build_object('mult', n); end if;
  n := public.board_jint(r -> 'scatters', 3, 30);
  if n is not null then o := o || jsonb_build_object('scatters', n); end if;
  n := public.board_jint(r -> 'tumbles', 1, 99);
  if n is not null then o := o || jsonb_build_object('tumbles', n); end if;
  n := public.board_jint(r -> 'spins', 1, 500);
  if n is not null then o := o || jsonb_build_object('spins', n); end if;
  n := public.board_jint(r -> 'extra', 1, 500);
  if n is not null then o := o || jsonb_build_object('extra', n); end if;
  if (r -> 'ante') = 'true'::jsonb then o := o || jsonb_build_object('ante', true); end if;
  if (r ->> 'ticket') in ('ulica', 'okres', 'kraj', 'stat') then
    o := o || jsonb_build_object('ticket', r ->> 'ticket');
  end if;
  if jsonb_typeof(r -> 'vs') = 'array' and jsonb_array_length(r -> 'vs') = 2
     and public.board_jint(r -> 'vs' -> 0, 0, 10000000) is not null
     and public.board_jint(r -> 'vs' -> 1, 0, 10000000) is not null then
    o := o || jsonb_build_object('vs', jsonb_build_array(
      public.board_jint(r -> 'vs' -> 0, 0, 10000000),
      public.board_jint(r -> 'vs' -> 1, 0, 10000000)));
  end if;
  if jsonb_typeof(r -> 'mod') = 'number' then
    modv := round((r ->> 'mod')::numeric, 2);
    if modv between 0.5 and 2 and modv <> 1 then o := o || jsonb_build_object('mod', modv); end if;
  end if;
  -- ULT-35: snímka Zostavy (9 kariet + levely), ak ju klient poslal a je platná
  deck := public.board_deck_clean(r -> 'deck');
  if deck is not null then o := o || jsonb_build_object('deck', deck); end if;
  return o;
end;
$function$;

commit;

notify pgrst, 'reload schema';
