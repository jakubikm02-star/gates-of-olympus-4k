import { useLayoutEffect } from "react";

const props = ["width", "min-width", "max-width", "box-sizing", "justify-self", "translate"] as const;

/** Align the indicators above the cabinet with its actual outer frame, without changing row heights. */
export function FrameAlignedIndicators() {
  useLayoutEffect(() => {
    const touched = new Map<HTMLElement, { shift: number; original: Map<string, [string, string]> }>();
    let raf = 0;

    const restore = (el: HTMLElement) => {
      const state = touched.get(el);
      if (!state) return;
      for (const [p, [value, priority]] of state.original) {
        if (value) el.style.setProperty(p, value, priority);
        else el.style.removeProperty(p);
      }
      touched.delete(el);
    };

    const align = () => {
      raf = 0;
      const stage = document.querySelector<HTMLElement>(".stage");
      const frame = stage?.querySelector<HTMLElement>(".reel-host .mf") ?? stage?.querySelector<HTMLElement>(".reel-host");
      if (!stage || !frame || stage.classList.contains("is-nocna") || stage.classList.contains("vh-on") || stage.hasAttribute("data-versus")) {
        for (const el of [...touched.keys()]) restore(el);
        return;
      }
      // Shake animates the whole cabinet; keep the existing alignment while it moves.
      if (stage.classList.contains("is-shake")) return;
      const f = frame.getBoundingClientRect();
      if (f.width < 2 || f.height < 2) return;

      const targets = new Set<HTMLElement>(stage.querySelectorAll<HTMLElement>(".board-meter, .top-ticker"));
      for (const el of [...touched.keys()]) {
        if (!targets.has(el) || !el.isConnected) restore(el);
      }

      for (const el of targets) {
        let r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width < 2 || cs.display === "none") continue;
        let state = touched.get(el);
        if (!state) {
          const original = new Map<string, [string, string]>();
          for (const p of props) original.set(p, [el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
          state = { shift: 0, original };
          touched.set(el, state);
        }
        const rawScale = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
        const scale = Math.abs(rawScale - 1) < 0.02 ? 1 : rawScale;
        const width = (f.width / (scale || 1)).toFixed(2) + "px";
        const set = (p: string, v: string) => {
          if (el.style.getPropertyValue(p) !== v || el.style.getPropertyPriority(p) !== "important")
            el.style.setProperty(p, v, "important");
        };
        set("box-sizing", "border-box");
        set("width", width);
        set("min-width", width);
        set("max-width", width);
        set("justify-self", "center");
        r = el.getBoundingClientRect();
        const rawNewScale = el.offsetWidth > 0 ? r.width / el.offsetWidth : scale;
        const newScale = Math.abs(rawNewScale - 1) < 0.02 ? 1 : rawNewScale;
        const naturalLeft = r.left - state.shift * newScale;
        const shift = (f.left - naturalLeft) / (newScale || 1);
        if (Math.abs(shift - state.shift) > 0.05 || !el.style.getPropertyValue("translate")) {
          state.shift = Math.abs(shift) < 0.05 ? 0 : Number(shift.toFixed(2));
          set("translate", state.shift + "px 0");
        }
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(align);
    };
    align();

    const stage = document.querySelector<HTMLElement>(".stage");
    const ro = new ResizeObserver(schedule);
    const observed = new Set<Element>();
    const observe = () => {
      if (!stage) return;
      for (const el of stage.querySelectorAll(".reel-host, .reel-host .mf, .board-stage-inner, .board-meter, .top-ticker, .vh-layer")) {
        if (!observed.has(el)) {
          observed.add(el);
          ro.observe(el);
        }
      }
      for (const el of observed) {
        if (!el.isConnected) {
          ro.unobserve(el);
          observed.delete(el);
        }
      }
    };
    observe();
    const mo = new MutationObserver((records) => {
      let dirty = false;
      for (const rec of records) {
        const t = rec.target as HTMLElement;
        if (rec.type === "attributes") {
          if (t === stage || t.matches?.(".board-stage-inner, .reel-slot, .reel-host, .board-meter, .top-ticker, .vh-bars, .vh-dock, .vh-meters")) {
            dirty = true;
          }
        } else {
          for (const n of [...rec.addedNodes, ...rec.removedNodes]) {
            if (n instanceof Element && (n.matches(".mf, .board-meter, .top-ticker, .vh-layer") || n.querySelector(".mf, .board-meter, .top-ticker, .vh-layer"))) {
              dirty = true;
              observe();
            }
          }
        }
      }
      if (dirty) schedule();
    });
    if (stage) mo.observe(stage, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    const timer = window.setInterval(() => { observe(); schedule(); }, 500);
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    document.addEventListener("transitionend", schedule);
    document.addEventListener("animationend", schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.clearInterval(timer);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      document.removeEventListener("transitionend", schedule);
      document.removeEventListener("animationend", schedule);
      for (const el of [...touched.keys()]) restore(el);
    };
  }, []);
  return null;
}
