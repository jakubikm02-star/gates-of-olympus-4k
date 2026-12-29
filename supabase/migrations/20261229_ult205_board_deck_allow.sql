-- ULT-205 PREVENCIA (29. 12. 2026): karty Zostavy, ktoré server prijme do snímky v Tabuli, už nie sú napevno
-- v tele funkcie board_deck_clean, ale v tabuľke public.board_deck_allow (slot, id).
-- Dôvod: 17., 23. a 24. 12. 2026 sa pridali karty do deck.ts, ale pripravené migrácie ult48 a ult123, ktoré
-- prepisovali celý pevný zoznam vo funkcii, sa na produkcii nespustili. Server potom ticho zahadzoval snímky
-- Zostavy s týmito kartami. Opravila to až ult203_board_deck_fix (29. 12. 2026).
-- Nová karta = jeden INSERT do tabuľky (vygeneruje node scripts/board-deck-allow.mjs --sql z deck.ts).
-- Tabuľka sa iba dopĺňa; nič sa nemaže, takže už povolené karty ostanú povolené.
-- Kontrola: test scripts/board-deck-allow.test.mjs (deck.ts vs. migrácie) a build kontrola
-- node scripts/board-deck-allow.mjs --check (deck.ts vs. produkcia cez RPC board_deck_check, iba čítanie).
-- Projekt xgpnmxkquxzbhgktjipa (Parkizmus).

create table if not exists public.board_deck_allow (
  slot smallint not null check (slot between 1 and 9),
  id text not null check (id ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  added_at timestamptz not null default now(),
  primary key (slot, id)
);

comment on table public.board_deck_allow is
  'ULT-205: karty Zostavy povolené v snímke pre Tabuľu. Zdroj pravdy je src/lib/slot/deck.ts; dopĺňa sa migráciou vygenerovanou cez scripts/board-deck-allow.mjs --sql.';

alter table public.board_deck_allow enable row level security;
revoke all on public.board_deck_allow from public, anon, authenticated;
grant select on public.board_deck_allow to anon, authenticated;
grant all on public.board_deck_allow to service_role;
drop policy if exists board_deck_allow_read on public.board_deck_allow;
create policy board_deck_allow_read on public.board_deck_allow for select to anon, authenticated using (true);

-- Všetkých 50 kariet z deck.ts na origin/main (29. 12. 2026) + COVID-27-PREMIUM a VYJEBANÝ MOZOG,
-- ktoré produkcia prijíma od ult203 a ktoré sú zatiaľ len v náhľade vetvy ult199-tier-expansion.
insert into public.board_deck_allow (slot, id) values
(1, 'rj45'),
  (1, 'rj45-t2'),
  (1, 'rj45-dr-fetker'),
  (1, 'rj45-sc-patchcord'),
  (1, 'rj45-brokolnica'),
  (1, 'rj45-skibidi-toilet'),
  (2, 'router'),
  (2, 'router-t2'),
  (2, 'router-sfp-modul'),
  (2, 'router-hello-kitty-prsten'),
  (2, 'router-stetka'),
  (2, 'router-humenne-avengers'),
  (3, 'hap'),
  (3, 'hap-t2'),
  (3, 'hap-9mm-pro'),
  (3, 'hap-securoserv'),
  (3, 'hap-ftthaf-3'),
  (4, 'roof'),
  (4, 'roof-t2'),
  (4, 'roof-pozostalost-komoda'),
  (4, 'roof-domaci-automat-babicky'),
  (4, 'roof-filter-picovin'),
  (5, 'arris'),
  (5, 'arris-t2'),
  (5, 'arris-heny-kuracie'),
  (5, 'arris-hrncek-papez'),
  (5, 'arris-santa-wolt'),
  (6, 'case'),
  (6, 'case-t2'),
  (6, 'case-kolegov-prasok'),
  (6, 'case-santa-mikulas'),
  (6, 'case-jingle-bills'),
  (7, 'meter'),
  (7, 'meter-t2'),
  (7, 'meter-firemne-palivo'),
  (7, 'meter-zvaracka-fx39'),
  (7, 'meter-bordel'),
  (7, 'meter-liget-rack'),
  (8, 'pdf'),
  (8, 'pdf-t2'),
  (8, 'pdf-excel'),
  (8, 'pdf-lidl-kukla'),
  (8, 'pdf-trash-cash'),
  (8, 'pdf-doktor-magneto'),
  (9, 'dacia'),
  (9, 'dacia-t2'),
  (9, 'dacia-motorak-812'),
  (9, 'dacia-continental-surprise'),
  (9, 'dacia-lambo-777'),
  (9, 'dacia-titanic'),
  (8, 'pdf-covid-27-premium'),
  (7, 'meter-vyjebany-mozog')
on conflict (slot, id) do nothing;

-- Rovnaká logika ako doteraz (9 kariet, každá musí byť povolená vo svojom slote, level 1–10),
-- iba zoznam sa číta z tabuľky. Preto STABLE namiesto IMMUTABLE.
create or replace function public.board_deck_clean(d jsonb)
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $$
declare
  ids jsonb := '[]'::jsonb;
  lv jsonb := '[]'::jsonb;
  i int;
  card_id text;
  l int;
begin
  if d is null or jsonb_typeof(d) <> 'object' then return null; end if;
  if jsonb_typeof(d -> 'ids') <> 'array' or jsonb_array_length(d -> 'ids') <> 9 then return null; end if;
  for i in 1..9 loop
    card_id := d -> 'ids' ->> (i - 1);
    if card_id is null or not exists (
      select 1 from public.board_deck_allow a where a.slot = i and a.id = card_id
    ) then return null; end if;
    ids := ids || to_jsonb(card_id);
    l := coalesce(public.board_jint(d -> 'lv' -> (i - 1), 1, 10), 1);
    lv := lv || to_jsonb(l);
  end loop;
  return jsonb_build_object('ids', ids, 'lv', lv);
end;
$$;

revoke all on function public.board_deck_clean(jsonb) from public;

-- Kontrola pre build (iba čítanie): true, keď by server snímku Zostavy prijal.
-- SECURITY DEFINER, lebo board_deck_clean a board_jint nie sú spustiteľné verejným kľúčom.
create or replace function public.board_deck_check(d jsonb)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.board_deck_clean(d) is not null;
$$;

revoke all on function public.board_deck_check(jsonb) from public;
grant execute on function public.board_deck_check(jsonb) to anon, authenticated, service_role;

-- Zoznam povolených kariet pre kontrolu (iba čítanie).
create or replace function public.board_deck_allow_list()
returns table (slot smallint, id text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.slot, a.id from public.board_deck_allow a order by a.slot, a.id;
$$;

revoke all on function public.board_deck_allow_list() from public;
grant execute on function public.board_deck_allow_list() to anon, authenticated, service_role;
