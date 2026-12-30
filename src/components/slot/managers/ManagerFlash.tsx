import { VERSUS_T } from "@/lib/slot/versus-timing";
/**
 * MANAŽÉRI · záblesk zásahu (Martin 25. 12. 2026: „Nie take okno. Ked zaberie manazer nech tam je iba
 * záblesk v ovplyvnené časti hry“). Namiesto okna s portrétom sa pri zásahu krátko rozžiari iba tá časť
 * skutočnej hernej obrazovky, ktorú manažér ovplyvnil. Keď manažér nezaberie, nič sa neukáže.
 * Iba náhľad (?managers_preview=1), do živej hry nie je zapojené.
 */
import { useEffect, useLayoutEffect, useState } from "react";

export type FlashRole = "peniaze" | "kontraband" | "pro_zber" | "tikety" | "bonusy" | "versus" | "zasah";

export interface FlashBox {
  x: number;
  y: number;
  w: number;
  h: number;
  part: string;
}

export const FLASH_MS = 1000;
export const FLASH_REDUCED_MS = 900;

const visible = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || cs.display === "none") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  return true;
};

function all(sel: string): HTMLElement[] {
  return [...document.querySelectorAll(sel)].filter(visible);
}

function first(sels: string[]): HTMLElement[] {
  for (const s of sels) {
    const els = all(s);
    if (els.length) return els;
  }
  return [];
}

function byText(sel: string, re: RegExp): HTMLElement[] {
  return [...document.querySelectorAll(sel)].filter((el) => re.test((el.textContent ?? "").trim())).filter(visible);
}

export function normalizeRole(role: string): FlashRole {
  if (role === "pro" || role === "pro_zber") return "pro_zber";
  if (role === "kontraband" || role === "tikety" || role === "bonusy" || role === "versus" || role === "zasah") return role;
  return "peniaze";
}

/**
 * Ktorý versus manažér mení čo: Motorka smrti má väčší bonus na HP, Anjel exekúcie na Damage.
 * Obe postavy majú obe percentá, záblesk ide na tú hodnotu, ktorú postava posilňuje viac.
 */
export function versusFocus(character: string): "hp" | "damage" {
  return character === "anjel" ? "damage" : "hp";
}

/** Prvky herného UI, na ktorých má záblesk svietiť. */
export function flashTargets(role: FlashRole, character: string): { els: HTMLElement[]; part: string } {
  if (/^cm[a-z0-9]{8,16}$/.test(character) && role === "bonusy") return { els: first([".pk-pin.is-cm-saved"]), part: "kontrola-odtah" };
  switch (role) {
    case "peniaze":
      return { els: first([".win-stack", ".win-line"]), part: "penazna-vyhra" };
    case "kontraband": {
      if (character === "magda") return { els: first([".cell.is-magda-good", ".reel-window"]), part: "plechovka" };
      // Miesto dropu kontrabandu: spodný rám / polička pod valcami (kr-shelf), kde sa kontraband ukladá.
      const shelf = first([".kr .kr-shelf"]);
      if (shelf.length) return { els: shelf, part: "drop-kontrabandu" };
      return { els: first(["[data-deck-trunk]"]), part: "drop-kontrabandu" };
    }
    case "pro_zber": {
      // Postup na PRO: vysúvací PRO míľnik pri kufri, inak ikona kufra Zostava, pri ktorej sa PRO postup ukazuje.
      const pms = first([".pms"]);
      if (pms.length) return { els: pms, part: "pro-postup" };
      return { els: first(["[data-deck-trunk]"]), part: "pro-postup" };
    }
    case "tikety": {
      // Krok tiketu: aktívna karta tiketu, inak priebeh tiketu na poličke, inak tlačidlo TIKETY.
      const job = first([".board-job.has-job"]);
      if (job.length) return { els: job, part: "krok-tiketu" };
      const shelf = first([".kr.has-ticket .kr-shelf"]);
      if (shelf.length) return { els: shelf, part: "krok-tiketu" };
      return { els: byText("button", /^TIKETY$/), part: "krok-tiketu" };
    }
    case "bonusy": {
      const fs = first([".fs-hero"]);
      if (fs.length) return { els: fs, part: "bonus" };
      return { els: first([".pity-bar", ".buy"]), part: "bonus" };
    }
    case "zasah": {
      const pins = first([".chase-pins.is-fs", ".chase-fs"]);
      if (pins.length) return { els: pins, part: "zasah-fs" };
      return { els: first([".hack-window.is-fs"]), part: "zasah-fs" };
    }
    case "versus": {
      const focus = versusFocus(character);
      if (focus === "hp") {
        const hp = all(".duel-hp-track, .duel-hp-bar, .duel-hp-preview");
        if (hp.length) return { els: hp, part: "versus-hp" };
      } else {
        const dmg = all(".duel-meters, .duel-dmg");
        if (dmg.length) return { els: dmg, part: "versus-damage" };
      }
      const duel = first([".duel-bar", ".duel-seats"]);
      if (duel.length) return { els: duel, part: "versus-" + focus };
      return { els: byText("button", /^VERSUS/), part: "versus-" + focus };
    }
  }
}

function toBox(el: HTMLElement, part: string, role: FlashRole): FlashBox {
  const r = el.getBoundingClientRect();
  // Tenké lišty (polička má pár px) dostanú vyšší záblesk, aby bol viditeľný.
  const minH = role === "kontraband" || role === "tikety" ? 26 : 18;
  const padX = 6;
  const padY = Math.max(4, (minH - r.height) / 2);
  return {
    x: Math.max(0, r.left - padX),
    y: Math.max(0, r.top - padY),
    w: r.width + padX * 2,
    h: r.height + padY * 2,
    part,
  };
}

export function ManagerFlash({
  versus = false,
  role,
  character,
  reduced,
  onDone,
  onBoxes,
}: {
  role: FlashRole;
  character: string;
  reduced: boolean;
  versus?: boolean;
  onDone: () => void;
  onBoxes?: (boxes: FlashBox[]) => void;
}) {
  const [boxes, setBoxes] = useState<FlashBox[]>([]);

  useLayoutEffect(() => {
    const { els, part } = flashTargets(role, character);
    const next = els.map((el) => toBox(el, part, role));
    setBoxes(next);
    onBoxes?.(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, character]);

  useEffect(() => {
    const t = window.setTimeout(onDone, versus ? VERSUS_T.managerFlash : reduced ? FLASH_REDUCED_MS : FLASH_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  return (
    <div className="mgr-flash-layer" aria-hidden="true" data-role={role} data-reduced={reduced ? "1" : "0"}>
      {boxes.map((b, i) => (
        <span
          key={i}
          className={"mgr-flash" + (reduced ? " is-reduced" : "")}
          data-part={b.part}
          style={{ left: b.x, top: b.y, width: b.w, height: b.h, ...(versus && !reduced ? { animationDuration: VERSUS_T.managerFlash + "ms" } : {}) }}
        />
      ))}
    </div>
  );
}
