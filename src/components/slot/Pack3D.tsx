import { useEffect, useRef, type RefObject } from "react";
import type { PackDef, TierDef } from "@/lib/slot/deck";
import { TOKEN } from "@/lib/slot/deck";
import type { PackScene, PackScenePhase } from "./pack3d/pack-scene";

/** ULT-47: 3D model balíčka z Blenderu (scripts/build-pack-glb.py). */
export const PACK_MODEL_URL = "/models/booster-pack.glb";

export function webglAvailable(): boolean {
  try {
    if (typeof document === "undefined") return false;
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Three.js chunk sa stiahne až pri prvom otvorení balíčka (dynamický import). */
let modPromise: Promise<typeof import("./pack3d/pack-scene")> | null = null;
export function preloadPack3D(): void {
  if (!modPromise) {
    modPromise = import("./pack3d/pack-scene");
    // model ~200 kB nech je v cache skôr, než sa balíček otvorí
    fetch(PACK_MODEL_URL).catch(() => undefined);
  }
  modPromise.catch(() => {
    modPromise = null;
  });
}

interface Props {
  tier: TierDef;
  pack: PackDef;
  phase: PackScenePhase;
  tearProgress?: number;
  quality?: "high" | "medium";
  stageRef: RefObject<HTMLElement | null>;
  onReady: () => void;
  onFail: () => void;
}

export function Pack3D({ tier, pack, phase, tearProgress = 0, quality = "high", stageRef, onReady, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<PackScene | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const cbs = useRef({ onReady, onFail });
  cbs.current = { onReady, onFail };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dead = false;
    let ro: ResizeObserver | null = null;
    preloadPack3D();
    const fail = () => {
      if (!dead) cbs.current.onFail();
    };
    modPromise!
      .then((m) =>
        m.createPackScene({
          canvas,
          modelUrl: PACK_MODEL_URL,
          color: tier.color,
          tierIndex: tier.index,
          tierName: tier.name,
          price: pack.price,
          tokenSrc: TOKEN.src,
          luxe: tier.index >= 5,
          quality,
          onLost: fail,
        }),
      )
      .then((sc) => {
        if (dead) {
          sc.dispose();
          return;
        }
        sceneRef.current = sc;
        sc.setPhase(phaseRef.current);
        const fit = () => {
          const r = canvas.getBoundingClientRect();
          sc.resize(r.width, r.height);
          const st = stageRef.current?.getBoundingClientRect();
          if (st && st.width > 0) sc.setFocus({ cx: st.left - r.left + st.width / 2, cy: st.top - r.top + st.height / 2, w: st.width, h: st.height });
        };
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(canvas);
        if (stageRef.current) ro.observe(stageRef.current);
        cbs.current.onReady();
      })
      .catch((e: unknown) => {
        console.warn("[pack3d] fallback na 2D", e);
        fail();
      });
    return () => {
      dead = true;
      ro?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // scéna sa stavia raz pre daný balíček
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setPhase(phase);
  }, [phase]);

  useEffect(() => {
    sceneRef.current?.setTearProgress(tearProgress);
  }, [tearProgress]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const c = canvasRef.current;
      const sc = sceneRef.current;
      if (!c || !sc) return;
      const r = c.getBoundingClientRect();
      sc.pointer(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return <canvas ref={canvasRef} className="pk-3d" aria-hidden="true" />;
}
