/** Player-facing update log. The settings tab keeps only the last 7 calendar days. */

export interface ChangeNote {
  /** YYYY-MM-DD, Europe/Bratislava. */
  day: string;
  text: string;
}

export const CHANGELOG: readonly ChangeNote[] = [
  { day: "2026-12-13", text: "SPEKTRUM: dobrá a zlá strana plechoviek majú teraz presne rovnakú šancu, 50 / 50 (padlo to z 25 % dobrá), bez poistiek a dlhov, každý hod je nezávislý. Svietiaca zlá plechovka už NIKDY nenúti ďalšiu byť zlá: nová plechovka si hádže vlastnú stranu 50 / 50 a stará na ňu prenesie svoj skutočný účinok na 45 % sily (ODRAZ): POKRČENÁ −45 % najsilnejšej plechovky, EXEKÚCIA 45 % výhry do 1-FTTB, HLÁSENIE ×0,84 a +16 ZÁSAH, TUMBLE −13,5 % na tumble, CASHBACK BAR −45 % z hodnoty plechovky, BLOK BONUSU s 45 % šancou, ROZCHOD zásoba −45 %, výhra ×0,91. Banner, Dnes v automate aj Pravidlá to píšu naplno." },
  { day: "2026-12-13", text: "1-FTTB: keď PRÍPLATOK (alebo jeho ODRAZ) vezme výhru, vidíš to. Výhra sa najprv ukáže celá, potom sa z nej vytrhne suma „−X,XX € → 1-FTTB“, v oblúku preletí rovno do 1-FTTB potu v hlavičke, ten sa nafúkne a zažiari a ukáže „+X,XX €“. Suma sa pripíše presne na cent: odložené + vyplatené = celá výhra spinu. V potu je tvoj odložený podiel označený bodkou a vyplatí sa s 1-FTTB. Pri zníženom pohybe len zažiari bez letu." },
  { day: "2026-12-13", text: "ZRKADLO (VERNOSŤ) sa už nestratí potichu. Kým čaká, svieti pod kartónom ako fialová bublina „ZRKADLO +X× čaká“ s vysvetlením. Pri ďalšej výhre, aj bez farebnej plechovky, sa ukáže pri výhre „ZRKADLO +X,XX €“ s rozpisom spin + zrkadlo = spolu a banner napíše, o koľko násobiteľov sa súčet zvýšil. Pravidlá a Dnes v automate ho vysvetľujú konkrétne: 35 % plechovky, najviac +50×, pripočíta sa k súčtu plechoviek najbližšej výhry." },
  { day: "2026-12-13", text: "MENU: sedem okrúhlych tlačidiel dole vľavo je zbalených do jedného okrúhleho tlačidla Menu (rovnaký kruh ako doteraz). V Menu nájdeš Inštaláciu, Pravidlá, Nastavenia, Rebríček, Štatistiky a Zvuk so stavom ZAPNUTÝ / VYPNUTÝ; prepnutie zvuku nechá Menu otvorené, ostatné voľby, ťuk mimo aj Escape ho zavrú. Zostava ostáva vedľa Menu, aby do nej ďalej lietali dieliky. ŠTATISTIKY: pri veľa získaných ribbonoch už ribbony neprekrývajú záložky ani tabuľku štatistík. Dnešné ribbony sú teraz hore v posúvateľnej časti pod záložkami a posúvajú sa spolu so štatistikami; duplicitné malé štítky ribbonov (to isté je v „Dnešné tituly“) sú preč. Na mobile na šírku sa záložky už nestlačia na pásik a pätička je v jednom riadku." },
  { day: "2026-12-13", text: "ZOSTAVA je prehľadnejšia. Červené bodky svietia len na to, čo má zmysel: blueprint iba keď je vyššieho tieru než všetko, čo v slote už máš (staré, nižšie a duplicitné blueprinty nikdy), upgrade len na vybranej karte slotu, výmena len na prísne silnejšiu kartu. Ak upgrady nechceš, zvonček v hlavičke Zostavy bodky upgradu vypne. Každý symbol ukazuje pri sile aj výplatu v € pri stávke tvojho tieru (8–9 až 12+), v detaile aj ako terajšia → ďalšia úroveň. Získané dieliky a Jebalgin 400 vyskočia veľké s +N, chvíľu sa podržia a oblúkom spadnú do kufra (tlačidlo Zostava, ktoré sa odskočí a zasvieti). Názvy symbolov v tiketoch, výhernej tabuľke, hláškach, ZÁSAHU aj štatistikách sú teraz názvy kariet, ktoré máš práve vybavené (napr. Lamborghini 777 namiesto Dacie), vo výherných tabuľkách aj s ich obrázkom a výplatou. Na tabuli vidno pri každom hráčovi Tier a silu Zostavy: pri tebe živú, pri ostatných, keď ich server pošle; inak pomlčku. RP, stávky ani databáza sa nemenia." },
  { day: "2026-12-13", text: "VEĽKÝ REMAKE: RP systém končí, progres drží ZOSTAVA. V hlavičke je namiesto RP baru Tier bar (tier, sila zostavy a progres do ďalšieho tieru, ťuk otvorí Tiery). Stávka ide do výšky tvojho tieru: KREDIT 1 €, SLOBODA 5 €, SMART 40 €, 4KA TV 200 €, OPTIKA 1 000 €, DUO 2 000 €, 5G NA DOMA 4 000 €, NEKONEČNO 8 000 €, 4-FTTB 16 000 €; nový tier ti stávku rovno nastaví. Výplata symbolu sa násobí násobičom karty vybavenej v jeho slote (KREDIT Lv 1 = presne ako doteraz) a karta s vlastným obrázkom sa ukáže aj na valcoch. Farebné plechovky SPEKTRUM bežia od začiatku, od KREDIT tieru. Dieliky a Jebalgin 400 padajú z hrania: každý splnený tiket (1–2 dieliky, šanca na Jebalgin), KONTROLA (PAAS lístok), KOLESO NEŠŤASTIA (Blok na pokutu), Ž-BOX (Zlatý RJ45) a ZÁSAH (OTNS Pervitin + vždy 1 Jebalgin 400), s pilulkou s ikonami. Nová EXEKÚCIA: exekútor náhodne zoberie polovicu alebo všetky dieliky, zhodí jednu kartu na Lv 1, viac kariet na polovicu levelov, alebo zabaví Jebalgin 400. Zo zabavenej hodnoty sa zrátajú Punish Points a kredit je 200 až 600 otočov v tieri po exekúcii (vždy aspoň 200). SUCHO zmizlo spolu s RP." },
  { day: "2026-12-13", text: "ZOSTAVA: otváranie balíčkov Jebalgin 400 je teraz malá šou. Zapečatený lesklý sáčok v farbe tieru s holografickým leskom a žiarou tokenu sa nabije, roztrhne sa trhací pás, výbuch s iskrami a ľahké zatrasenie, potom sa karty odhaľujú po jednej (ťuknutím, alebo Odhaľ všetko / Preskočiť). Dieliky sú všade len obrázkové symboly s odznakom ×N, nie text: v odhalení balíčka, v cene vylepšenia (ikona + máš/treba), v pásmach slotov, v obchode s balíčkami, v hláškach aj v karte Dieliky. Blueprint sa odhalí ako posledný s aurou a duplicita ukáže premenu na dieliky. Pri vypnutých animáciách v systéme sa všetko odhalí hneď. Výplaty, stávky ani RP sa nemenia." },
  { day: "2026-12-13", text: "ZOSTAVA má 16 nových symbolov z Martina obrázkov: SLOBODA (Rozstrapený RJ45, Tabuľa HLAVNÝ UZÁVER PLYNU, McDonald’s tašky + hranolky, Izopropyl alkohol Nicolaus 4+, Škoda Felicia so slimákom), SMART (SFP+ 10G LR modul, Komoda s pozostalosťou, Heny kuracie prsia, Excel), 4KA TV (SC/APC patchcord, SecuroServ, Mikuláš s vrecom, Zváračka vlákien FX39), OPTIKA (Mikuláš na bicykli s Wolt boxom, Lamborghini 777) a DUO (Doktor Magneto). Už odomknuté SLOBODA karty dostali nový vzhľad, vyššie tiery pribudli do Blueprintov, výmeny v slote a balíčkov Jebalgin 400. Nové uloženie štartuje len s 9/9 KREDIT kartami: bez dielikov, bez Jebalginu 400 a bez blueprintov zadarmo (skúšobné suroviny z Fázy 1 sú zrušené). Štartovacia zostava 9/9 KREDIT, výplaty, stávky ani RP sa nemenia." },
  { day: "2026-12-13", text: "Nová ZOSTAVA (ikona mriežky dole): palubný displej v štýle CarPlay s 9 slotmi automatu. Každý symbol má level 1–10, 3 štádiá (I, II, III), silu a vylepšuje sa kreditom a dielikmi: Čip od vchodu, Gastráče, PAAS lístok, Blok na pokutu, Zlatý RJ45 a OTNS Pervitin. Sloty sú vždy plné, vyšší tier symbolu (SLOBODA) sa odomkne blueprintom a vymení v tom istom slote. Balíčky sa platia tokenom Jebalgin 400. Sila zostavy ukazuje Tier automatu (9 tierov, KREDIT až 4-FTTB). Zatiaľ len náhľad: výplaty, stávky ani RP sa nemenia." },
  { day: "2026-12-12", text: "SPEKTRUM: ČIERNA DIERA a ŽIVÁ VODA sú zrušené. V automate ostali len farby (REKLAMÁCIA, PRÍPLATOK, UPOMIENKA, SIGNÁL, ČAKAČKA, SOLIDARITA, VERNOSŤ) a ich kombá FÚZIA, REAKCIA, SPÄTNÝ ÚDER a SKRATOVÝ VÝBUCH. Zmizli aj 2–4 FTTB ×2 šanca (OZVENA), jej odpočet pod kartónom a ich baner. Staré uloženia sa načítajú bez stopy a hra bez Spektra ostáva klasická." },
  { day: "2026-12-12", text: "Event SMRŤ EGA bol ukončený a stiahnutý z hry. Zmizol z hlavičky aj karta EVENT v tabuli a hra už na event neposiela nič. Štyri jackpoty 1-FTTB až 4-FTTB teraz vypĺňajú celý panel v hlavičke." },
  { day: "2026-12-12", text: "ČIERNA DIERA (raz denne) teraz na 10 spinov zdvojnásobí šancu na 2-FTTB, 3-FTTB a 4-FTTB. 1-FTTB ostáva bez zmeny, na bežnej šanci. Baner ČIERNEJ DIERY, odpočet pod kartónom (2–4 FTTB ×2 šanca) aj „Dnes v automate“ to hovoria jasne. Ak ti ČIERNA DIERA bežala, zvyšné spiny pokračujú s novým pravidlom." },
  { day: "2026-12-12", text: "SPEKTRUM je zrozumiteľnejší: každé kombo (ČIERNA DIERA, SKRATOVÝ VÝBUCH, ŽIVÁ VODA, REAKCIA, SPÄTNÝ ÚDER, FÚZIA) ukáže okrem názvu aj jednu vetu, čo presne urobilo (napr. „Násobiče zhltnuté, spin platí bez násobiča“), a baner ostane viac než 3 sekundy. Posledné kombo nájdeš aj v „Dnes v automate“. Odpočty pod kartónom majú názvy: Zámok, 1-FTTB ×2 šanca, Pauza kombá (ešte N spinov); holé číslo na kruhu zmizlo a číslo „sp“ pod plechovkou má vysvetlenie." },
  { day: "2026-12-12", text: "Čierny pás pod nápisom GOOD LUCK je preč. GOOD LUCK, VÝHRA aj riadok s výplatou tumblu sedia priamo na pozadí hry, text má výraznejší tieň a ostáva čitateľný na výšku, na šírku aj na Folde. Valce ani tlačidlá sa pri výhre neposunú." },
  { day: "2026-12-12", text: "ČISTIČ (modrá ČAKAČKA) a extra pád ŽIVEJ VODY odpália 2 symboly, ktorých je na ploche najviac. Tie sa hneď vyplatia (8+ podľa tabuľky, menej pomerne). Potom príde skutočný tumble: ostatné symboly spadnú, nové dopadnú a každý nový zhluk 8+ normálne vyplatí a pokračuje v tumbli (plechovky ho násobia). Plechovky, scattery, lístky 1-FTTB a zamknuté políčka ostávajú." },
  { day: "2026-12-11", text: "CHÉMIA PLECHOVIEK podľa Martina: REKLAMÁCIA dá ×2 a všetkému okolo +25 %, zlá iba pokrčí svoju plechovku na 0× (spin stále platí). PRÍPLATOK zlá: celá výhra spinu do 1-FTTB. UPOMIENKA je hlásenie (+35 ZÁSAH); dobrá: keď ZÁSAH naskočí, padajú v ňom plechovky ako v 4KA TV. SIGNÁL zamkne plechovku na toľko spinov, koľko si predtým prehral za sebou (max 15), zlá: každý tumble −30 % násobiča. ČAKAČKA zlá vyprázdni Cashback bar o násobič plechovky v %. SOLIDARITA dobrá premení symboly okolo na jeden rovnaký, zlá zablokuje 4KA TV. SKRATOVÝ VÝBUCH spustí aj dobré strany oboch farieb. Nové zvuky: Daňový debuff (−23 %) a Bez dane buff (+23 %), každý má 2 nahrávky a pri každom spustení sa jedna náhodne vyberie; kým slot hrá, nezopakuje sa cez seba. Hrá, keď daň zoberie alebo pridá k výhre; hlasitosť a vlastné nahrávky v nastaveniach fungujú. RP sa nemení." },
  { day: "2026-12-11", text: "PARKVOLT SPEKTRUM: CHÉMIA PLECHOVIEK. Od NEKONEČNA dostane každá plechovka farbu hneď pri dopade (ťažký dopad, farebná aura, vlastný zvuk). Každá farba má silnú dobrú aj zlú stranu: ×2 alebo 0×, vlna +35 % alebo exekúcia do 1-FTTB, výboj ZÁSAHU alebo pokuta, DRŽÁK a ZRKADLO na ďalšiu výhru, extra pád, reťazovka alebo stiahnutie. Viac farieb na jednom spine reaguje: FÚZIA, REAKCIA alebo SPÄTNÝ ÚDER, SKRAT opačných farieb (SKRATOVÝ VÝBUCH ×2 alebo ČIERNA DIERA) a ŽIVÁ VODA pri troch farbách, s lúčmi medzi plechovkami a veľkým nápisom. Farby a kombá nikdy nemenia RP. Klasický automat bez Spektra sa nemení." },
  { day: "2026-12-01", text: "PAAS kontrolor ma cisty remaster artu (idle, beh, vyhra, vyboj, anticipacia) bez bielych dier na PC. Postava sa nemeni." },
  { day: "2026-12-01", text: "NOČNÁ SMENA je zatvorená. Dlaždica je sivá a zamknutá, režim sa nespustí. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA: Bloček je biely lístok, papier neprepúšťa tmavé pozadie. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA: plechovky sú PARKVOLT, bez cudzieho znaku. Obchod má kovové karty, vzácnosť svieti a úprava karty je v jednom okne. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA: nepriateľov valec má vlastný pás medzi postavou a jeho životom. Obchod ukáže cenu, vzácnosť a jednu vetu, skrytý výber, premiešanie, vyradenie a zlepšenie. Výboj je meter. Obraz zľaví po krokoch, keď nestíha. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA má napätie. Posledný valec vie spomaliť, veľký úder sa nabíja na páse, pod štvrtinou života bije srdce a pred smrteľným zásahom sa obraz na chvíľu stíši. Pred točením môžeš ísť all-in, zamknúť valec alebo minúť výboj. Nepriateľ točí vlastný rad okien z tých istých symbolov, čo kupuješ ty. Pokuta je čitateľná, Neplatič dýcha tichšie a údery sú kratšie. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA je o kúsok zľahčená. Anjel exekúcie, Inkasák a Pokutomat bijú menej, jed sa už nesčítava do výšky a trvá kratšie. Do Rannej špičky sa dostane asi jeden beh z dvadsiatich. Klasický automat sa nemení." },
  { day: "2026-11-25", text: "NOČNÁ SMENA: ruky, nohy a trup sa hýbu samy, celé telo sa už nepreklápa. Pribudli symboly z automatu, každý s vlastnou funkciou, a nepriateľ točí vlastný valec. RJ padá do tácky a pri kúpe sa z nej zhrnie. Klasický automat sa nemení." },
  { day: "2026-11-23", text: "NOČNÁ SMENA: Neplatič, Inkasák a Pekelný kuriér majú ostré diely bez hranatých výrezov. Kuriér točí kolesá na nápravách a hlava sa otáča len málo, aby nebolo vidno výplň pod krkom. Ostatní zatiaľ dýchajú celým obrázkom. Klasický automat sa nemení." },
  { day: "2026-11-22", text: "NOČNÁ SMENA: kovový rám, sklo v oknách a meracie platničky. Obraz sa už nekreslí odznova každý snímok. Postavy zatiaľ dýchajú celé, kým neprídu oddelené diely bez hranatých výrezov." },
  { day: "2026-11-22", text: "NOČNÁ SMENA je skriňa, nie stránka. Život, mince, okná aj tlačidlo ZATOČ sú na stroji. Neplatič, Inkasák a Pekelný kuriér sa hýbu po kostiach, ostatní zatiaľ dýchajú celým obrázkom. Nastavenie (Rýchlo, trasenie, kľud) je pod ozubeným kolieskom. Klasický automat sa nemení." },
  { day: "2026-11-22", text: "NOČNÁ SMENA sa hrá len tvojimi ťuknutiami. Prázdne okná, ZATOČ, STOP na každý valec (alebo Rýchlo na všetky naraz), potom ĎALEJ. Každý symbol sa vyrieši sám, kritický zásah má vlastnú chvíľu a ťah nepriateľa je oddelený. Zámer nepriateľa je číslo pri jeho páse. Meter „traf zelený stred“ je preč. V nastavení je sila trasenia a kľud. Klasický automat sa nemení." },
  { day: "2026-11-22", text: "NOČNÁ SMENA: v menu je druhá dlaždica. Vstup stojí 1 % kreditu v automate, najmenej 250 a najviac 50 000, a z behu sa do automatu nič nevracia. Päť poschodí, potom Ranná špička. Na začiatku si vyberieš tri symboly, valce zastavuješ sám, kritický zásah trasie obrazovkou a medzi súbojmi je kšeft. Klasický automat, návratnosť ani lístky sa nemenia." },
  { day: "2026-10-28", text: "CASHBACK BONUS: KONTROLA, Ž-BOX a KOLESO NEŠŤASTIA majú spoločný názov Cashback bonus (bar, losovanie, pravidlá aj tikety). Plechovka VERNOSŤ v NEKONEČNE už nepredlžuje sériu výhier, ale ukladá násobič: dobrá strana +0,5×, najviac ×3, zlá strana −0,5× (keď nie je čo zobrať, vynuluje sériu ako doteraz). Násobič vidíš na plechovke v kartóne, v okienku DNES V AUTOMATE a pri bare. Použije ho prvý Cashback bonus, ktorý niečo vyplatí, a polnoc ho nezmaže. Vo VERSUS sa nepoužije. Vernosť sa konečne vypláca, aspoň niekde." },
  { day: "2026-10-28", text: "PARKVOLT SPEKTRUM sa presťahoval z hornej lišty do kartónu pod NEKONEČNO a SUCHO (TIKET BEŽÍ). Už neprekrýva jackpoty ani SMRŤ EGA a nič sa neskracuje. V kartóne stoja tri plechovky dňa, pod každou názov a koľko spinov ešte svieti, vedľa je krúžok s počasím. Ťukni na kartón a otvorí sa malé okienko DNES V AUTOMATE: čo ktorá farba robí, ako dlho ešte platí a 1-FTTB, ak beží. Ťuknutie vedľa ho zavrie. Valce majú rovnakú veľkosť ako predtým." },
  { day: "2026-10-28", text: "Nová sekcia RIBBONY: všetkých 41 ribbonov v jednej mriežke ako v BF4, hore „Získané: X / 41“. Pri každom je ×N, koľkokrát si ho už dostal. Čo si ešte nezískal, je čierny tieň s ???, hláška sa ukáže až keď ho dáš. Ťukni na ribbon kdekoľvek, v okienku nového titulu, v Štatistikách, v Tabuli, v SMRTI EGA aj vo VERSUS, a otvorí sa jeho detail: veľký obrázok, celý názov, celá hláška, koľkokrát a kedy naposledy. V Štatistikách je tlačidlo „Všetky ribbony“. Počty sa rátajú v tomto telefóne od dnes, plus posledný deň, čo ešte bol uložený." },
  { day: "2026-10-28", text: "PARKVOLT SPEKTRUM má vlastnú grafiku: farebné plechovky, krúžok s farbami, ikonky počasia a efekty ŽIVEJ VODY a ČIERNEJ DIERY. ČIERNA DIERA už nie je skoro nemožná: druhé NEUTRALIZOVANÉ v ten deň ju vždy otvorí, prvé so šancou 40 %, stále najviac raz za deň (asi 1–2× za týždeň). Dobré tváre farieb sú o niečo častejšie, aby sa návratnosť nezmenila." },
  { day: "2026-10-28", text: "HLÁSENIE (nabíjanie ZÁSAHU) je nové tlačivo: malé daňové priznanie typ H so zelenými políčkami, čiarovým kódom a žltým okrajom. Ako sa bar plní, modré pero vypisuje PRIZNÁVAM! po políčkach a riadky 01 až 05 sa menia. Plné hlásenie dostane červenú pečiatku PODANÉ a ZÁSAH ide na ďalšom spine. Počítanie ani pravidlá sa nemenia." },
  { day: "2026-10-28", text: "Tabuľa, SMRŤ EGA a VERSUS: dlhé meno sa už nerozpadne po písmenkách a titul sa nepíše zvislo. Meno sa zalomí len medzi slovami alebo za _, inak sa písmo trochu zmenší. Čierny displej s výhrou má pevnú veľkosť a na užších mobiloch je pod menom." },
  { day: "2026-10-24", text: "Tituly majú novú grafiku v štýle BF4 stužiek: v Tabuli, SMRTI EGA, VERSUS, okienku nového titulu aj v Štatistikách. Obrázky sa sťahujú, až keď sú na obrazovke." },
  { day: "2026-10-24", text: "Okienko nového titulu je späť: ukáže sa nad výhrou, bonusom aj otvoreným oknom, s odznakom, názvom a popisom, a samo zmizne. Ťuknutie mimo PRESKOČIŤ ide do hry pod ním." },
  { day: "2026-10-24", text: "Denné tituly majú nové, drsnejšie názvy v štýle čierneho stand-upu. V Tabuli, SMRTI EGA a vo VERSUS je celé meno hráča a pod ním celý názov titulu, nič sa neskracuje. V Štatistikách „Dnešné tituly“ ukážu všetky dnešné tituly s popisom, úrovňou a časom, najnovší navrchu." },
  { day: "2026-10-23", text: "Denné ribbony: titul za to, čo dnes naozaj spravíš. Najnovší svieti v štatistikách, ostatní vidia posledný pri mene. O polnoci sa mažú." },
  { day: "2026-10-23", text: "PARKVOLT SPEKTRUM od NEKONEČNA. Každý deň tri nálady, krúžok, pár, NEUTRALIZOVANÉ, triáda, ŽIVÁ VODA a ČIERNA DIERA. Vypnuté v ZÁSAHU, 4KA TV, kúpe bonusu a VERSUS." },
  { day: "2026-10-21", text: "Fold a landscape na S24 Ultra: valce sa opäť vykreslia celé." },
  { day: "2026-10-20", text: "KOLESO: tajnička už vždy odkryje všetky písmená a na konci kola ukáže celé riešenie." },
  { day: "2026-10-19", text: "SMRŤ EGA: keď kľúč 4KA TV zmizne z profilu moja.4ka.tv, výherca dostane náhradný kľúč na tom istom mieste v karte EVENT. Platí ďalších 28 dní a treba ho znova odkryť." },
  { day: "2026-10-16", text: "Poradie na karte EVENT je výsledková tabuľa. Tmavý panel, riadky na celú šírku, stĺpce miesto, odznak, meno, SKÓRE a VSTUP. Tvoj riadok svieti oranžovo a ostáva na obrazovke. Na úzkom paneli sa vedľajšie stĺpce schovajú." },
  { day: "2026-10-16", text: "Zlatý bonus vrátený. Kto ho 15. alebo 16. októbra minul, má ho po načítaní 16. alebo 17. októbra nabitý znova. Raz." },
  { day: "2026-10-16", text: "Oprava ZLATÉHO BONUSU: zlatá SIM sa minie až keď zlatý bonus naozaj niečo pridá. Minutá ZLATÁ POKUTA alebo nulová zlatá výhra SIM znova nabije, aj v AUTO, pri rýchlom točení a po načítaní hry." },
  { day: "2026-10-15", text: "Valce držia jednu veľkosť. Riadok TUMBLE, GOOD LUCK, lístok aj pás jackpotu majú stále rovnaké miesto, aj keď sú prázdne. Bonus ani výhra skrinku nepohnú." },
  { day: "2026-10-15", text: "Skrinka na výšku ide takmer od okraja po okraj. Bunky sú väčšie, medzera pod BONUS a HLÁSENIE je preč a riadok GOOD LUCK je nižší. Na šírku voľné miesto v lištách patrí valcom. Všetkých päť radov ostáva vidno." },
  { day: "2026-10-15", text: "Na úzkej výške sú štyri jackpoty v mriežke 2×2 a pod nimi SMRŤ EGA: miesto, RP a KONČÍ O. Sumy sa už nestrihajú. V kredite je celá stávka, aj 1.00. To isté na rozloženom Z Fold na výšku." },
  { day: "2026-10-15", text: "Na skladacom telefóne má riadok TUMBLE vlastné miesto nad valcami a suma výhry ostáva čitateľná. Okno výhry sa zmestí aj na nízku obrazovku." },
  { day: "2026-10-15", text: "Na výšku symboly znova vyplnia šírku skrinky. Medzera nad valcami a pod nimi je preč a symboly sú aspoň také veľké ako predtým. Lišta prehliadača už nerozbíja rozloženie." },
  { day: "2026-10-15", text: "Na šírku je skrinka len taká široká ako päť radov valcov. BONUS a HLÁSENIE sedia na nej a symboly nezakrývajú. Pravá lišta pohltí voľné miesto: −, + a AUTO sú celé vnútri, TIKET a online sú v karte kreditu." },
  { day: "2026-10-15", text: "Symboly sú celé v bunke. Bunka je štvorec podľa užšej strany poľa a obrázok sa zmestí dnu, na výšku aj na šírku." },
  { day: "2026-10-15", text: "Na šírku sa −, + a AUTO zmestia do pravej lišty. Všetkých päť radov valcov je vidno celé. Rank NEKONEČNO sa už neskracuje." },
  { day: "2026-10-15", text: "Na šírku sú valce cez celú výšku medzi lištami. Vľavo je jeden panel: rank, lístok, KÚPIŤ 4KA, ANTE a režimy QUICK / TURBO / TIKETY / VERSUS v mriežke 2×2. Vpravo je kredit so stávkou, veľké točenie s − a + vedľa seba, pod ním AUTO a ikony. Jackpot a SMRŤ EGA sú len nad valcami. Lístok už nesedí na valcoch. Nápis v pozadí je stmavený." },
  { day: "2026-10-15", text: "Na karte EVENT sú Podmienky zbalené. Šípka „Podmienky ▾ Rozbaliť“ ich otvorí, „▴ Zbaliť“ zatvorí. Otvorené podmienky sa rolujú vo vlastnom okne. Hore ostáva odpočet, stav hráča a poradie bez rolovania celej karty." },
  { day: "2026-10-15", text: "AUTO sa otvára ako list dole s tmavým pozadím a nezakrýva valce ani lístok. Celá veta o pauze ostáva čitateľná. DUAL lístok (ZÁKLAD a 4KA TV) sa zalamuje, dlhý text končí trojbodkou. V pravom hornom páse sedia jackpot aj SMRŤ EGA vedľa seba: miesto, živé RP (zelené v pluse, červené v mínuse) a KONČÍ O. Kto nie je v evente, vidí krátky vstup. Ťuknutie otvorí EVENT. Text sa už neprekrýva. Na šírku sú valce v strede a ovládanie v stĺpcoch, aj na tablete, úzkom kryte, rozloženom Z Fold a vo Flex režime." },
  { day: "2026-10-15", text: "Nahraté zvuky sa sťahujú po jednom z rýchlej adresy a ostanú v telefóne. Kým tam ešte nie sú, hra ich berie po starom." },
  { day: "2026-10-15", text: "SMRŤ EGA: skóre na karte je zelené v pluse a červené v mínuse. Odpočet týždňa je hore veľký a svieti namodro. Odkaz Admin je len na zariadení, ktoré event vedie." },
  { day: "2026-10-15", text: "SMRŤ EGA je na pohári v tabuli, karta EVENT. Výkričník na pohári svieti, keď si NEKONEČNO a ešte si nezaplatil, keď sa zmení tvoje miesto, alebo keď čaká kľúč. Jackpot sa s eventom už nestrieda. Tvoje skóre na karte sa hýbe pri každej zmene RP a pri ňom je napísané, že vstupné je už v skóre." },
  { day: "2026-10-15", text: "SMRŤ EGA: týždenný event pre NEKONEČNO, od pondelka 01:00 do ďalšieho pondelka 01:00. Vstupné 2,5 % RP (min 500, max 2 500). Vyhráva najviac čistých RP za týždeň (zisky aj straty). Výhra: kľúč 4KA TV XL s archívom na 28 dní, doručí sa sám." },
  { day: "2026-10-15", text: "Oprava ZLATÉHO BONUSU: každý zlatý bonus s nulou zlatú SIM znova nabije, aj po kompenzácii. Nedohraný zlatý bonus (zatvorená hra) sa po načítaní vráti. Kto dnes zlato minul, má ho po načítaní ešte raz nabité." },
  { day: "2026-10-15", text: "Kompenzácia: kto dnes minul ZLATÝ BONUS, má dnešné zlato nabité znova. Ďalší bonus z baru je opäť zlatý." },
  { day: "2026-10-15", text: "ZLATÝ BONUS už neskončí nulou. Keď zlatý bonus nič nevyplatí, zlatá SIM sa znova nabije a ďalší bonus z baru je opäť zlatý, až kým zlatý bonus niečo nevyplatí." },
  { day: "2026-10-14", text: "ZÁSAH: okno na inom ako cieľovom symbole je vždy MIMO, symbol sa už nemení na cieľ. Po ustálení spinu sa cieľové symboly označia EVIDENCE a nevyplácajú, sú len cieľom okien." },
  { day: "2026-10-14", text: "ZÁSAH: keď sú všetky okná MIMO, EVIDENCE aj symboly Finančnej správy ostanú na mieste aj ďalší spin. HACK alebo zásah FS ich uvoľní a príde nový cieľ. Úvod ZÁSAHU ukáže vyžrebovaný symbol a jeho premenu na Finančnú správu pomalšie." },
  { day: "2026-10-14", text: "HACK lístky majú nové ciele: lacná 2–3, stredná 3, drahá 3–4 HACKy v jednom ZÁSAHU." },
  { day: "2026-10-12", text: "Nad AUTO je tiché počítadlo hráčov online. Zelená bodka blikne, keď sa počet zmení. Klik otvorí Park Bank s dnešným pretočeným." },
  { day: "2026-10-11", text: "KOLESO NEŠŤASTIA: písmeno si vyberáš sám z 3 náhodných (alebo nechaj Joža). Kto pozná tajničku, má výhodu. Výplaty kolesa ostávajú. A 40 nových tajničiek o podmienkach 4KA a parkovaní PAAS. Autospin sa pred KOLESOM zastaví, aby si mohol vyberať." },
  { day: "2026-10-11", text: "ZLATÝ BONUS: prvý bonus z baru každý deň je zlatý. Strop 100× namiesto 30× a zlatá karta podľa režimu: ZLATÁ POKUTA, ZLATÝ KURIÉR alebo ZLATÉ VÝSEKY. Nový deň začína o polnoci." },
  { day: "2026-10-10", text: "Hra má nový link parkizmus.vercel.app. Na starom linku je tlačidlo PRESUNÚŤ HRU, na novom PRENIESŤ HRU ZO STARÉHO LINKU. Po presune je starý link len na čítanie." },
  { day: "2026-10-10", text: "Odkaz parkizmus.vercel.app už neodskakuje na starú adresu. Hra na ňom ostane." },
  { day: "2026-10-10", text: "Oznam a v nastaveniach záložka Uloženie: EXPORT a IMPORT progresu a návod, keď sa medzi odkazmi neprenesie sám." },
  { day: "2026-10-09", text: "Ž-BOX sken má štvrtý slot. Každá vlna ním končí, ako ozvena posledného výstrelu. Posledná schránka vždy." },
  { day: "2026-10-09", text: "V nastaveniach je záložka Zmeny. Drží, čo sa v hre zmenilo, po dňoch, najviac týždeň." },
  { day: "2026-10-09", text: "Big win a jackpot už autospin nevypnú. Obrazovka ho len pozastaví a po VIDENÉ pokračuje tam, kde skončil." },
  { day: "2026-10-09", text: "Ž-BOX sken má tri zvukové sloty. Každá prázdna schránka pustí jeden, v náhodnom poradí, a sken je o polovicu pomalší." },
  { day: "2026-10-09", text: "Daňová kontrola v kolese hrá len zvučku Daňový úrad, rovnakú ako neúspešný únik po zásahu." },
  { day: "2026-10-09", text: "Inštalácia na počítač je dole vľavo pri ozubenom koliesku. Opera GX ju v menu PONUKA nemá." },
  { day: "2026-10-09", text: "ZÁSAH na PC ostáva v plnej kvalite, hmla a lúče sa kreslia menšie a zväčšia na grafike, aby nesekali." },
  { day: "2026-10-09", text: "Nahraté zvuky a hlasitosti zo servera sú nový východzí mix." },
  { day: "2026-10-09", text: "Pri plnom hlásení 100/100 sa bonus nekúpi. Klik na kúpu zahrá obyčajný spin a pustí zásah." },
  { day: "2026-10-09", text: "Autospin sa pri výhre a bonuse len pozastaví. Zásah ostáva ručný." },
  { day: "2026-10-08", text: "VERSUS: odveta čaká, kým zahlasujú všetci, a ponechá si rovnaký kód aj stávky." },
  { day: "2026-10-08", text: "Keď vo VERSUS ostaneš sám, odídeš bez straty kaucie." },
  { day: "2026-10-08", text: "Na výsledku VERSUS je clash pásik so súčtom a náskokom." },
  { day: "2026-10-08", text: "Ostatní hráči vidia masívnu výhru od 100×. Neznámy výherca sa volá Niekto." },
  { day: "2026-10-08", text: "Súťaž o 4KA TV sa strieda s jackpotom každých 20 sekúnd, s neonovým rámom a bežiacim textom." },
  { day: "2026-10-07", text: "Hudba 4KA TV a zásahu používa nahraté slučky namiesto pôvodných." },
  { day: "2026-10-05", text: "ZÁSAH vypláca 2× na všetky výhry vrátane kaskád a plechoviek." },
  { day: "2026-10-05", text: "Výhra sa zapíše do kreditu ešte pred bannerom. Zaseknutá výhra sa dorovná pri ďalšom štarte." },
  { day: "2026-10-04", text: "Ž-BOX je vedľa kontroly, s novým vzhľadom skrinky a pomalším otváraním schránok." },
  { day: "2026-10-04", text: "VERSUS je pre 2 až 4 hráčov. Pribudlo koleso nešťastia." },
  { day: "2026-10-04", text: "Každý zvuk má vlastnú dĺžku a fade out. Blesk do plechovky hrá raz za spin." },
  { day: "2026-10-04", text: "Valce sa pri zastavení neprestavujú a neposkočia." },
  { day: "2026-10-03", text: "Rampa hrá pri oboch pádoch plechoviek. Krátke zvuky sa pripravia hneď, nie až po stiahnutí hudby." },
  { day: "2026-10-03", text: "Valce držia rovnakú rýchlosť aj keď telefón klesne na 30 Hz." },
];

const DAY = 86_400_000;

/** Notes from the last 7 calendar days, newest day first, already grouped. */
export function recentChanges(now = Date.now()): { day: string; items: string[] }[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const from = start.getTime() - 6 * DAY;
  const groups = new Map<string, string[]>();
  for (const note of CHANGELOG) {
    const t = Date.parse(`${note.day}T12:00:00`);
    if (!Number.isFinite(t) || t < from || t > now + DAY) continue;
    const list = groups.get(note.day);
    if (list) list.push(note.text);
    else groups.set(note.day, [note.text]);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, items]) => ({ day, items }));
}

const WEEKDAYS = ["nedeľa", "pondelok", "utorok", "streda", "štvrtok", "piatok", "sobota"];

export function changeDayLabel(day: string, now = Date.now()): string {
  const t = Date.parse(`${day}T12:00:00`);
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  const diff = Math.round((today.getTime() - t) / DAY);
  const [y, m, d] = day.split("-");
  const date = `${Number(d)}. ${Number(m)}. ${y}`;
  if (diff === 0) return `Dnes · ${date}`;
  if (diff === 1) return `Včera · ${date}`;
  const wd = WEEKDAYS[new Date(t).getDay()] ?? "";
  return `${wd} · ${date}`;
}
