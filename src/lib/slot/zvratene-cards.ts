/**
 * Authentic Slovak Zvrátené karty deck curated from /workspace/zvratene-karty-apk (CAH SK + SK Expanzia 2025/2026)
 * for the "Zvrátené karty: Talent show" Cashback minigame.
 */

export type HumorStyle = "cierny" | "absurd" | "politika" | "drzost";

export const HUMOR_STYLES: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"] as const;

export const HUMOR_STYLE_META: Record<
  HumorStyle,
  { label: string; short: string; badge: string; accent: string; judgeAsk: string }
> = {
  cierny: {
    label: "Čierny humor",
    short: "Čierny",
    badge: "💀",
    accent: "#c084fc",
    judgeAsk: "Porota chce čierny humor",
  },
  absurd: {
    label: "Absurdita",
    short: "Absurd",
    badge: "🤡",
    accent: "#38bdf8",
    judgeAsk: "Porota chce čistú absurditu",
  },
  politika: {
    label: "Politika & SK",
    short: "SK realita",
    badge: "🏛️",
    accent: "#f59e0b",
    judgeAsk: "Porota chce slovenskú realitu",
  },
  drzost: {
    label: "Drzosť",
    short: "Drzosť",
    badge: "🔥",
    accent: "#fb7185",
    judgeAsk: "Porota chce maximálnu drzosť",
  },
};

export interface ZvrateneBlackCard {
  id: string;
  text: string;
  kind: "blank" | "question";
}

export interface ZvrateneWhiteCard {
  id: string;
  text: string;
  style: HumorStyle;
}

export const ZVRATENE_BLACK_CARDS: readonly ZvrateneBlackCard[] = [
  { id: "b01", text: "Varila myšička _____ v maľovanom hrnčíčku.", kind: "blank" },
  { id: "b02", text: "Čo je najviac emo?", kind: "question" },
  { id: "b03", text: "Oci, prečo mamička plače?", kind: "question" },
  { id: "b04", text: "Slovenské národné múzeum práve otvorilo interaktívnu výstavu, ktorej predmetom je _____.", kind: "blank" },
  { id: "b05", text: "Najnovšie bezpečnostné opatrenia zakazujú _____ v lietadlách.", kind: "blank" },
  { id: "b06", text: "Škoda, že jediná vec, na ktorej fičia dnešné deti, je _____.", kind: "blank" },
  { id: "b07", text: "Čo je Batmanov tajný pôžitok?", kind: "question" },
  { id: "b08", text: "Nová kniha J.K. Rowlingovej: Harry Potter a _____.", kind: "blank" },
  { id: "b09", text: "Prepáčte, pančelka, ale nemohol som si spraviť domácu úlohu. Prečo?", kind: "question" },
  { id: "b10", text: "Čo som si doniesol z Maďarska?", kind: "question" },
  { id: "b11", text: "A čo teraz? Teraz si dáme _____.", kind: "blank" },
  { id: "b12", text: "Zober _____, nie drogu.", kind: "blank" },
  { id: "b13", text: "Aká je moja supertajná schopnosť?", kind: "question" },
  { id: "b14", text: "Aká diéta je teraz in?", kind: "question" },
  { id: "b15", text: "Povráva sa, že v Ilavskej väznici sa dá za 200 cigariet zohnať _____.", kind: "blank" },
  { id: "b16", text: "Poslednou dobou nosí Mikuláš zlým deťom namiesto uhlia _____.", kind: "blank" },
  { id: "b17", text: "Čo používajú učitelia ako motiváciu pre študentov?", kind: "question" },
  { id: "b18", text: "Možno sa taká narodila, možno je to _____.", kind: "blank" },
  { id: "b19", text: "Romantická večera pri sviečkach sa nezaobíde bez _____.", kind: "blank" },
  { id: "b20", text: "_____. Iba v TopShope!", kind: "blank" },
  { id: "b21", text: "Keď raz budem premiérom, založím ministerstvo pre _____.", kind: "blank" },
  { id: "b22", text: "Čo predo mnou skrývajú rodičia?", kind: "question" },
  { id: "b23", text: "Čo vždy oživí párty?", kind: "question" },
  { id: "b24", text: "_____: čím staršie, tým lepšie.", kind: "blank" },
  { id: "b25", text: "Nie je všetko _____, čo sa blyští.", kind: "blank" },
  { id: "b26", text: "V novej sérii Mojsejovcov spolu v dome bývajú zoschnuté celebrity a _____.", kind: "blank" },
  { id: "b27", text: "Čo zruinovalo môj posledný vzťah?", kind: "question" },
  { id: "b28", text: "_____. Presne tak chcem umrieť.", kind: "blank" },
  { id: "b29", text: "Akú hračku skrýva najnovší Happy Meal?", kind: "question" },
  { id: "b30", text: "Čoho je v nebi hromada?", kind: "question" },
  { id: "b31", text: "Prečo nemôžem v noci spávať?", kind: "question" },
  { id: "b32", text: "Čo je to za vôňu?", kind: "question" },
  { id: "b33", text: "Najnovší trend na Instagrame: _____.", kind: "blank" },
  { id: "b34", text: "Čo používa AI namiesto mozgu?", kind: "question" },
  { id: "b35", text: "Vedci konečne vyriešili klimatickú krízu pomocou _____.", kind: "blank" },
  { id: "b36", text: "Čo bolo príčinou tretej svetovej vojny?", kind: "question" },
  { id: "b37", text: "V roku 2026 je zakázané _____.", kind: "blank" },
  { id: "b38", text: "Nová slovenská vláda sľúbila vyriešiť všetky problémy cez _____.", kind: "blank" },
  { id: "b39", text: "Elon Musk práve kúpil _____.", kind: "blank" },
  { id: "b40", text: "Môj ChatGPT mi odporučil _____.", kind: "blank" },
  { id: "b41", text: "Čo sa skrýva v aktualizácii systému Windows?", kind: "question" },
  { id: "b42", text: "Slováci masovo emigrujú kvôli _____.", kind: "blank" },
  { id: "b43", text: "Nový zákon nariaďuje, že každý občan musí denne konzumovať _____.", kind: "blank" },
  { id: "b44", text: "Najúspešnejší startup roku 2026: platforma pre _____.", kind: "blank" },
  { id: "b45", text: "Podľa WHO je nová pandémia spôsobená _____.", kind: "blank" },
  { id: "b46", text: "Čo spôsobilo kolaps Twitteru/X?", kind: "question" },
  { id: "b47", text: "Najlepší spôsob, ako prežiť ekonomickú krízu: _____.", kind: "blank" },
  { id: "b48", text: "Fico opäť povedal, že za všetko môže _____.", kind: "blank" },
  { id: "b49", text: "Nový slovenský film: Príbeh o _____.", kind: "blank" },
  { id: "b50", text: "Slovenská reprezentácia prehrala zápas, pretože _____.", kind: "blank" },
  { id: "b51", text: "Čo je skutočný dôvod rozvodu?", kind: "question" },
  { id: "b52", text: "Prvé rande bolo perfektné, kým sa neobjavilo _____.", kind: "blank" },
];

export const ZVRATENE_WHITE_CARDS: readonly ZvrateneWhiteCard[] = [
  // ČIERNY HUMOR (24)
  { id: "w01", text: "Hladomor.", style: "cierny" },
  { id: "w02", text: "Mäsožravé baktérie.", style: "cierny" },
  { id: "w03", text: "Ignorovanie problémov tretieho sveta.", style: "cierny" },
  { id: "w04", text: "Nesplatiteľné dlhy.", style: "cierny" },
  { id: "w05", text: "Delenie sa o ihlu.", style: "cierny" },
  { id: "w06", text: "Neodvrátiteľná tepelná smrť vesmíru.", style: "cierny" },
  { id: "w07", text: "Božie zúčtovanie.", style: "cierny" },
  { id: "w08", text: "Hrôzostrašné nehody pri laserovej depilácii.", style: "cierny" },
  { id: "w09", text: "Prirodzený výber.", style: "cierny" },
  { id: "w10", text: "Kradnutie plastových narcisov z kabátov na Deň narcisov.", style: "cierny" },
  { id: "w11", text: "Torzia semenníka.", style: "cierny" },
  { id: "w12", text: "Alkoholizmus.", style: "cierny" },
  { id: "w13", text: "Horiace vlasy.", style: "cierny" },
  { id: "w14", text: "Pyramída z odťatých hláv.", style: "cierny" },
  { id: "w15", text: "Sladkosti ukradnuté od malých detí.", style: "cierny" },
  { id: "w16", text: "Kalašnikov.", style: "cierny" },
  { id: "w17", text: "Mikroplasty v materskom mlieku.", style: "cierny" },
  { id: "w18", text: "Selfie z katastrofy.", style: "cierny" },
  { id: "w19", text: "Pohár plný inštantnej kávy namiesto sĺz.", style: "cierny" },
  { id: "w20", text: "Terapia, ktorú odmieta absolvovať.", style: "cierny" },
  { id: "w21", text: "Záchvat plaču z nepravého dôvodu.", style: "cierny" },
  { id: "w22", text: "Ticho, čo znamená všetko.", style: "cierny" },
  { id: "w23", text: "Umelá inteligencia s existenciálnou krízou.", style: "cierny" },
  { id: "w24", text: "Bitcoin, ktorý stratil hodnotu rýchlejšie než vlasy.", style: "cierny" },

  // ABSURDITA (24)
  { id: "w25", text: "Kýbel plný rybích hláv.", style: "absurd" },
  { id: "w26", text: "Lietajúce sexohady.", style: "absurd" },
  { id: "w27", text: "Morfujúci Power Ranger.", style: "absurd" },
  { id: "w28", text: "Časový paradox.", style: "absurd" },
  { id: "w29", text: "Znášanie vajec.", style: "absurd" },
  { id: "w30", text: "Pikachu.", style: "absurd" },
  { id: "w31", text: "Macko Uško.", style: "absurd" },
  { id: "w32", text: "BATMAN!!!", style: "absurd" },
  { id: "w33", text: "Filmárik a Filmuška.", style: "absurd" },
  { id: "w34", text: "Útoky velociraptorov.", style: "absurd" },
  { id: "w35", text: "Päťdesiatnik na kolieskových korčuliach.", style: "absurd" },
  { id: "w36", text: "Gumidžús.", style: "absurd" },
  { id: "w37", text: "Pevnosť Boyard.", style: "absurd" },
  { id: "w38", text: "Deti na vodítkach.", style: "absurd" },
  { id: "w39", text: "Nelietavé vtáky.", style: "absurd" },
  { id: "w40", text: "Majster Proper.", style: "absurd" },
  { id: "w41", text: "Lord Voldemort.", style: "absurd" },
  { id: "w42", text: "Plynatá antilopa.", style: "absurd" },
  { id: "w43", text: "Príklepová vŕtačka Makita HR2470.", style: "absurd" },
  { id: "w44", text: "Rocket Man na elektrokolobežke.", style: "absurd" },
  { id: "w45", text: "Výbuch solárnych panelov v zime.", style: "absurd" },
  { id: "w46", text: "Technologický startup predávajúci vzduch.", style: "absurd" },
  { id: "w47", text: "Tridsiatnik hrajúci Minecraft namiesto platenia hypotéky.", style: "absurd" },
  { id: "w48", text: "Influencer bez WiFi v prírode.", style: "absurd" },

  // POLITIKA & SK REALITA (24)
  { id: "w49", text: "Rudolf Schuster.", style: "politika" },
  { id: "w50", text: "All-you-can-eat bryndzové halušky so žinčicou za 2,99 €.", style: "politika" },
  { id: "w51", text: "Olomoucké syrečky.", style: "politika" },
  { id: "w52", text: "Rytmus.", style: "politika" },
  { id: "w53", text: "Vyprážaný syr.", style: "politika" },
  { id: "w54", text: "Vilo Rozboril.", style: "politika" },
  { id: "w55", text: "Zmena mobilného operátora na FunFón.", style: "politika" },
  { id: "w56", text: "Pravicový zlepenec.", style: "politika" },
  { id: "w57", text: "Deepfake Fica na súde.", style: "politika" },
  { id: "w58", text: "Štátny zamestnanec pri práci.", style: "politika" },
  { id: "w59", text: "Vláda riešiaca hladomor webinárom.", style: "politika" },
  { id: "w60", text: "Kolaps zdravotníctva spôsobený papierovačkami.", style: "politika" },
  { id: "w61", text: "Eurovízia v Bratislave s tromi divákmi.", style: "politika" },
  { id: "w62", text: "Nemocnica s poplatkom za urgent a 5-hodinovým čakaním.", style: "politika" },
  { id: "w63", text: "Predseda vlády vysvetľujúci ekonomiku na TikToku.", style: "politika" },
  { id: "w64", text: "Protest, o ktorom nikto nič nevie.", style: "politika" },
  { id: "w65", text: "Dotácia na niečo, čo nefunguje.", style: "politika" },
  { id: "w66", text: "Záchranné balíčky pre milionárov.", style: "politika" },
  { id: "w67", text: "Vlak z roku 1987.", style: "politika" },
  { id: "w68", text: "D1 stojaca tri hodiny.", style: "politika" },
  { id: "w69", text: "Šarlatán predávajúci zdravie.", style: "politika" },
  { id: "w70", text: "Predvolebný sľub zabudnutý do piatku.", style: "politika" },
  { id: "w71", text: "Správa „systém neodpovedá“ z banky.", style: "politika" },
  { id: "w72", text: "Komentárová sekcia pod správami o tragikomédiách.", style: "politika" },

  // DRZOSŤ (24)
  { id: "w73", text: "Párky párty.", style: "drzost" },
  { id: "w74", text: "Sex po telefóne.", style: "drzost" },
  { id: "w75", text: "Pornohviezdy.", style: "drzost" },
  { id: "w76", text: "Použité gaťky.", style: "drzost" },
  { id: "w77", text: "Úplná nahota.", style: "drzost" },
  { id: "w78", text: "Pozeranie večerníčka nahý.", style: "drzost" },
  { id: "w79", text: "Verejný výsmech.", style: "drzost" },
  { id: "w80", text: "Odfláknutá predohra.", style: "drzost" },
  { id: "w81", text: "Erekcia, ktorá drží dlhšie než štyri hodiny.", style: "drzost" },
  { id: "w82", text: "Moje genitálie.", style: "drzost" },
  { id: "w83", text: "Poriadne šňupnutie.", style: "drzost" },
  { id: "w84", text: "50 000 voltov priamo do bradaviek.", style: "drzost" },
  { id: "w85", text: "Pasívne agresívne odkazy na chladničke.", style: "drzost" },
  { id: "w86", text: "Cvrknutie si.", style: "drzost" },
  { id: "w87", text: "Žmurkanie na dôchodcov.", style: "drzost" },
  { id: "w88", text: "Sladká pomsta.", style: "drzost" },
  { id: "w89", text: "Hybridná práca z WC.", style: "drzost" },
  { id: "w90", text: "Zoom hovor v plavkách.", style: "drzost" },
  { id: "w91", text: "NFT z vlastnej hanby.", style: "drzost" },
  { id: "w92", text: "Šéfova dcéra na stáži.", style: "drzost" },
  { id: "w93", text: "Verejná záchodková pauza prenášaná naživo.", style: "drzost" },
  { id: "w94", text: "Exin Instagram o 2:00 v noci.", style: "drzost" },
  { id: "w95", text: "Spoločné Netflix konto po rozchode.", style: "drzost" },
  { id: "w96", text: "Mama, čo sa nevie nevmiešavať.", style: "drzost" },
];

export type JudgeId = "veducko" | "marcipan" | "lekarnik";

export interface JudgeDef {
  id: JudgeId;
  name: string;
  role: string;
  yesLines: readonly string[];
  noLines: readonly string[];
  goldLine: string;
}

export const ZVRATENE_JUDGES: readonly JudgeDef[] = [
  {
    id: "veducko",
    name: "Vedúcko",
    role: "Šéf poroty",
    yesLines: ["Toto dám na poradu!", "Prvýkrát dnes nezaspávam.", "Píšeme prémie, kolega."],
    noLines: ["To čo bolo za slabotu?", "Zajtra na koberček.", "Toto neprejde ani cez OTRS."],
    goldLine: "ZLATÝ BZUČIAK! Končíš zmenu, ideš do finále!",
  },
  {
    id: "marcipan",
    name: "Peter Marcipán",
    role: "TV Legenda",
    yesLines: ["Bravó, publikum šalie!", "To je čistý prime-time!", "Mlynská dolina tlieska!"],
    noLines: ["Toto vystrihneme z vysielania.", "Réžia, pustite reklamu!", "Bzučiak! Studené jak štúdio."],
    goldLine: "TRIKRÁT ÁNO A ZLATÝ BZUČIAK! Šou roka!",
  },
  {
    id: "lekarnik",
    name: "Lekárnik",
    role: "DR. MAX BET",
    yesLines: ["Na toto netreba ani predpis.", "Silnejší efekt než Jebalgin!", "Dávkovanie presne do žily."],
    noLines: ["Na taký vtip máme len Paralen.", "Slabá dávka, skúste silnejšie.", "Toto nezaberá, ďalší pacient."],
    goldLine: "ZLATÝ PREDPIS! Výdaj bez čakania!",
  },
];

/**
 * Formats a completed Black + White card joke so the UI can highlight the inserted punchline
 * directly inside the _____ blank, or cleanly below a question black card.
 */
export function formatCompletedJoke(
  black: ZvrateneBlackCard,
  white: ZvrateneWhiteCard,
): { before: string; inserted: string; after: string; isBlank: boolean } {
  const idx = black.text.indexOf("_____");
  if (idx >= 0) {
    const before = black.text.slice(0, idx);
    const after = black.text.slice(idx + 5);
    // Strip trailing period when slotted mid-sentence (or before punctuation)
    const clean = white.text.replace(/\.+$/, "");
    const inserted = before.trim().length > 0 && !/[.!?:"„]\s*$/.test(before)
      ? clean.charAt(0).toLowerCase() + clean.slice(1)
      : clean;
    return { before, inserted, after, isBlank: true };
  }
  return { before: black.text, inserted: white.text, after: "", isBlank: false };
}
