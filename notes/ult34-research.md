# ULT-34 · Ako hry vysvetľujú mechaniky málo slovami (15. 12. 2026)

## Zistenia (so zdrojmi)

1. **Ľudia nečítajú, skenujú.** Stručný text zvýšil meranú použiteľnosť o 58 %, skenovateľný o 47 %, objektívny o 27 %, všetko spolu o 124 %.
   Zdroj: NN/g, *Concise, SCANNABLE, and Objective: How to Write for the Web* – https://www.nngroup.com/articles/concise-scannable-and-objective-how-to-write-for-the-web/
2. **Progresívne odhaľovanie.** Najprv len to, čo treba hneď, pokročilé a zriedkavé veci až na druhej úrovni. Hra je tak ľahšia na naučenie a robí sa v nej menej chýb.
   Zdroj: NN/g, *Progressive Disclosure* (J. Nielsen) – https://www.nngroup.com/articles/progressive-disclosure/
3. **Pravidlo „8 slov na obrazovke“.** Plants vs. Zombies (George Fan, GDC 2012) a ďalej Marvel Snap (GDC 2023, *Designing Marvel Snap*) držia text karty čo najkratší, ideálne do 8 slov.
   Zdroj: zhrnutie GDC prednášky – https://stevelilley.com/2026/03/17/gdc-talks-gdc-2023-designing-marvel-snap/
4. **Tooltip je mikroobsah.** Krátky fragment, ktorý obstojí sám, a dlhý obsah už nie je tip. Na dotykových zariadeniach je to „popup tip“ na ťuk.
   Zdroj: NN/g, *Tooltip Guidelines* – https://www.nngroup.com/articles/tooltip-guidelines/
5. **Výplatná tabuľka a pravidlá v slote.** Poradie podľa toho, na čo sa hráč pýta (symboly, výplaty, funkcie, výnimky), ikona hneď pri vysvetlení a tie isté slová ako v hre. Kontrola na najmenšom telefóne.
   Zdroj: UNCROP GAMES, *Designing readable paytable screens* – https://uncrop.games/blog/slot-paytable-and-rules-screen/
6. **Kľúčové slovo namiesto vety** (Hearthstone/MTG keywords). Mechanika dostane jedno meno, ktoré svieti v hre (napr. „Enrage“), a pravidlo sa vysvetlí raz, krátko. Názvy dizajnéri časom menia, aby boli jasnejšie.
   Zdroj: Blizzard, *Designer Insights with Peter Whalen: Enrage Changes* – https://news.blizzard.com/en-us/article/21614307/designer-insights-with-peter-whalen-enrage-changes

## Čo sme z toho použili v Parkizme

- **Kľúčové slovo + 2 až 6 slov účinku.** Každá Spektrum plechovka má ▲ DOBRÁ / ▼ ZLÁ stranu s menom, ktoré svieti na valcoch (OVERCHARGE, POKRČENÁ…), a účinkom do 6 slov (`src/lib/slot/spektrum-faces.ts`, test stráži ≤ 6 slov a ≤ 36 znakov).
- **Farba + šípka.** Dobrá je zelená s ▲, zlá červená s ▼. Nesie to aj tvar, nie len farba, takže to funguje aj pre farboslepých. Dobrá strana na valcoch už svieti rovnako výrazne ako zlá.
- **Progresívne odhaľovanie v Pravidlách.** Navrchu je „Prehľad v 6 kartách“ (každá karta 1 riadok), potom karty Plechovky, 4KA TV, Tikety a Zostava. Podrobné čísla ostávajú nižšie pre toho, kto ich chce.
- **Ikona pri vysvetlení.** Karty majú obrázok symbolu alebo plechovky priamo vedľa textu a Kontraband aj Jebalgin sú zobrazené ako predmety.
- **Kartón „Dnes v automate“.** Namiesto jedného dlhého súvetia na farbu ukazuje 2 dlaždice (DOBRÁ / ZLÁ) a ODRAZ v jednom riadku.
- **Čísla z kódu.** Karty čítajú konštanty (KONTRA_CAN_P, ECHO_FRAC, CARRY_CAP, LOCK_MAX, DROP_RULES, DECK_TIERS), takže text sa od hry neodchýli.
