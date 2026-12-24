-- PRIPRAVENÉ, NEAPLIKOVANÉ: board_deck_clean povolí symboly z 23. 12. 2026 (Štetka, Filter pičovín, Liget Rack, Titanič)
-- a 4 nové symboly z 24. 12. 2026 (Bordel, Trash Cash, Skibidi Toilet, Humenné Avengers).
-- Bez toho server snímku Zostavy s novou kartou zahodí a ostatní hráči uvidia v Tabuli základný art slotu.
create or replace function public.board_deck_clean(d jsonb)
returns jsonb
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  -- slot * 100 + poradie -> povolené karty ako plochý zoznam "slot:id"
  -- (v1 mala text[][], čo Postgres odmieta: rôzne dlhé riadky = "multidimensional arrays must have array expressions with matching dimensions")
  allowed constant text[] := array[
    '1:rj45','1:rj45-t2','1:rj45-sc-patchcord',
    '2:router','2:router-t2','2:router-sfp-modul',
    '3:hap','3:hap-t2','3:hap-9mm-pro','3:hap-securoserv',
    '4:roof','4:roof-t2','4:roof-pozostalost-komoda',
    '5:arris','5:arris-t2','5:arris-heny-kuracie','5:arris-santa-wolt',
    '6:case','6:case-t2','6:case-santa-mikulas',
    '7:meter','7:meter-t2','7:meter-zvaracka-fx39',
    '8:pdf','8:pdf-t2','8:pdf-excel','8:pdf-doktor-magneto',
    '9:dacia','9:dacia-t2','9:dacia-motorak-812','9:dacia-lambo-777',
        '1:rj45-dr-fetker',
        '6:case-kolegov-prasok',
        '7:meter-firemne-palivo',
        '2:router-hello-kitty-prsten',
        '4:roof-domaci-automat-babicky',
        '5:arris-hrncek-papez',
        '8:pdf-lidl-kukla',
        '9:dacia-continental-surprise',
        '6:case-jingle-bills',
        '1:rj45-brokolnica',
        '3:hap-ftthaf-3',
        '2:router-stetka',
        '4:roof-filter-picovin',
        '7:meter-liget-rack',
        '9:dacia-titanic',
        '7:meter-bordel',
        '8:pdf-trash-cash',
        '1:rj45-skibidi-toilet',
        '2:router-humenne-avengers'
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
    if id is null or not ((i::text || ':' || id) = any (allowed)) then return null; end if;
    ids := ids || to_jsonb(id);
    l := coalesce(public.board_jint(d -> 'lv' -> (i - 1), 1, 10), 1);
    lv := lv || to_jsonb(l);
  end loop;
  return jsonb_build_object('ids', ids, 'lv', lv);
end;
$$;
