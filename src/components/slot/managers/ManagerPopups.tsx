import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { clearManagerPopups, closeManagerPopup, enqueueManagerPopup, enqueueVersusManagerPopup, useManagerPopups, type ManagerPopup } from "@/lib/slot/manager-popups";
import { defaultManagerClose, MANAGER_VERSUS_QUIPS } from "@/lib/slot/manager-close";
import { CUSTOM_NOTICE_EVENT, CUSTOM_PICK_NOTICE_EVENT, type CustomNotice } from "@/lib/slot/custom-managers-live";
import { MAGDA_NAME, MAGDA_POPUP_EVENT } from "@/lib/slot/magda";
import { MANAGER_FLASH_EVENT } from "@/lib/slot/manager-live";
import { activeManagers, loadManagers, managerCharacter, managerRankOf } from "@/lib/slot/managers";
import { customArt, customOf, customVersus, pickQuip } from "@/lib/slot/custom-managers";
import { versusPassiveFor } from "@/lib/slot/versus-managers";
import { onGameConfig, type GameConfig } from "@/lib/slot/game-config";
import { CustomNoticeView } from "./CustomNoticeView";
import { TAX_BOARD } from "@/lib/slot/tax-board";
import "./manager-popups.css";

export const MANAGER_CENTER_MS = 4000;
export const MANAGER_TOTAL_MS = 20000;
const MOVE_MS = 650;

export interface Box { x: number; y: number; w: number; h: number }
type Edges = { l: number; t: number; r: number; b: number };

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  for (let p: HTMLElement | null = el; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
  }
  return true;
}
const edges = (el: Element): Edges => {
  const r = el.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
};
const same = (a: Box | null, b: Box | null) =>
  !!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

/** Daňová tabuľa sa zobrazuje len počas daňového obdobia. Inak platí miesto, kde by stála. */
function reservedTax(stage: HTMLElement): Edges | null {
  if (stage.classList.contains("is-land")) {
    const p = stage.querySelector(".head-rank");
    if (!visible(p)) return null;
    const r = p.getBoundingClientRect();
    const side = stage.querySelector(".side-left");
    const gap = side ? side.getBoundingClientRect().top - r.bottom - 8 : 60;
    const h = Math.round(Math.max(34, Math.min(96, gap, (r.width - 6) / TAX_BOARD.aspect)));
    const w = h * TAX_BOARD.aspect;
    const cx = (r.left + r.right) / 2;
    return { l: cx - w / 2, r: cx + w / 2, t: r.bottom + 4, b: r.bottom + 4 + h };
  }
  if (stage.classList.contains("shell-pc") && !stage.classList.contains("is-pc-compact")) {
    const p = stage.querySelector(".table");
    if (!visible(p)) return null;
    const r = p.getBoundingClientRect();
    const w = Math.min(176, window.innerWidth * 0.16);
    return { l: r.right - 8 - w, r: r.right - 8, t: r.top + 53, b: r.top + 53 + w * 0.546 };
  }
  const p = stage.querySelector(".arena");
  if (!visible(p)) return null;
  const r = p.getBoundingClientRect();
  const w = Math.min(r.width - 142, 420);
  const h = stage.classList.contains("fold-inner") && stage.classList.contains("is-pc-compact") ? 44 : 46;
  return w > 0 ? { l: r.right - w, r: r.right, t: r.top - 4 - h, b: r.top - 4 } : null;
}

export function managerDockBox(): Box {
  const vw = window.innerWidth, vh = window.innerHeight;
  const stage = [...document.querySelectorAll<HTMLElement>(".stage")].find(visible) ?? null;
  const parts: Edges[] = [];
  if (stage) {
    const jp = [...stage.querySelectorAll(".jp-stack")].find(visible);
    if (jp) {
      const children = [...jp.children].filter((c) => visible(c) && Number(getComputedStyle(c).opacity) > 0);
      // .jp-stack môže siahať cez celú hlavičku; počítajú sa samotné poty.
      for (const c of children) parts.push(edges(c));
      if (!children.length) parts.push(edges(jp));
    }
    const taxes = [...stage.querySelectorAll(".tax-board")].filter(visible);
    if (taxes.length) {
      for (const t of taxes) {
        // Vstupná animácia posúva tabuľu; použi konečnú polohu podľa odsadenia.
        const r = edges(t);
        const cs = getComputedStyle(t);
        if (cs.transform && cs.transform !== "none") {
          try {
            const m = new DOMMatrixReadOnly(cs.transform);
            r.t -= m.m42; r.b -= m.m42;
          } catch { /* poloha podľa aktuálneho rámčeka */ }
        }
        if (r.t < vh / 2) parts.push(r);
      }
    } else {
      const reserved = reservedTax(stage);
      if (reserved && reserved.t < vh / 2) parts.push(reserved);
    }
  }
  let l: number, t: number, r: number, b: number;
  if (parts.length) {
    l = Math.min(...parts.map((p) => p.l));
    t = Math.min(...parts.map((p) => p.t));
    r = Math.max(...parts.map((p) => p.r));
    b = Math.max(...parts.map((p) => p.b));
    // Krajné okraje kontajnera jackpotov dopĺňajú vnútorné odsadenie, nie celú šírku hlavičky.
    const jp = stage && [...stage.querySelectorAll(".jp-stack")].find(visible);
    if (jp) {
      const j = jp.getBoundingClientRect();
      t = Math.min(t, j.top);
      b = Math.max(b, j.bottom);
      l = Math.min(l, Math.max(j.left, l - 6));
      r = Math.max(r, Math.min(j.right, r + 6));
    }
  } else {
    {
      const w = Math.min(420, vw - 16);
      l = (vw - w) / 2; r = l + w; t = 4; b = Math.min(104, vh * 0.25);
    }
  }
  l = Math.max(2, Math.floor(l));
  t = Math.max(2, Math.floor(t));
  r = Math.min(vw - 2, Math.ceil(r));
  b = Math.min(vh - 2, Math.ceil(b));

  const protectedEls = [...document.querySelectorAll(".reel-frame, .reel-window, .spin-btn")].filter(visible);
  for (const el of protectedEls) {
    const p = el.getBoundingClientRect();
    if (l >= p.right || r <= p.left || t >= p.bottom || b <= p.top) continue;
    // Vyber rez, ktorý nechá najväčšiu časť oznamu a nezakryje valce ani točenie.
    const candidates: Edges[] = [
      { l, t, r, b: Math.floor(p.top - 3) },
      { l: Math.ceil(p.right + 3), t, r, b },
      { l, t, r: Math.floor(p.left - 3), b },
    ].filter((x) => x.r - x.l >= 1 && x.b - x.t >= 1);
    // Jackpoty majú zostať celé zakryté; ak bočný rez odkryje pot, odrež spodok.
    const jackpots = stage ? [...stage.querySelectorAll(".jp-stack .jp-row")].filter(visible).map(edges) : [];
    const preserving = candidates.filter((x) => jackpots.every((j) => x.l <= Math.max(j.l, l) + 1 && x.r >= Math.min(j.r, r) - 1));
    if (preserving.length) candidates.splice(0, candidates.length, ...preserving);
    candidates.sort((x, y) => (y.r - y.l) * (y.b - y.t) - (x.r - x.l) * (x.b - x.t));
    const best = candidates[0];
    if (best) ({ l, t, r, b } = best);
  }
  return { x: l, y: t, w: Math.max(1, r - l), h: Math.max(1, b - t) };
}

/** Ak spoločný obdĺžnik zasahuje do valcov, zvyšok daňovej tabule zakryje nadväzujúca časť. */
function managerTaxExtension(box: Box): Box | null {
  const stage = [...document.querySelectorAll<HTMLElement>(".stage")].find(visible);
  if (!stage) return null;
  const bottom = box.y + box.h;
  const taxes = [...stage.querySelectorAll(".tax-board")].filter(visible).map(edges)
    .filter((x) => x.t < window.innerHeight / 2 && x.b > bottom + 2 && x.l < box.x + box.w && x.r > box.x);
  if (!taxes.length) return null;
  let l = Math.max(box.x, Math.floor(Math.min(...taxes.map((x) => x.l))));
  let r = Math.min(box.x + box.w, Math.ceil(Math.max(...taxes.map((x) => x.r))));
  let b = Math.min(window.innerHeight - 2, Math.ceil(Math.max(...taxes.map((x) => x.b))));
  const t = bottom - 14;
  for (const el of [...document.querySelectorAll(".reel-frame, .reel-window, .spin-btn")].filter(visible)) {
    const p = el.getBoundingClientRect();
    if (l >= p.right || r <= p.left || t >= p.bottom || b <= p.top) continue;
    if (p.right < r) l = Math.max(l, Math.ceil(p.right + 3));
    else b = Math.min(b, Math.floor(p.top - 3));
  }
  if (r - l < 20 || b <= bottom + 12) return null;
  return { x: l, y: t, w: r - l, h: b - t };
}

function Face({ n }: { n: ManagerPopup }) {
  const [failed, setFailed] = useState(0);
  const src = failed === 0 ? n.face : failed === 1 ? n.fallbackFace : "";
  if (!src) return <span className="mgrp-face mgrp-face-empty" aria-hidden="true">{n.name.slice(0, 1)}</span>;
  const card = /^\/managers\/.+-t\d\.webp$/.test(src);
  return <span className={"mgrp-face" + (card ? " is-card" : "")} aria-hidden="true"><img src={src} alt="" draggable={false} onError={() => setFailed((f) => f + 1)} /></span>;
}

function Change({ n }: { n: ManagerPopup }) {
  return <span className="mgrp-change">{n.from ? <><s>{n.from}</s> <span aria-hidden="true">→</span> </> : null}<strong>{n.to}</strong></span>;
}

function Popup({ n, waiting }: { n: ManagerPopup; waiting: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLElement>(null);
  const [docked, setDocked] = useState(false);
  const [placed, setPlaced] = useState<{ box: Box; docked: boolean } | null>(null);
  const box = placed?.box ?? null;
  const [extension, setExtension] = useState<Box | null>(null);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [cfg, setCfg] = useState<GameConfig | null>(null);
  const start = useRef(0);
  const previous = useRef<Box | null>(null);
  const wasDocked = useRef(false);
  const motion = useRef<Animation | null>(null);

  useEffect(() => {
    const off = onGameConfig(setCfg);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => {
      setReduced(mq.matches);
      if (mq.matches) { motion.current?.cancel(); motion.current = null; }
    };
    mq.addEventListener("change", change);
    start.current = performance.now();
    const a = window.setTimeout(() => setDocked(true), MANAGER_CENTER_MS);
    const b = window.setTimeout(() => closeManagerPopup(n.key), MANAGER_TOTAL_MS);
    return () => {
      off();
      mq.removeEventListener("change", change);
      clearTimeout(a); clearTimeout(b);
    };
  }, [n.key]);

  useEffect(() => {
    const el = timerRef.current;
    if (!el) return;
    const elapsed = start.current ? performance.now() - start.current : 0;
    const anim = el.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: MANAGER_TOTAL_MS, fill: "both", easing: "linear" });
    anim.currentTime = elapsed;
    return () => anim.cancel();
  }, [docked, n.key]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      let next: Box;
      if (docked) next = managerDockBox();
      else {
        const content = el.querySelector<HTMLElement>(".mgrp-center");
        if (!content) return;
        const w = Math.min(content.offsetWidth, window.innerWidth - 16);
        const h = Math.min(content.offsetHeight, window.innerHeight - 16);
        next = { x: Math.round((window.innerWidth - w) / 2), y: Math.round((window.innerHeight - h) / 2), w, h };
      }
      setPlaced((old) => old && old.docked === docked && same(old.box, next) ? old : { box: next, docked });
      const ext = docked ? managerTaxExtension(next) : null;
      setExtension((old) => (!old && !ext) || same(old, ext) ? old : ext);
    };
    if (docked && !wasDocked.current) {
      const r = el.getBoundingClientRect();
      previous.current = { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    wasDocked.current = docked;
    update();
    const tick = window.setInterval(update, 250);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    const ro = new ResizeObserver(update);
    const content = el.querySelector(".mgrp-center");
    if (content) ro.observe(content);
    return () => {
      clearInterval(tick);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      ro.disconnect();
    };
  }, [docked]);

  useLayoutEffect(() => {
    if (!docked || !box || !placed?.docked || !previous.current) return;
    const from = previous.current;
    previous.current = null;
    const el = ref.current;
    if (!el || reduced) return;
    const css = (b: Box) => ({ left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
    motion.current?.cancel();
    motion.current = el.animate([css(from), css(box)], { duration: MOVE_MS, easing: "cubic-bezier(.22,.78,.25,1)" });
  }, [docked, box, placed?.docked, reduced]);

  // Hláška z Ovládača sa prispôsobí konečnej veľkosti okna nad jackpotmi.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !docked || !box || !placed?.docked) return;
    const dock = el.querySelector<HTMLElement>(".mgrp-dock");
    const q = el.querySelector<HTMLElement>(".mgrp-dock-text q");
    if (!dock || !q) return;
    const wideLayout = el.classList.contains("is-wide");
    const overflow = () => {
      const p = dock.getBoundingClientRect();
      const close = dock.querySelector(".mgrp-close");
      const head = dock.querySelector(".mgrp-head");
      if (!close || !head) return false;
      const range = document.createRange();
      range.selectNodeContents(q);
      const qr = range.getBoundingClientRect();
      const cr = close.getBoundingClientRect(), hr = head.getBoundingClientRect();
      if (hr.top < p.top + 1 || qr.bottom > p.bottom - 2 || cr.bottom > p.bottom - 1) return true;
      if (!wideLayout && qr.bottom > cr.top + 1) return true;
      const text = dock.querySelector<HTMLElement>(".mgrp-dock-text");
      if (wideLayout && text) {
        const tr = text.getBoundingClientRect();
        if (qr.bottom > tr.bottom + 3 || qr.top < tr.top - 2) return true;
      }
      return false;
    };
    // Meraj pri konečnom rozmere a animáciu potom vráť na rovnaké miesto.
    const anim = motion.current;
    const running = !!anim && (anim.playState === "running" || anim.pending);
    const time = running ? anim!.currentTime : null;
    const run = (minimum: number) => {
      q.style.fontSize = "";
      let size = !wideLayout && box.h >= 125 ? 13 : parseFloat(getComputedStyle(q).fontSize);
      q.style.fontSize = size + "px";
      while (size > minimum && overflow()) {
        size = Math.max(minimum, size - 0.5);
        q.style.fontSize = size + "px";
      }
      return !overflow();
    };
    try {
      if (running) anim!.currentTime = MOVE_MS;
      dock.removeAttribute("data-compact");
      if (!run(wideLayout ? 9.5 : 11) && !wideLayout) {
        dock.setAttribute("data-compact", "1");
        run(9.5);
      }
    } finally {
      if (running && anim) {
        if (anim.playState === "finished") {
          anim.currentTime = time;
          anim.play();
        } else anim.currentTime = time;
      }
    }
  }, [docked, box, placed?.docked, n]);

  // Pri otočení obrazovky počas presunu ukonči starú animáciu.
  useEffect(() => {
    const stop = () => { motion.current?.cancel(); motion.current = null; };
    window.addEventListener("resize", stop);
    return () => window.removeEventListener("resize", stop);
  }, []);
  useEffect(() => () => { motion.current?.cancel(); }, []);

  const label = cfg?.managerClose?.[n.id]?.trim() || defaultManagerClose(n.id, n.name);
  const style: CSSProperties = box
    ? { left: box.x, top: box.y, width: box.w, height: box.h }
    : { left: 0, top: 0, width: "max-content", visibility: "hidden" };

  const wide = !!box && box.w >= 420;
  return (
    <>
      {docked && extension ? (
      <div className="mgrp-extension" aria-hidden="true" data-tpl={n.template ?? "spektrum"} data-reduced={reduced ? "1" : "0"}
        style={{ left: extension.x, top: extension.y, width: extension.w, height: extension.h }} />
      ) : null}
    <div ref={ref} className={"mgrp " + (docked ? "is-docked" : "is-center") + (wide ? " is-wide" : "") + (box && box.h < 112 ? " is-short" : "")}
      style={style} data-kind={n.kind} data-tpl={n.template ?? "spektrum"} data-manager={n.id} data-reduced={reduced ? "1" : "0"}>
      {!docked ? (
        <div className="mgrp-center">
          {n.kind === "magda" ? (
            <div className="mgrp-magda" role="status" aria-live="polite">
              <Face n={n} />
              <div className="mgrp-magda-body">
                <em>▲ {n.title}</em>
                <Change n={n} />
                {n.quip ? <small>„{n.quip}“</small> : null}
                {n.explain ? <small className="mgrp-explain">{n.explain}</small> : null}
              </div>
            </div>
          ) : (
            <CustomNoticeView n={{ face: n.face ?? "", title: n.title, from: n.from, to: n.to, quip: n.quip, icon: n.icon, template: n.template ?? "peniaze" }} />
          )}
          {waiting > 0 ? <span className="mgrp-queue is-center-queue" aria-label={"Ďalšie oznamy: " + waiting}>+{waiting}</span> : null}
        </div>
      ) : (
        <div className="mgrp-dock">
          <Face n={n} />
          <div className="mgrp-dock-text" title={[n.title, n.from ? n.from + " → " + n.to : n.to, n.quip, n.explain].filter(Boolean).join("\n")}>
            <div className="mgrp-head"><em>{n.name}</em>{waiting > 0 ? <span className="mgrp-queue" aria-label={"Ďalšie oznamy: " + waiting}>+{waiting}</span> : null}</div>
            <Change n={n} />
            {n.quip ? <q>{n.quip}</q> : null}
          </div>
          <button type="button" className="mgrp-close"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); }}
            onClick={(e) => { e.stopPropagation(); closeManagerPopup(n.key); }}>
            {label}
          </button>
        </div>
      )}
      <span className="mgrp-timer" aria-hidden="true"><i ref={timerRef} /></span>
    </div>
    </>

  );
}

function currentMode(): string | null {
  const stage = document.querySelector<HTMLElement>(".stage");
  if (!stage) return null;
  return document.querySelector(".bs-modes") ? "boot" : stage.dataset.versus === "1" ? "versus" : "base";
}

export function ManagerPopupHost() {
  const queue = useManagerPopups();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    let mode = currentMode();
    const syncMode = () => {
      const next = currentMode();
      if (!next) return;
      if (mode && mode !== next) clearManagerPopups();
      mode = next;
    };
    const custom = (e: Event) => {
      const n = (e as CustomEvent<CustomNotice>).detail;
      if (!n) return;
      syncMode();
      enqueueManagerPopup({
        id: n.id ?? n.title, name: n.name ?? n.title, kind: "custom",
        title: n.title, from: n.from, to: n.to, quip: n.quip, face: n.face, icon: n.icon, template: n.template,
        versus: mode === "versus",
      });
    };
    const magda = (e: Event) => {
      const n = (e as CustomEvent<{ from: string; to: string; quip: string; explain?: string }>).detail;
      if (!n) return;
      syncMode();
      if (mode === "versus") return;
      const v = activeManagers(loadManagers()).find((m) => m.character === "magda");
      enqueueManagerPopup({
        id: "magda", name: "Magda od vedľa", kind: "magda", title: MAGDA_NAME,
        from: n.from, to: n.to, quip: n.quip, explain: n.explain,
        face: "/managers/magda.webp", fallbackFace: v?.art || "/managers/magda-t1.webp", template: "spektrum",
      });
    };
    const versus = (e: Event) => {
      const d = (e as CustomEvent<{ role?: string; character?: string }>).detail;
      if (!d || d.role !== "versus" || !d.character || d.character === "magda") return;
      syncMode();
      if (mode !== "versus") return;
      const id = d.character;
      const c = customOf(id)?.def;
      const def = managerCharacter(id);
      const passive = versusPassiveFor(id);
      if (!passive || (!c && !def)) return;
      const v = activeManagers(loadManagers()).find((m) => m.character === id);
      const name = c?.name || def?.name || passive.name;
      let to = passive.desc;
      if (c && id !== "cmpikerparker01") {
        const p = customVersus(c, v?.tierIndex ?? 0, managerRankOf(loadManagers(), v?.id ?? ""));
        to = [p.hp ? "+" + p.hp + " % HP" : "", p.dmg ? "+" + p.dmg + " % Damage" : ""].filter(Boolean).join(" · ") || "Versus";
      }
      enqueueVersusManagerPopup({
        id, name, kind: "custom", title: name + " · VERSUS", to,
        quip: c ? pickQuip(c) || MANAGER_VERSUS_QUIPS[id] || c.desc : MANAGER_VERSUS_QUIPS[id] || "",
        face: c ? customArt(id, v?.tierIndex ?? 0, "face") : v?.art || def?.sharedArt || def?.sourceArt,
        fallbackFace: def?.sourceArt, template: "versus",
      });
    };
    window.addEventListener(CUSTOM_NOTICE_EVENT, custom);
    window.addEventListener(CUSTOM_PICK_NOTICE_EVENT, custom);
    window.addEventListener(MAGDA_POPUP_EVENT, magda);
    window.addEventListener(MANAGER_FLASH_EVENT, versus);
    const t = window.setInterval(syncMode, 250);
    return () => {
      clearInterval(t);
      window.removeEventListener(CUSTOM_NOTICE_EVENT, custom);
      window.removeEventListener(CUSTOM_PICK_NOTICE_EVENT, custom);
      window.removeEventListener(MAGDA_POPUP_EVENT, magda);
      window.removeEventListener(MANAGER_FLASH_EVENT, versus);
      clearManagerPopups();
    };
  }, []);
  const n = queue[0];
  if (!mounted || !n) return null;
  return createPortal(<div className="mgrp-layer"><Popup key={n.key} n={n} waiting={queue.length - 1} /></div>, document.body);
}
