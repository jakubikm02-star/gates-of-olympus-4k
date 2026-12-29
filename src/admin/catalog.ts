import { SOUND_EVENTS } from "../lib/slot/sound-events.ts";

export interface CatalogCue { id: string; name: string; group: string; when: string; loop?: boolean; base?: string; event?: boolean }

const LEGACY: { id: string; name: string; loop?: boolean; when?: string; head?: boolean }[] = [
  { id: "click", name: "Klik", when: "Tlačidlá, stávka, ante, menu." },
  { id: "spin", name: "Točenie", loop: true, when: "Slučka od štartu točenia, kým valce bežia. Pri 2+ scatteroch stíchne." },
  { id: "land", name: "Dopad 1", when: "Náhodne jeden z troch, keď stĺpec zastane." },
  { id: "land2", name: "Dopad 2", when: "Náhodne jeden z troch, keď stĺpec zastane." },
  { id: "land3", name: "Dopad 3", when: "Náhodne jeden z troch, keď stĺpec zastane." },
  { id: "scatter", name: "Scatter", when: "Každý scatter od prvého: keď zastane jeho valec, alebo keď dopadne pri tumble." },
  { id: "harp", name: "Harfa", when: "Po dopade všetkých valcov a tumble ostali presne 3 scattere (pri 4+ nehrá). Spolu s ňou ide aj Zber." },
  { id: "thunder", name: "Hrom", when: "4. scatter, hod plechoviek do Mbps (aktivácia), +5 točení, ohlásenie 4KA TV a neúspešný tiket." },
  { id: "anticipate", name: "Napätie", loop: true, when: "Base, keď sú 2+ scattere a valce ešte idú." },
  { id: "anticipation2", name: "Napätie 2", loop: true, when: "Čo robí: napätie (2+ scattere, valce ešte idú) 5. až 9. raz za sebou bez 4KA TV. Keď padne bonus, počíta sa znova od 1. Odporúčanie: silnejšia slučka než Napätie. Kým nenahráš vlastný, hrá sa Napätie." },
  { id: "anticipation3", name: "Napätie 3", loop: true, when: "Čo robí: napätie od 10. razu za sebou bez 4KA TV, pri každom ďalšom, kým nepadne bonus. Odporúčanie: najdramatickejšia slučka. Kým nenahráš vlastný, hrá sa Napätie 2, a keď nie je ani ten, Napätie." },
  { id: "coin", name: "Minca", when: "Výhra v sekvencii pod 5×." },
  { id: "ticketOk", name: "Úspešný tiket", when: "Splnený kontrakt. Zber, reťaz a ostatné úlohy." },
  { id: "win", name: "Výhra", when: "Výhra v sekvencii od 5× do 20×." },
  { id: "winFull", name: "Výhra plná", when: "Výhra v sekvencii od 20×." },
  { id: "pop", name: "Tumble · zmiznutie", when: "Výherné symboly zmiznú pred tumble." },
  { id: "tumble", name: "Tumble · pád", when: "Nové symboly padnú. Ďalší tumble je o niečo vyšší." },
  { id: "can", name: "Plechovka", when: "Otvorenie plechovky len pri výhernom násobiči, keď sa započíta do výhry. Pri páde plechoviek nehrá." },
  { id: "can_lightning", name: "Blesk do plechovky", when: "Čo robí: pri výherných násobičoch zaznie raz za spin, aj keď blesk zasiahne viac plechoviek. Pred ním ide Hrom. Odporúčanie: krátke elektrické prasknutie alebo výboj, 0,2–0,6 s, ostrý nástup. Kým nenahráš vlastný, hrá sa praskot Elektriky." },
  { id: "zap", name: "Rampa", when: "Každé pustenie plechoviek rampou: po zastavení valcov aj po tumble. Spolu s ňou ide aj Elektrika." },
  { id: "electric", name: "Elektrika", when: "Spolu s Rampou pri každom pustení plechoviek." },
  { id: "collect", name: "Zber", when: "Výhra lístka (pot), presne 3 scattere po dopade a +5 točení." },
  { id: "payout", name: "Výplata", when: "Výhra sa pripíše na kredit v base, mimo VERSUS." },
  { id: "fsStart", name: "Štart 4KA TV", when: "Začiatok 4KA TV." },
  { id: "bed", name: "Podklad 4KA TV", loop: true, when: "Počas celej 4KA TV. Naskočí na náhodnom mieste skladby. Súbor do 50 MB." },
  { id: "zasah", name: "Podklad zásahu", loop: true, when: "Čo robí: hudba pod celým zásahom. Naskočí na náhodnom mieste skladby. Odporúčanie: dlhá tmavá slučka bez spevu, napätie. Do 50 MB." },
  { id: "z-head", name: "Akcie zásahu", head: true },
  { id: "zStart", name: "Štart zásahu", when: "Čo robí: raz, keď zásah naskočí (10 spinov, auto stop). Odporúčanie: krátka siréna alebo klaksón, 1–2 s, ostrý nástup. Kým nenahráš vlastný, hrá sa kontrola." },
  { id: "zTravel", name: "Let okna", when: "Čo robí: skenovacie okno letí na symbol. Odporúčanie: krátky whoosh alebo sken, 0,3–0,6 s. Kým nenahráš vlastný, hrá sa rampa zrýchlene." },
  { id: "zHit", name: "Zásah sedí", when: "Čo robí: okno sadne a symbol sedí. Odporúčanie: suchý lock, klik alebo minca, do 0,5 s. Kým nenahráš vlastný, hrá sa minca." },
  { id: "zFs", name: "Finančná správa", when: "Čo robí: okno sadne na finančnú správu, úder. Odporúčanie: tupý úder alebo krátky alarm, 0,4–0,8 s. Kým nenahráš vlastný, hrá sa tichší hrom." },
  { id: "zHeart", name: "Tep", when: "Čo robí: od druhého úderu finančnej správy sa opakuje, kým zásah neskončí. Odporúčanie: jeden dvojúder srdca (lub-dub), do 1 s, ticho na konci. Kým nenahráš vlastný, je to syntetický tep." },
  { id: "zEscape", name: "Únik", when: "Čo robí: zásah končí únikom, 15 spinov Daňového Bonusu. Odporúčanie: krátka úľava, nie veľká výhra, 1–2 s. Kým nenahráš vlastný, hrá sa úspešný tiket a harfa." },
  { id: "zTax", name: "Daňový úrad", when: "Čo robí: zásah končí prehrou, 15 spinov s daňou −23 %. Odporúčanie: suchý fail alebo bzučiak, do 2 s. Kým nenahráš vlastný, hrá sa big win B." },
  { id: "zNeutral", name: "Koniec bez ničoho", when: "Čo robí: zásah skončí bez Daňového Bonusu aj bez Daňovej Kobry. Odporúčanie: krátke povzdychnutie. Kým nenahráš vlastný, nehrá nič." },
  { id: "kontrola", name: "Kontrola", when: "Štart KONTROLA." },
  { id: "zb-head", name: "Ž-BOX (Pakeťák)", head: true },
  { id: "zbox_beep", name: "Ž-BOX pípnutie", when: "Čo robí: pípnutie displeja Ž-BOXu: výber režimu, štart a nájdený balík. Sken zatvorenej schránky má tri vlastné sloty a štvrtý ako ozvenu na konci vlny. Odporúčanie: krátke pípnutie klávesnice, do 0,3 s. Kým nenahráš vlastný, hrá sa syntetické dvojpípnutie." },
  { id: "zbox_scan", name: "Ž-BOX sken 1", when: "Čo robí: sken zatvorenej schránky. Skeny 1–3 sa striedajú v náhodnom poradí, každý sken jeden. Štvrtý slot v tom poradí nie je. Odporúčanie: krátky sken, do 0,6 s. Kým nenahráš vlastný, hrá sa sken z hry." },
  { id: "zbox_scan2", name: "Ž-BOX sken 2", when: "Druhý sken. Strieda sa so skenom 1 a 3, každý prechod schránkou jeden, v náhodnom poradí." },
  { id: "zbox_scan3", name: "Ž-BOX sken 3", when: "Tretí sken. Strieda sa so skenom 1 a 2." },
  { id: "zbox_scan4", name: "Ž-BOX sken 4", when: "Čo robí: ozvena na konci každej vlny. Posledná schránka vo vlne vždy dohrá týmto slotom, po svojom skene alebo zásahu. Nie je v náhodnom poradí skenov 1–3. Odporúčanie: krátka ozvena toho istého výstrelu, do 0,8 s. Kým nenahráš vlastný, hrá sa ozvena z hry." },
  { id: "zbox_open", name: "Ž-BOX otvorenie", when: "Čo robí: dvierka sa otvoria, vyskočí balík a cvakne zelený zámok. Odporúčanie: cvak zámku + krátke ťuknutie, 0,3–0,8 s. Kým nenahráš vlastný, hrá sa Zber." },
  { id: "zbox_miss", name: "Ž-BOX nedoručené", when: "Čo robí: pokus bez balíka, NEDORUČENÉ (zhasne jedno doručovacie okno). Odporúčanie: suchý bzučiak „mimo prevádzky“, do 0,6 s. Kým nenahráš vlastný, hrá sa syntetický bzučiak." },
  { id: "taxDebuff", name: "Daňový debuff (−23 %) 1", when: "Čo robí: beží DAŇOVÝ ÚRAD a daň −23 % práve odsekla časť výhry (spin, tumble, bonus). Pri každom spustení sa náhodne vyberie nahrávka 1 alebo 2; kým jedna hrá, ten istý slot sa neprehrá znova." },
  { id: "taxDebuff2", name: "Daňový debuff (−23 %) 2", when: "Druhá nahrávka slotu Daňový debuff. Strieda sa náhodne s nahrávkou 1, nikdy sa neprekrývajú." },
  { id: "taxBuff", name: "Daňový Bonus (+23 %) 1", when: "Čo robí: beží DAŇOVÝ BONUS a výhra práve dopísala +23 % Top-Up do tabule (spin, tumble, bonus). Pri každom spustení sa náhodne vyberie nahrávka 1 alebo 2; kým jedna hrá, ten istý slot sa neprehrá znova." },
  { id: "taxBuff2", name: "Daňový Bonus (+23 %) 2", when: "Druhá nahrávka slotu Daňový Bonus. Strieda sa náhodne s nahrávkou 1, nikdy sa neprekrývajú." },
  { id: "birdsChirp", name: "Preplatok na dani · čvirikanie", when: "Čo robí: Daňový Bonus skončil a aspoň 3 výhry v spinoch 11–15 spustili Preplatok na dani, ktorý vyplatí celý nazbieraný Top-Up. Hrá spolu so Zberom." },
  { id: "zbox_slam", name: "Ž-BOX zatvorenie", when: "Čo robí: na konci sa dvierka zabuchnú rad po rade (Ž-BOX SA ZATVÁRA), raz na rad. Odporúčanie: tupé buchnutie plechových dvierok, do 0,4 s. Kým nenahráš vlastný, hrá sa Dopad 2." },
  { id: "zbox_full", name: "Ž-BOX všetko doručené", when: "Čo robí: plná stena, VŠETKO DORUČENÉ ×2. Odporúčanie: krátka fanfára, 2–4 s. Kým nenahráš vlastný, hrá sa Úspešný tiket a harfa. Plechovka na streche používa Hrom a Plechovku." },
  { id: "kn-head", name: "KOLESO NEŠŤASTIA", head: true },
  { id: "koleso_tick", name: "KOLESO tik", when: "Čo robí: jazýček kolesa preskočí kolík, pri každom kolíku (zrýchľuje a spomaľuje s kolesom, max ~25 za sekundu). Odporúčanie: suché drevené cvaknutie, do 0,05 s. Kým nenahráš vlastný, hrá sa syntetický klik." },
  { id: "koleso_letter", name: "KOLESO písmeno", when: "Čo robí: Betka Frekvencová otočí políčko s písmenom, raz na každé políčko. Odporúčanie: jasné cinknutie, 0,2–0,5 s. Kým nenahráš vlastný, hrá sa syntetické cinknutie." },
  { id: "koleso_miss", name: "KOLESO nie je tam", when: "Čo robí: písmeno v tajničke nie je. Odporúčanie: krátky bzučiak, do 0,6 s. Kým nenahráš vlastný, hrá sa syntetický dvojbzučiak." },
  { id: "koleso_bankrot", name: "KOLESO bankrot", when: "Čo robí: koleso zastane na BANKROT, banka zmizne. Odporúčanie: pád, fail, 1–2 s. Kým nenahráš vlastný, hrá sa Big win B." },
  { id: "koleso_solve", name: "KOLESO tajnička", when: "Čo robí: tajnička vylúštená (×2 + 1,58× stávky). Odporúčanie: fanfára, 2–4 s. Kým nenahráš vlastný, hrá sa Úspešný tiket a harfa." },
  { id: "kv-head", name: "KOLESO · hlášky moderátora", head: true },
  { id: "koleso_vo_welcome", name: "Hláška: vitajte", when: "Čo robí: moderátor Peter Marcipán (fiktívna postava) víta na začiatku KOLESA. Predvolená: „Dobrý večer a vitajte v Kolese nešťastia!“" },
  { id: "koleso_vo_spin", name: "Hláška: točíme", when: "Čo robí: pri roztočení kolesa (nie pri každom, aby neotravovala). Predvolená: „Točíme!“" },
  { id: "koleso_vo_bankrot", name: "Hláška: bankrot", when: "Predvolená: „Bankrot!“" },
  { id: "koleso_vo_vowel", name: "Hláška: samohláska", when: "Predvolená: „Samohláska za peniaze!“" },
  { id: "koleso_vo_solve", name: "Hláška: vyriešené", when: "Predvolená: „Tajnička je vyriešená!“" },
  { id: "koleso_vo_lost", name: "Hláška: stratený ťah", when: "Predvolená: „Stratili ste ťah!“" },
  { id: "koleso_vo_tax", name: "Hláška: daňová kontrola", when: "Nehraje. Daňová kontrola používa slot Daňový úrad, rovnaký ako neúspešný únik po zásahu." },
  { id: "koleso_vo_exek", name: "Hláška: exekúcia", when: "Predvolená: „Exekúcia!“ (JUDr. Zabavil)" },
  { id: "koleso_vo_courier", name: "Hláška: kuriér", when: "Predvolená: „Kuriér vás nezastihol!“ (Kuriér Nezastihol)" },
  { id: "koleso_vo_courier_vola", name: "Hláška: kuriér 2", when: "Druhá hláška, keď koleso zastane na KURIÉR. Predvolená: „Do toho mi volá kuriér“. Strieda sa s hláškou 1 („Kuriér vás nezastihol!“)." },
  { id: "koleso_vo_extra", name: "Hláška: extra ťah", when: "Predvolená: „Extra ťah!“" },
  { id: "koleso_vo_x2", name: "Hláška: dvojnásobok", when: "Predvolená: „Dvojnásobok!“ (Lukáš Adapter)" },
  { id: "koleso_vo_none", name: "Hláška: nie je tam", when: "Predvolená: „Nie je tam!“" },
  { id: "koleso_vo_end", name: "Hláška: koniec", when: "Predvolená: „Koniec kola!“ (tajnička nevylúštená)" },
  { id: "tableA", name: "Big win A", when: "Náhodne A alebo B: BIG od 20×, MEGA od 35×, SUPER MEGA od 50×, aj koniec 4KA TV s výhrou. MAX 5000× hrá to isté." },
  { id: "tableB", name: "Big win B", when: "Náhodne A alebo B pri veľkej výhre a na konci 4KA TV." },
  { id: "massive", name: "Masívna výhra", when: "Čo robí: fanfára pod ohlásením MASÍVNA VÝHRA, od 250× stávky. V base pri spine, v 4KA TV raz na konci (súčet bonusu), pred súhrnom. Odporúčanie: veľká fanfára s nábehom, 4–7 s, nech nesie odpočítavanie sumy. Kým nenahráš vlastný, hrá sa Big win A alebo B." },
];

function legacyGroup(id: string, section: string): string {
  if (id === "bed" || id === "zasah") return "Hudba";
  if (id.startsWith("tax")) return "Dane";
  if (id === "kontrola") return "Bonusy a udalosti";
  if (["tableA", "tableB", "massive", "win", "winFull", "coin", "payout", "collect"].includes(id)) return "Výhry";
  if (id === "ticketOk") return "Tikety";
  return section;
}

function build(): CatalogCue[] {
  const out: CatalogCue[] = [];
  let section = "Automat";
  for (const c of LEGACY) {
    if (c.head) { section = c.name; continue; }
    out.push({ id: c.id, name: c.name, when: c.when ?? "", loop: c.loop, group: legacyGroup(c.id, section) });
  }
  for (const e of SOUND_EVENTS) out.push({ ...e, event: true });
  return out;
}

export const CATALOG = build();
export const GROUPS = ["Automat", "Výhry", "Hudba", "Bonusy a udalosti", "Tikety", "Akcie zásahu", "Dane", "Versus", "Balíčky a postup", "Kontraband", "Chémia plechoviek", "Zlatý bonus", "Zvrátené karty", "Ž-BOX (Pakeťák)", "KOLESO NEŠŤASTIA", "KOLESO · hlášky moderátora", "Vianoce", "Nočná smena"];
/** Internal fallback files: they only ever play on another slot's slider. */
export const FALLBACK_ONLY = ["bigwin", "siren"];
