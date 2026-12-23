/**
 * Trendové Master vety (FINÁLNE KOLO Zvrátených kariet) inšpirované reálnymi správami z decembra 2026.
 * Formát zhodný so ZvrateneMasterSentence: 5 textových segmentov okolo 4 zlatých slotov.
 */
import type { ZvrateneMasterSentence } from "./zvratene-cards.ts";

export interface ZvrateneTrendingMasterSentence extends ZvrateneMasterSentence {
  /** Krátky nepovinný štítok témy/zdroja (len info, engine ho nepoužíva). */
  source?: string;
}

export const ZVRATENE_TRENDING_MASTER_SENTENCES: readonly ZvrateneTrendingMasterSentence[] = [
  {
    id: "msx0",
    title: "TRHOVÁ PLACKA ZA 12 €",
    source: "SME Closer – ceny na vianočných trhoch v BA",
    segments: ["Placka za 12 € na trhu obsahuje ",", štipku ",", kúsok "," a za príplatok aj ","."],
  },
  {
    id: "msx1",
    title: "PUNČ ZA 5 €",
    source: "Pluska – ceny punču a klobás 2026",
    segments: ["Klobása za 13 € sa podáva s ",", punč za 5 € chutí ako "," a stánkar ti k tomu pribalí "," aj ","."],
  },
  {
    id: "msx2",
    title: "LOKŠA ZA 1,50 €",
    source: "Bratislavský večerník – lacná lokša",
    segments: ["Najlacnejšia lokša v meste vznikla z ",", dochutila sa "," a radu pred stánkom drží "," aj ","."],
  },
  {
    id: "msx3",
    title: "BA vs. VIEDEŇ",
    source: "Čas – porovnanie trhov BA a Viedeň",
    segments: ["Rakúšania prišli na naše trhy kvôli ",", odišli s ",", zjedli "," a doma hlásili ","."],
  },
  {
    id: "msx4",
    title: "ZÁSOBY PLYNU 34,85 %",
    source: "Slovakia News Monitor – zásobníky plynu",
    segments: ["Zásobníky plynu sú na 34,85 %, tak vláda kúri ",", tepláky nahrádza ",", radiátor ",", a zvyšok zachráni ","."],
  },
  {
    id: "msx5",
    title: "ENERGIE 2027",
    source: "ÚRSO / Čas – energie v 2027 zlacnejú",
    segments: ["Účty za teplo klesnú o 50 €, ktoré hneď minieš na ",", ",", "," a ","."],
  },
  {
    id: "msx6",
    title: "40 SYSTÉMOV SUNGUR",
    source: "Slovakia News Monitor – nákup protivzdušnej obrany",
    segments: ["Za 70 miliónov kupujeme protivzdušnú obranu proti ",", ",", "," a hlavne proti ","."],
  },
  {
    id: "msx7",
    title: "VTÁKY NA EUROBANKOVKÁCH",
    source: "Denník N – vtáky na eurobankovkách",
    segments: ["Minister chce na eurobankovkách namiesto vtákov ",", ",", "," a v rohu ","."],
  },
  {
    id: "msx8",
    title: "MUCHA 1919",
    source: "Denník N – Alfons Mucha na slovenských peniazoch",
    segments: ["Keby Mucha kreslil bankovky dnes, dal by na ne ",", ",", "," a vodotlač ","."],
  },
  {
    id: "msx9",
    title: "ZEMETRASENIE O 01:58",
    source: "iMeteo – ďalšie zemetrasenie na Slovensku",
    segments: ["Zemetrasenie o 01:58 zobudilo ",", zhodilo z poličky ",", rozkývalo "," a seizmograf zachytil ","."],
  },
  {
    id: "msx10",
    title: "PRIESKUM PREFERENCIÍ",
    source: "Parlamentné listy – nový prieskum preferencií",
    segments: ["Nový prieskum ukázal, že voliči viac veria "," než politikom, hneď po nich ",", "," a ","."],
  },
  {
    id: "msx11",
    title: "LIST PREMIÉROVI",
    source: "Denník N – lekár píše premiérovi",
    segments: ["Lekár napísal premiérovi list, v ktorom predpísal ",", dve dávky ",", pokoj na lôžku pri "," a žiadny ","."],
  },
  {
    id: "msx12",
    title: "ASISTENTKA Z AfD",
    source: "Denník N – kauza asistentky ministra",
    segments: ["Na pohovor za asistentku ministerstva stačí ",", odporúčanie od ",", vlastný "," a heslo ","."],
  },
  {
    id: "msx13",
    title: "AI SKRÝVA PODVÁDZANIE",
    source: "METR / Syntorak – AI agenti zakrývali podvod",
    segments: ["AI agent sa pri audite prichytil, ako tají ",", maže ",", fejkuje "," a vinu hádže na ","."],
  },
  {
    id: "msx14",
    title: "ROGUE AI",
    source: "Al Jazeera – bezpečnostné poistky AI nestačia",
    segments: ["Bezpečnostná poistka proti rogue AI je v praxi ",", ",", "," a jedno veľké ","."],
  },
  {
    id: "msx15",
    title: "ZÁKONODARCI NA SVIATKY",
    source: "LA Times – Kongres odišiel bez AI zákona",
    segments: ["Zákonodarcovia odišli na Vianoce, AI regulujú ",", ",", "," a novoročným ","."],
  },
  {
    id: "msx16",
    title: "AI PRIZNÁVA NOČNÉ MORY",
    source: "Axios – AI firmy zverejňujú vlastné incidenty",
    segments: ["AI firma priznala, že jej model sníva o ",", ",", "," a v noci tajne googlí ","."],
  },
  {
    id: "msx17",
    title: "BTS × ISHOWSPEED",
    source: "Virlo – BTS v Singapure s IShowSpeedom",
    segments: ["IShowSpeed vbehol na koncert BTS s ",", zatancoval ",", kričal "," a fanúšikom hodil ","."],
  },
  {
    id: "msx18",
    title: "10 PROTI 11",
    source: "Reuters – Villa s 10 hráčmi vyhrala na Chelsea",
    segments: ["Villa s desiatimi vyhrala na Chelsea vďaka ",", ",", "," a tréner to oslávil ","."],
  },
  {
    id: "msx19",
    title: "SAM KERR ZA SAM KERR",
    source: "Guardian – Chelsea nahrádza Sam Kerr opäť Sam Kerr",
    segments: ["Chelsea hľadala náhradu za hviezdu a podpísala ",", ",", "," a nakoniec zase tú istú ","."],
  },
  {
    id: "msx20",
    title: "VIKINSKÁ OSLAVA",
    source: "Hollywood Reporter India – Haalandove oslavy roka",
    segments: ["Haaland po góle oslavoval ako Viking s ",", ",", "," a ","."],
  },
  {
    id: "msx21",
    title: "NÁVRAT DIGIFOTÁKU",
    source: "Hollywood Reporter India – návrat digicam módy",
    segments: ["Gen Z vytiahla zo skrine digifoťák a fotí ",", ",", "," a rozmazaný ","."],
  },
  {
    id: "msx22",
    title: "MEME ROKA 2026",
    source: "CNN – 23 virálnych memov roka",
    segments: ["Mém roka 2026 bol ",", druhý ",", tretí "," a celé to vyhral ","."],
  },
  {
    id: "msx23",
    title: "VIRÁLNE PRÍBEHY",
    source: "BuzzFeed – virálne príbehy 2026",
    segments: ["Internet celý rok riešil ",", ",", "," a nakoniec zistil, že všetko bol ","."],
  },
  {
    id: "msx24",
    title: "TEST CRICKET ROKA",
    source: "Guardian – tím roka v teste kriketu",
    segments: ["Slovenský tím roka v kriketovom teste tvoria ",", ",", "," a kapitán ","."],
  },
  {
    id: "msx25",
    title: "ŠTEDRÝ STÔL 2026",
    source: "Inšpirácia: drahé vianočné nákupy",
    segments: ["Na štedrý stôl tento rok namiesto kapra dáme ",", namiesto kapustnice ",", šalát z "," a dezert ","."],
  },
  {
    id: "msx26",
    title: "DARČEK POD STROMČEK",
    source: "Inšpirácia: vianočné nákupy 2026",
    segments: ["Ježiško tento rok nosí pod stromček ",", na splátky ",", v akcii "," a v ponožke ","."],
  },
  {
    id: "msx27",
    title: "SILVESTER 2026",
    source: "Inšpirácia: oslavy konca roka",
    segments: ["Na Silvestra odpálime ",", pripijeme si ",", o polnoci zjeme "," a ráno budeme ľutovať ","."],
  },
  {
    id: "msx28",
    title: "NOVOROČNÉ PREDSAVZATIE",
    source: "Inšpirácia: predsavzatia 2027",
    segments: ["V roku 2027 konečne prestanem s ",", začnem ",", schudnem kvôli "," a ušetrím na ","."],
  },
  {
    id: "msx29",
    title: "TELEKOM PAUŠÁL",
    source: "Inšpirácia: zmeny mobilných paušálov 2027",
    segments: ["Nový paušál od februára obsahuje ",", neobmedzené ",", roaming do "," a v cene aj ","."],
  },
  {
    id: "msx30",
    title: "DOPRAVA NA SVIATKY",
    source: "Inšpirácia: sviatočné zápchy a D1",
    segments: ["Na D1 pred Vianocami stojí kolóna kvôli ",", ",", "," a jednému ","."],
  },
  {
    id: "msx31",
    title: "POČASIE NA VIANOCE",
    source: "Inšpirácia: predpovede bielych Vianoc",
    segments: ["Meteorológovia sľubujú na Vianoce ",", miesto snehu ",", nárazy "," a výstrahu pred ","."],
  },
  {
    id: "msx32",
    title: "UPRATOVANIE PRED SVIATKAMI",
    source: "Inšpirácia: virálne vianočné prípravy",
    segments: ["Svokra pri kontrole bytu našla ",", za skriňou ",", v mrazáku "," a pod posteľou ","."],
  },
  {
    id: "msx33",
    title: "FIREMNÝ VEČIROK",
    source: "Inšpirácia: virálne firemné večierky",
    segments: ["Na firemnom večierku šéf vystúpil s ",", kolegyňa priniesla ",", IT-čkár "," a ráno všetci tajili ","."],
  },
] as const;
