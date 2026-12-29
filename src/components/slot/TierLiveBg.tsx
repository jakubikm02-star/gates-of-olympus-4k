import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { onFrame } from "@/lib/slot/frame-loop";
import { getGfxLevel, subscribeGfx, type GfxLevel } from "@/lib/slot/gfx-quality";
import { tierBgSrc, type TierBgOrient } from "@/lib/slot/tier-bg";
import { LIVE_SCENES, LIVE_SHARD, glide, liveAudio, liveClip, liveGfxSafe, liveIndex, liveOrient } from "@/lib/slot/tier-live";
import { makeLiveFx } from "@/lib/slot/tier-live-fx";
import "./tier-live.css";

type Props = { tierIndex: number; orient: TierBgOrient; reduced: boolean; lite?: boolean; still?: boolean };

/** ULT-187: živá verzia pozadia tieru počas 4KA TV bonusu. Načítava sa len klip aktuálneho tieru. */
export function TierLiveBg(props: Props) {
  const level = useSyncExternalStore(subscribeGfx, () => getGfxLevel(), () => "high" as GfxLevel);
  const idx = liveIndex(props.tierIndex);
  const o = liveOrient(props.orient);
  const safe = useSyncExternalStore(subscribeGfx, liveGfxSafe, () => false);
  return <Inner key={idx + o + level + (safe ? "s" : "")} {...props} tierIndex={idx} level={level} safe={safe} />;
}

function Inner({ tierIndex, orient, reduced, lite = false, still = false, level, safe }: Props & { level: GfxLevel; safe: boolean }) {
  const o = liveOrient(orient);
  const scene = LIVE_SCENES[tierIndex];
  const poster = tierBgSrc(tierIndex, o);
  const frozen = reduced || still || level === "low";
  // Bezpečný režim: bez dekódovania videa (grafická pamäť tabletu), ostáva statický obrázok + ľahké efekty.
  const clip = frozen || safe ? null : liveClip(tierIndex, o);
  const rootRef = useRef<HTMLDivElement>(null);
  const vidRef = useRef<HTMLVideoElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const liteRef = useRef(lite);
  liteRef.current = lite;
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = vidRef.current;
    const c = liveClip(tierIndex, o);
    if (frozen || safe || !v || !c) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return;
    const ua = navigator.userAgent;
    const webkit = /iP(hone|ad|od)/.test(ua) || (/Safari/.test(ua) && !/Chrome|Chromium|Android/.test(ua));
    const list = !webkit && v.canPlayType('video/webm; codecs="vp9"') ? [c.webm, c.mp4] : [c.mp4];
    let i = 0;
    let dead = false;
    const play = () => {
      if (dead || document.visibilityState !== "visible") return;
      v.play().catch(() => undefined); // zablokované prehrávanie: ostáva poster
    };
    const onPlaying = () => setPlaying(true);
    const onError = () => {
      setPlaying(false);
      i += 1;
      if (i < list.length) {
        v.src = list[i];
        play();
      }
    };
    const onVis = () => (document.visibilityState === "visible" ? play() : v.pause());
    v.muted = true;
    v.addEventListener("playing", onPlaying);
    v.addEventListener("error", onError);
    document.addEventListener("visibilitychange", onVis);
    v.src = list[0];
    play();
    return () => {
      dead = true;
      v.removeEventListener("playing", onPlaying);
      v.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVis);
      v.pause();
      v.removeAttribute("src");
      v.load();
      setPlaying(false);
    };
  }, [tierIndex, o, frozen, safe]);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = fxRef.current;
    if (frozen || !root || !canvas) return;
    const g = canvas.getContext("2d");
    if (!g) return;
    const high = level === "high" && !safe;
    const fx = makeLiveFx(g, scene, o, high ? 1 : 0.6);
    let img: HTMLImageElement | null = null;
    if (scene.kind === "crystal" || scene.kind === "infinity") {
      img = new Image();
      const im = img;
      im.onload = () => fx.setShard(im);
      im.src = LIVE_SHARD;
    }
    const fit = () => {
      const w = root.clientWidth || window.innerWidth;
      const h = root.clientHeight || window.innerHeight;
      const s = Math.min(1, Math.sqrt((high ? 700000 : 320000) / Math.max(1, w * h)));
      canvas.width = Math.max(1, Math.round(w * s));
      canvas.height = Math.max(1, Math.round(h * s));
      fx.resize(w, h, canvas.width / w);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    let prev = 0, t = 0, e = 0, speed = 1;
    const off = onFrame((now) => {
      const gap = high && !liteRef.current && !safe ? 0 : 31;
      if (prev && now - prev < gap) return;
      const dt = prev ? Math.min(100, now - prev) : 16.7;
      prev = now;
      const fresh = now - liveAudio.at < 500 ? liveAudio.live : 0;
      const target = Math.min(1, (liveAudio.bass * 0.6 + liveAudio.bright * 0.6) * fresh);
      e = glide(e, target, dt);
      speed = glide(speed, 1 + 0.6 * liveAudio.flow * fresh, dt, 500, 1200);
      t += (dt / 1000) * speed;
      fx.draw(t, e);
    });
    return () => {
      off();
      ro.disconnect();
      if (img) img.onload = null;
    };
  }, [scene, o, frozen, level, safe]);

  return (
    <div
      ref={rootRef}
      className={"tier-live" + (frozen ? " is-still" : "") + (clip ? "" : " no-clip") + (safe ? " is-safe" : "")}
      data-tier={tierIndex + 1}
      data-kind={scene.kind}
      style={{ ["--tl-a" as string]: scene.a } as CSSProperties}
      aria-hidden="true"
    >
      <div className="tl-scene">
        <i className="tl-poster" style={{ backgroundImage: 'url("' + poster + '")' }} />
        {clip ? <video ref={vidRef} className={"tl-video" + (playing ? " is-on" : "")} muted loop playsInline preload="auto" disablePictureInPicture tabIndex={-1} /> : null}
        <i className="tl-shade" />
        {frozen ? null : <canvas ref={fxRef} className="tl-fx" />}
      </div>
    </div>
  );
}
