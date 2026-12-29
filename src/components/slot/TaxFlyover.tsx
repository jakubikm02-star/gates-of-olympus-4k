import { useEffect, useRef, useState, type ReactNode } from "react";
import { isGfxSafe } from "@/lib/slot/gfx-quality";
import { FLYOVER_WAIT_MS, flyoverAllowed, flyoverRect, loadFlyover, pickFlyover, type FlyoverOrient } from "@/lib/slot/tax-flyover";

const allowed = (reduced: boolean) =>
  typeof window !== "undefined" &&
  flyoverAllowed({ reduced: reduced || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true });

/** Lenivé načítanie klipu: až keď beží záverečná fáza Daňového Bonusu. */
export function FlyoverPreload({ active, reduced }: { active: boolean; reduced: boolean }) {
  useEffect(() => {
    if (!active || !allowed(reduced)) return;
    const pick = pickFlyover(isGfxSafe());
    if (pick) loadFlyover(pick.src).catch(() => {});
  }, [active, reduced]);
  return null;
}

const VERT = "attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const frag = (o: FlyoverOrient) =>
  "precision mediump float;varying vec2 uv;uniform sampler2D t;void main(){" +
  (o === "land" ? "vec2 c=vec2(uv.x,clamp(uv.y,.002,.998)*.5);vec2 m=c+vec2(0.,.5);" : "vec2 c=vec2(clamp(uv.x,.002,.998)*.5,uv.y);vec2 m=c+vec2(.5,0.);") +
  "float a=clamp((texture2D(t,m).g-.02)/.96,0.,1.);gl_FragColor=vec4(min(texture2D(t,c).rgb,vec3(a)),a);}";

function stackRenderer(cv: HTMLCanvasElement, o: FlyoverOrient) {
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag(o)]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return {
    draw(v: HTMLVideoElement) {
      const w = o === "land" ? v.videoWidth : v.videoWidth / 2;
      const h = o === "land" ? v.videoHeight / 2 : v.videoHeight;
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/** Pravý dolný roh je na začiatku klipu prázdny. Ak je nepriehľadný, prehliadač alfu zahodil. */
function alphaLost(v: HTMLVideoElement): boolean {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const x = c.getContext("2d");
    if (!x) return false;
    x.drawImage(v, v.videoWidth - 8, v.videoHeight - 8, 4, 4, 0, 0, 1, 1);
    return x.getImageData(0, 0, 1, 1).data[3] > 200;
  } catch {
    return false;
  }
}

export function TaxFlyover({ reduced, fallback }: { reduced: boolean; fallback: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [on] = useState(() => allowed(reduced));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!on || !el) return;
    const pick = pickFlyover(isGfxSafe());
    if (!pick) {
      setFailed(true);
      return;
    }
    const { orient, kind, src } = pick;
    const v = document.createElement("video");
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.preload = "auto";
    let view: HTMLElement = v;
    let gl: ReturnType<typeof stackRenderer> = null;
    let dead = false;
    let started = false;
    let raf = 0;

    const stop = () => {
      dead = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      v.onplaying = v.onended = v.onerror = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
      gl?.dispose();
      el.replaceChildren();
    };
    const fail = () => {
      if (dead) return;
      stop();
      setFailed(true);
    };
    const place = () => {
      const r = flyoverRect(orient, window.innerWidth, window.innerHeight);
      Object.assign(view.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    };
    const timer = window.setTimeout(() => {
      if (!started) fail();
    }, FLYOVER_WAIT_MS);

    el.dataset.orient = orient;
    el.dataset.kind = kind;
    if (kind === "stack") {
      const cv = document.createElement("canvas");
      gl = stackRenderer(cv, orient);
      if (!gl) {
        fail();
        return;
      }
      cv.addEventListener("webglcontextlost", fail);
      view = cv;
      v.className = "tfx-fly-src";
      el.append(v);
    }
    view.className = "tfx-fly-view";
    el.append(view);
    place();
    window.addEventListener("resize", place);

    const loop = () => {
      if (dead || !gl) return;
      try {
        if (v.readyState >= 2) gl.draw(v);
      } catch {
        fail();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    v.onplaying = () => {
      if (dead || started) return;
      if (kind === "webm" && v.currentTime < 0.5 && alphaLost(v)) return fail();
      started = true;
      window.clearTimeout(timer);
      el.classList.add("is-on");
      if (gl) loop();
    };
    v.onended = () => stop();
    v.onerror = fail;
    loadFlyover(src)
      .then((url) => {
        if (dead) return;
        v.src = url;
        return v.play();
      })
      .catch(fail);
    return () => {
      if (!dead) stop();
    };
  }, [on]);

  if (!on) return null;
  if (failed) return <>{fallback}</>;
  return <div ref={host} className="tfx-fly" aria-hidden="true" />;
}
