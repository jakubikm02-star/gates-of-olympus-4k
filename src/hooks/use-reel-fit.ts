import { useCallback, useRef } from "react";
import { fitReel, reelRatio } from "@/lib/slot/reel-fit";

/**
 * ULT-186: .reel-slot zaberá všetko voľné miesto pre automat. Tento hook z neho vypočíta najväčší
 * obdĺžnik pevného pomeru a zapíše ho ako --reel-w / --reel-h na .board-stage-inner (na šírku telefónu
 * je to display: contents, premenné sa aj tak dedia). Veľkosť závisí len od voľného miesta.
 */
export function useReelFit(stacked: boolean, mobile = stacked): (el: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback(
    (slot: HTMLElement | null) => {
      stop.current?.();
      stop.current = null;
      const host = slot?.parentElement;
      if (!slot || !host || typeof ResizeObserver === "undefined") return;
      const ratio = reelRatio(mobile);
      const px = (v: string) => Number.parseFloat(v) || 0;
      // Na výšku sa .reel-slot stiahne na výšku automatu, takže voľná výška = výška rodiča mínus ostatné riadky.
      const room = () => {
        const cs = getComputedStyle(host);
        let free = host.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
        let n = 1;
        for (const c of Array.from(host.children) as HTMLElement[]) {
          if (c === slot) continue;
          const s = getComputedStyle(c);
          if (s.display === "none" || s.position === "absolute" || s.position === "fixed") continue;
          free -= c.offsetHeight + px(s.marginTop) + px(s.marginBottom);
          n++;
        }
        return free - px(cs.rowGap) * (n - 1);
      };
      const apply = (aw: number, ah: number) => {
        const { w, h } = fitReel(aw, stacked ? room() : ah, ratio);
        if (!w || !h) return;
        host.style.setProperty("--reel-w", w + "px");
        host.style.setProperty("--reel-h", h + "px");
        host.setAttribute("data-reel-fit", stacked ? "mobile" : "pc");
      };
      const cs = getComputedStyle(slot);
      apply(slot.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), slot.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom));
      const ro = new ResizeObserver((entries) => {
        if (stacked) return apply(slot.clientWidth, 0);
        const e = entries[entries.length - 1];
        const box = e.contentBoxSize?.[0];
        apply(box ? box.inlineSize : e.contentRect.width, box ? box.blockSize : e.contentRect.height);
      });
      ro.observe(slot);
      if (stacked) {
        ro.observe(host);
        for (const c of Array.from(host.children)) if (c !== slot) ro.observe(c);
      }
      stop.current = () => {
        ro.disconnect();
        host.style.removeProperty("--reel-w");
        host.style.removeProperty("--reel-h");
        host.removeAttribute("data-reel-fit");
      };
    },
    [stacked, mobile],
  );
}
