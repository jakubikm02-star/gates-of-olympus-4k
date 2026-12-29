import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Maximize, Minimize, TriangleAlert } from "lucide-react";
import { LIMITS, type ArtSpec } from "@/lib/slot/custom-managers";
import { Modal } from "../ui";

export interface Source { img: HTMLImageElement; w: number; h: number; alpha: boolean }

export async function loadSource(src: File | string): Promise<Source> {
  if (typeof src !== "string" && !/^image\/(png|webp|jpeg)$/.test(src.type)) throw new Error("Vyber obrázok PNG, WebP alebo JPG.");
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let alpha = false;
    for (let i = 3; i < d.length; i += 4) if (d[i]! < 200) { alpha = true; break; }
    return { img, w: img.naturalWidth, h: img.naturalHeight, alpha };
  } catch { throw new Error("Obrázok sa nepodarilo otvoriť."); } finally { if (typeof src !== "string") setTimeout(() => URL.revokeObjectURL(url), 60000); }
}

/** Varovanie, keď výrez (v pixeloch zdroja) nedosahuje minimum slotu. */
export function lowRes(spec: ArtSpec, cropW: number): string | null {
  if (cropW >= spec.min - 1) return null;
  const minH = Math.round((spec.min * spec.h) / spec.w);
  return `Slabé rozlíšenie: výrez má ${Math.round(cropW)} × ${Math.round((cropW * spec.h) / spec.w)} px, odporúčané minimum je ${spec.min} × ${minH} px. V hre bude obrázok rozmazaný.`;
}

export function Cropper({ spec, src, title, close, done }: { spec: ArtSpec; src: Source; title: string; close: () => void; done: (url: string) => void }) {
  // zoom 1 = vyplniť rám; x, y = posun stredu v podiele šírky/výšky rámu.
  const cover = Math.max(spec.w / src.w, spec.h / src.h), contain = Math.min(spec.w / src.w, spec.h / src.h);
  const fit = contain / cover;
  const whole = { z: fit, x: 0, y: spec.slot === "face" ? 0 : (1 - (src.h * contain) / spec.h) / 2 };
  const [v, setV] = useState(src.alpha ? whole : { z: 1, x: 0, y: 0 });
  const [err, setErr] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const minZ = Math.min(fit, 0.5), maxZ = 5;
  const clampZ = (z: number) => Math.min(maxZ, Math.max(minZ, z));

  const draw = (c: HTMLCanvasElement) => {
    const g = c.getContext("2d")!;
    const k = (cover * v.z * c.width) / spec.w;
    const w = src.w * k, h = src.h * k;
    g.clearRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(src.img, (c.width - w) / 2 + v.x * c.width, (c.height - h) / 2 + v.y * c.height, w, h);
  };
  useEffect(() => { if (cv.current) draw(cv.current); });

  const move = (e: PointerEvent) => {
    const m = pts.current, prev = m.get(e.pointerId), r = frame.current?.getBoundingClientRect();
    if (!prev || !r) return;
    const cur = { x: e.clientX, y: e.clientY };
    const other = [...m.entries()].find(([id]) => id !== e.pointerId)?.[1];
    m.set(e.pointerId, cur);
    if (other) {
      const k = Math.hypot(cur.x - other.x, cur.y - other.y) / Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y));
      setV((o) => ({ z: clampZ(o.z * k), x: o.x + (cur.x - prev.x) / 2 / r.width, y: o.y + (cur.y - prev.y) / 2 / r.height }));
    } else setV((o) => ({ ...o, x: o.x + (cur.x - prev.x) / r.width, y: o.y + (cur.y - prev.y) / r.height }));
  };
  const up = (e: PointerEvent) => { pts.current.delete(e.pointerId); };

  const save = () => {
    const c = document.createElement("canvas");
    c.width = spec.w; c.height = spec.h;
    draw(c);
    for (const q of [0.9, 0.8, 0.7, 0.55]) {
      const url = c.toDataURL("image/webp", q);
      if ((url.length * 3) / 4 < LIMITS.artBytes) return done(url);
    }
    setErr("Obrázok je príliš zložitý na uloženie. Skús jednoduchší.");
  };
  // Pri celom obrázku s okrajmi rozhoduje hustota pixelov samotného zdroja.
  const warn = lowRes(spec, spec.w / (cover * v.z));
  const face = spec.slot === "face";
  return (
    <Modal title={title} close={close}>
      <div className="cma-crop">
        <div ref={frame} className={"cma-crop-frame cma-checker" + (face ? " round" : "")} style={{ aspectRatio: `${spec.w}/${spec.h}`, width: `min(100%, calc(46dvh * ${spec.w / spec.h}))` }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
          onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => setV((o) => ({ ...o, z: clampZ(o.z * (e.deltaY < 0 ? 1.08 : 0.93)) }))}>
          <canvas ref={cv} width={spec.w} height={spec.h} />
          <i className="cma-guide" />
        </div>
        <p className="pa-note">Posuň prstom, priblíž dvoma prstami. Zdroj {src.w} × {src.h} px → výstup {spec.w} × {spec.h} px.</p>
        <input type="range" aria-label="Priblíženie" min={minZ} max={maxZ} step={0.01} value={v.z} onChange={(e) => setV({ ...v, z: Number(e.target.value) })} />
        <div className="pa-row-a wrap">
          <button type="button" className="pa-btn sm" onClick={() => setV({ z: 1, x: 0, y: 0 })}><Maximize size={14} />Vyplniť</button>
          <button type="button" className="pa-btn sm" onClick={() => setV(whole)}><Minimize size={14} />Celý obrázok</button>
        </div>
        {warn ? <p className="cma-warn" role="alert"><TriangleAlert size={16} /><span>{warn}</span></p> : null}
        {spec.alpha === "yes" && !src.alpha ? <p className="cma-info">Obrázok nemá priehľadné pozadie. V hre bude vidieť obdĺžnik. Lepšie vyzerá PNG alebo WebP s vyrezanou postavou.</p> : null}
        {err ? <p className="pa-err">{err}</p> : null}
        <div className="pa-row-a end"><button type="button" className="pa-btn" onClick={close}>Zrušiť</button><button type="button" className="pa-btn gold" onClick={save}>Použiť obrázok</button></div>
      </div>
    </Modal>
  );
}
