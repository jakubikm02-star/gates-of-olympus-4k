/** Texty tlačidiel, ktorými hráč zatvorí oznam manažéra. Dajú sa prepísať aj v Ovládači. */
export const MANAGER_CLOSE_LABELS: Readonly<Record<string, string>> = {
  magda: "Dobre Magda…",
  inkasak: "Dobre, Inkasák…",
  neplatic: "Dobre, neplatič…",
  myto: "Dobre, kontrolór…",
  zlodej: "Dobre, zlodej…",
  ozran: "Na zdravie…",
  krovinorez: "Dobre, Krovino…",
  general: "Rozkaz, generál…",
  pokutomat: "Dobre, Pokutomat…",
  kurier: "Dobre, kuriér…",
  uradnicka: "Dobre, pani úradníčka…",
  demon: "Dobre, démon…",
  prednosta: "Dobre, prednosta…",
  motorka: "Dobre, jazdec…",
  anjel: "Dobre, anjel…",
  separ: "Dobre, Separ…",
  cmpikerparker01: "Dobre, Piker…",
};

export const MANAGER_CLOSE_MAX = 32;

export function defaultManagerClose(id: string, name = ""): string {
  if (Object.prototype.hasOwnProperty.call(MANAGER_CLOSE_LABELS, id)) return MANAGER_CLOSE_LABELS[id]!;
  const short = name.trim().split(/\s+/)[0] || "manažér";
  return ("Dobre, " + short).slice(0, MANAGER_CLOSE_MAX - 1) + "…";
}

/** Hlášky pre pasívy vo Versus, ak manažér nemá vlastné hlášky z Ovládača. */
export const MANAGER_VERSUS_QUIPS: Readonly<Record<string, string>> = {
  inkasak: "Aj úroky z omeškania sú výhra.",
  neplatic: "Zapíš to súperovi na dlh.",
  myto: "Diaľničnú známku nikto nevidel. Platíš ty!",
  zlodej: "Paragón? Ten už mám vo vrecku.",
  ozran: "Ešte jeden poldecák a som v pohode.",
  krovinorez: "Krovinu som pokosil. Aj súpera.",
  general: "Schválené. Pečiatka ide rovno na cieľ.",
  pokutomat: "Pokuta vystavená. Blokádu si doplníš sám.",
  kurier: "Expresná zásielka. Podpíš sa dole.",
  uradnicka: "Vezmite si lístok. Toto je na zotavenie.",
  demon: "Svetlo zhaslo. Súper to schytal potme.",
  prednosta: "Podpísané, opečiatkované, zasiahnuté.",
  motorka: "Plný plyn, brzdy sú pre slabých.",
  anjel: "Posledná upomienka. Práve prišla.",
  separ: "Toto som ti oddelil od života.",
  cmpikerparker01: "Odťahovka je už na ceste!",
};
