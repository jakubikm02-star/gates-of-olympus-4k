/**
 * Player-facing update log. Nastavenia → Zmeny show the whole history.
 *
 * PRAVIDLO DO BUDÚCNA: každý nový záznam má mať čas `at` (YYYY-MM-DDTHH:MM, Europe/Bratislava),
 * krátku vetu `short` (čo sa zmenilo, jedna zmena na riadok) a pôvodný text `text`.
 * Záznamy sa zlučujú do aktualizácií po 8 hodinách: nová aktualizácia vznikne, len ak od začiatku
 * predchádzajúcej ubehlo aspoň 8 hodín; zmeny vnútri tých 8 hodín patria do tej istej aktualizácie.
 * Nový záznam patrí na začiatok poľa. Záznam bez `at` sa zaradí podľa dňa `day`.
 */

export interface ChangeNote {
  /** YYYY-MM-DD, Europe/Bratislava. */
  day: string;
  /** YYYY-MM-DDTHH:MM, Europe/Bratislava. Chýba len pri starých záznamoch, kde sa čas nedá určiť. */
  at?: string;
  /** Krátky zoznam zmien, jedna zmena na riadok. */
  short: readonly string[];
  /** Pôvodný podrobný text, dostupný po rozkliknutí. */
  text: string;
}

export const CHANGELOG: readonly ChangeNote[] = [
  {

    day: "2026-12-31",

    at: "2026-12-31T13:35",

    short: ["Nová anime POV scéna pokuty v KONTROLE: PAAS kontrolór rozbije okno vodiča a podá pokutu."],

    text: "KONTROLA: rozbaľovanie pokuty nahradila anime scéna z pohľadu vodiča v aute (pohľad cez ľavé okno vodiča). PAAS kontrolór pristúpi, prerazí pokutou okno, sklo sa roztriešti a vo finálnej polohe podá čitateľnú pokutu s výškou odmeny. Scénu možno preskočiť ťuknutím, rešpektuje znížený pohyb a má vlastné zvukové sloty pre úder aj roztrieštenie skla.",

  },
  { day: "2026-12-31", at: "2026-12-31T13:27", short: ["Upravený detail manažéra: karta vypĺňa celý rám."], text: "MANAŽÉRI: v detaile manažéra sa rám prispôsobí obrázku karty alebo portrétu, takže nad kartou už nezostáva prázdne miesto. Karta, názov a popis sú vyvážene rozložené na mobile, tablete aj počítači. Označenie zamknutého manažéra je teraz pri texte a nezakrýva kartu." },
  {
    day: "2026-12-31",
    at: "2026-12-31T13:20",
    short: ["Opravené anime okno pri kritickom zásahu a brutal hite vo Versus."],
    text: "VERSUS MASKOT: anime okno (cut-in) sa pri tvojom kritickom zásahu a brutal hite znova zobrazí. Hra zle určovala, kto zasiahol, a preto tvoje zásahy brala ako zásahy súpera. Kritický zásah a posledný dych teraz ukážu anime okno aj vtedy, keď spin čakal vo fronte ťahov.",
  },
