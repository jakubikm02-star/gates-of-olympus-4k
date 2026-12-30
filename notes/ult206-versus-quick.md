# VERSUS: pevná rýchlosť QUICK (ULT-206)

Vo VERSUS beží vždy QUICK (0,62 × normál), bez ohľadu na nastavenie hráča. TURBO je 0,34 × normál.
Uložené nastavenie hráča sa počas súboja nemení a po odchode z VERSUS sa znova použije.
Spoločné hodnoty sú v `src/lib/slot/versus-timing.ts`.

QUICK spin bez kaskád: 731 ms valce + 56 ms dosadnutie + 248 ms koniec = **1035 ms** (normál 1670 ms, TURBO 569 ms).
Malá kaskáda v QUICK pridá 702 ms. Napätie pri 4KA TV a viac kaskád spin predĺži.

| Časovač | Predtým | Teraz |
|---|---:|---:|
| Rýchlosť vo VERSUS | podľa hráča | pevne QUICK |
| Čas na začatie ťahu | 20 000 ms | 15 000 ms |
| Tri vynechané ťahy až po prehru | 60 000 ms | 45 000 ms |
| Zásah, živý / z frontu | 1750 / 2000 ms | 1035 ms |
| Silný a posledný zásah, živý / z frontu | 2400 / 2000 ms | 1553 ms |
| Zásah, keď čaká ďalší | bez radu | 518 ms |
| Číslo zmeny HP | 1600 ms | 776 ms |
| Pohyb HP lišty | 180 ms | 155 ms |
| Stopa poškodeného HP | 450 + 700 ms | 259 + 518 ms |
| Staršia lišta HP: oneskorenie stopy | 420 ms | 259 ms |
| Zvýraznenie metrov | 950 ms | 702 ms |
| Otras / silný otras | 340 / 560 ms | 259 / 414 ms |
| Oznam liečenia | 1900 ms | 1035 ms |
| Záblesk manažéra / obmedzený pohyb | 1000 / 900 ms | 776 / 776 ms |
| Pauza AUTO medzi spinmi | 200 ms | 259 ms, najmenej do konca zobrazených zásahov |
| Miestny tréningový súper | 6500 ms | 3474 ms |
| Banner výhry: bežný / súčet 4KA TV / masívny | 2800 / 4000 / 6000 ms | 1553 / 2070 / 3105 ms |
| Záložná synchronizácia HP v reálnom čase | 1500 ms | 1035 ms |
| Pravidelná kontrola cez databázu pri zdravom spojení | 4500 ms | 4140 ms |

Bez zmeny ostávajú ochranné limity výpadku spojenia (20 s, 30 s, 90 s), pretože zamknutý telefón na chvíľu zastaví hru a tieto limity rozhodujú o vrátení alebo prehre vkladu. Hotový spin sa súperovi posiela okamžite. Výsledok súboja sa potvrdzuje a vyplatí hneď po potvrdení serverom. Ručné točenie nie je blokované.
