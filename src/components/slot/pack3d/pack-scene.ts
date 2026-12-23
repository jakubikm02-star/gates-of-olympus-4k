/**
 * ULT-47: 3D otváranie balíčka (Three.js). Načítava sa len cez dynamický import() z Pack3D.tsx,
 * takže úvodný bundle automatu nezväčšuje. Model: public/models/booster-pack.glb (Blender, scripts/build-pack-glb.py).
 *
 * Fázy: idle (vznáša sa, aura, blesky) → charge (chytí sa, priblíži) → tear (TearStrip sa odklopí za 0,15 s,
 * zo štrbiny vytryskne svetlo, záblesk + trasenie + črepy so stopami) → reveal (ohnivý starburst, rotujúce lúče, iskry).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export type PackScenePhase = "idle" | "charge" | "tear" | "reveal";

export interface PackSceneOptions {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  color: string;
  tierIndex: number;
  tierName: string;
  price: number;
  tokenSrc: string;
  luxe: boolean;
  quality?: "high" | "medium";
  onLost?: () => void;
}

export interface PackFocus {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface PackScene {
  setPhase(p: PackScenePhase): void;
  setTearProgress(p: number): void;
  setFocus(f: PackFocus): void;
  resize(w: number, h: number): void;
  pointer(nx: number, ny: number): void;
  dispose(): void;
}

const PACK_W = 2.0;
const PACK_H = 3.2;
const TEAR_MS = 150;
const SHARDS = 72;
const BOLTS = 7;
const BOLT_PTS = 17;
const SPARKS = 150;
const CAM_Z = 9;
const FOV = 34;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeIn = (t: number) => Math.pow(clamp01(t), 2);

/* ───────────── textúry ───────────── */

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  const t = k < 0 ? new THREE.Color(0, 0, 0) : new THREE.Color(1, 1, 1);
  c.lerp(t, Math.abs(k));
  return "#" + c.getHexString();
}

function lum(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Predná grafika balíčka – UV z Blenderu pokrývajú celú prednú stranu (vrátane zvarov). */
function drawFront(o: PackSceneOptions, token: HTMLImageElement | null): HTMLCanvasElement {
  const W = 512;
  const H = Math.round((W * PACK_H) / PACK_W);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const acc = o.color;
  const crimp = (0.2 / PACK_H) * H;
  const seam = ((0.2 + 0.26) / PACK_H) * H;

  // svetlé tiery (SMART, KREDIT) stmavíme, aby biela grafika na kovovej fólii nesplynula
  const L = lum(acc);
  const bg = g.createLinearGradient(0, 0, W * 0.35, H);
  bg.addColorStop(0, shade(acc, 0.22 - L * 0.42));
  bg.addColorStop(0.22, shade(acc, -0.05 - L * 0.4));
  bg.addColorStop(0.55, shade(acc, -0.35 - L * 0.25));
  bg.addColorStop(1, shade(acc, -0.74));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // holografické šikmé pásy
  g.save();
  g.globalCompositeOperation = "screen";
  for (let i = -H; i < W + H; i += 26) {
    g.fillStyle = i % 52 === 0 ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.025)";
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 10, 0);
    g.lineTo(i + 10 - H * 0.45, H);
    g.lineTo(i - H * 0.45, H);
    g.fill();
  }
  // lúče z jadra
  g.translate(W / 2, H * 0.56);
  for (let k = 0; k < 24; k++) {
    g.rotate((Math.PI * 2) / 24);
    const lg = g.createLinearGradient(0, 0, 0, -H * 0.5);
    lg.addColorStop(0, "rgba(255,240,200,0.28)");
    lg.addColorStop(1, "rgba(255,240,200,0)");
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(-6, 0);
    g.lineTo(6, 0);
    g.lineTo(26, -H * 0.5);
    g.lineTo(-26, -H * 0.5);
    g.fill();
  }
  g.restore();

  // zvary
  const crimpFill = (y: number) => {
    g.fillStyle = o.luxe ? "#6b4a12" : shade(acc, -0.55);
    g.fillRect(0, y, W, crimp);
    for (let x = 0; x < W; x += 8) {
      g.fillStyle = o.luxe ? "rgba(255,236,170,0.75)" : "rgba(255,255,255,0.45)";
      g.fillRect(x, y, 3, crimp);
    }
  };
  crimpFill(0);
  crimpFill(H - crimp);

  // šev odtrhávacieho prúžku
  g.strokeStyle = "rgba(255,255,255,0.75)";
  g.lineWidth = 3;
  g.setLineDash([12, 9]);
  g.beginPath();
  g.moveTo(10, seam);
  g.lineTo(W - 10, seam);
  g.stroke();
  g.setLineDash([]);
  g.font = "900 22px system-ui, 'Segoe UI', Roboto, sans-serif";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(255,255,255,0.9)";
  g.fillText("▶ TRHAJ", 22, (crimp + seam) / 2);

  // rám
  g.strokeStyle = o.luxe ? "#ffe9a8" : "rgba(255,255,255,0.55)";
  g.lineWidth = o.luxe ? 7 : 4;
  roundRect(g, 14, seam + 14, W - 28, H - seam - crimp - 28, 22);
  g.stroke();

  // nadpis
  g.textAlign = "center";
  g.shadowColor = "rgba(0,0,0,0.55)";
  g.shadowBlur = 10;
  g.fillStyle = "#ffffff";
  g.font = "900 30px system-ui, 'Segoe UI', Roboto, sans-serif";
  g.fillText("P A R K I Z M U S", W / 2, seam + 52);
  g.font = "800 22px system-ui, 'Segoe UI', Roboto, sans-serif";
  g.fillStyle = "rgba(255,255,255,0.8)";
  g.fillText("BALÍČEK · TIER " + (o.tierIndex + 1), W / 2, seam + 88);
  const name = o.tierName;
  let fs = 74;
  g.font = "900 " + fs + "px system-ui, 'Segoe UI', Roboto, sans-serif";
  while (g.measureText(name).width > W - 70 && fs > 30) {
    fs -= 4;
    g.font = "900 " + fs + "px system-ui, 'Segoe UI', Roboto, sans-serif";
  }
  g.shadowColor = acc;
  g.shadowBlur = 26;
  g.lineWidth = 8;
  g.strokeStyle = "rgba(20,8,30,0.7)";
  g.strokeText(name, W / 2, seam + 150);
  g.fillStyle = "#fff";
  g.fillText(name, W / 2, seam + 150);
  g.shadowBlur = 0;

  // jadro s tokenom
  const cy = H * 0.58;
  const R = W * 0.27;
  const halo = g.createRadialGradient(W / 2, cy, R * 0.2, W / 2, cy, R * 1.9);
  halo.addColorStop(0, "rgba(255,255,255,0.95)");
  halo.addColorStop(0.35, shade(acc, 0.35));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(W / 2, cy, R * 1.9, 0, Math.PI * 2);
  g.fill();
  g.save();
  roundRect(g, W / 2 - R, cy - R, R * 2, R * 2, R * 0.48);
  g.clip();
  if (token) g.drawImage(token, W / 2 - R, cy - R, R * 2, R * 2);
  else {
    g.fillStyle = shade(acc, -0.2);
    g.fillRect(W / 2 - R, cy - R, R * 2, R * 2);
  }
  g.restore();
  g.strokeStyle = o.luxe ? "#ffe9a8" : "rgba(255,255,255,0.85)";
  g.lineWidth = 5;
  roundRect(g, W / 2 - R, cy - R, R * 2, R * 2, R * 0.48);
  g.stroke();

  // cena
  const py = H - crimp - 70;
  g.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(g, W / 2 - 92, py - 26, 184, 52, 26);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.5)";
  g.lineWidth = 2;
  g.stroke();
  if (token) {
    g.save();
    g.beginPath();
    g.arc(W / 2 - 52, py, 18, 0, Math.PI * 2);
    g.clip();
    g.drawImage(token, W / 2 - 70, py - 18, 36, 36);
    g.restore();
  }
  g.fillStyle = "#fff";
  g.font = "900 32px system-ui, 'Segoe UI', Roboto, sans-serif";
  g.textAlign = "left";
  g.fillText("×" + o.price, W / 2 - 26, py + 1);
  return cv;
}

function drawBack(o: PackSceneOptions): HTMLCanvasElement {
  const W = 256;
  const H = Math.round((W * PACK_H) / PACK_W);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, shade(o.color, -0.3));
  bg.addColorStop(1, shade(o.color, -0.8));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 2;
  for (let i = -H; i < W; i += 18) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H, H);
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,0.8)";
  g.font = "900 20px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText("PARKIZMUS", W / 2, H * 0.5);
  for (let x = 0; x < 120; x += 4) {
    g.fillStyle = "rgba(255,255,255," + (x % 12 ? 0.55 : 0.9) + ")";
    g.fillRect(W / 2 - 60 + x, H * 0.78, x % 8 ? 2 : 3, 30);
  }
  return cv;
}

function radialSprite(inner: string): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, inner);
  r.addColorStop(0.25, "rgba(255,255,255,0.55)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function streakTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 16;
  const g = cv.getContext("2d")!;
  const lg = g.createLinearGradient(0, 0, 128, 0);
  lg.addColorStop(0, "rgba(255,255,255,0)");
  lg.addColorStop(0.85, "rgba(255,255,255,0.9)");
  lg.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = lg;
  const vg = g.createLinearGradient(0, 0, 0, 16);
  g.fillRect(0, 0, 128, 16);
  g.globalCompositeOperation = "destination-in";
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(0.5, "rgba(0,0,0,1)");
  vg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = vg;
  g.fillRect(0, 0, 128, 16);
  return new THREE.CanvasTexture(cv);
}

/* ───────────── shadery ───────────── */

const BG_VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";
const BG_FS = [
  "uniform float uTime, uReveal, uFlash, uAspect; uniform vec3 uAcc; uniform vec2 uCenter; varying vec2 vUv;",
  "void main(){",
  "  vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0);",
  "  float r = length(p); float a = atan(p.y, p.x);",
  "  vec3 col = mix(vec3(0.085,0.018,0.17), vec3(0.008,0.002,0.022), smoothstep(0.0, 0.8, r));",
  "  float rays = pow(0.5 + 0.5*sin(a*12.0 + uTime*0.12), 7.0) * smoothstep(0.95, 0.05, r);",
  "  col += vec3(0.42,0.22,0.85) * rays * 0.11;",
  "  vec3 fire = mix(uAcc, vec3(1.0,0.48,0.10), 0.45);",
  "  float r2 = pow(0.5 + 0.5*sin(a*16.0 - uTime*0.30), 3.0);",
  "  float r3 = pow(0.5 + 0.5*sin(a*6.0 + uTime*0.21 + 1.3), 9.0);",
  "  vec3 rev = mix(vec3(0.05,0.006,0.02), fire*0.42, smoothstep(1.05, 0.0, r));",
  "  rev += mix(vec3(1.0,0.66,0.18), uAcc, 0.3) * (r2*0.26 + r3*0.5) * smoothstep(1.2, 0.08, r);",
  "  rev += vec3(1.0,0.85,0.55) * smoothstep(0.22, 0.0, r) * 0.45;",
  "  col = mix(col, rev, uReveal);",
  "  col *= mix(1.0, 0.3, smoothstep(0.45, 1.2, r));",
  "  col += vec3(1.0,0.92,0.72) * uFlash;",
  "  gl_FragColor = vec4(col, 1.0);",
  "  #include <tonemapping_fragment>",
  "  #include <colorspace_fragment>",
  "}",
].join("\n");

const AURA_FS = [
  "uniform float uTime, uI; uniform vec3 uAcc; varying vec2 vUv;",
  "void main(){",
  "  vec2 p = (vUv - 0.5) * vec2(1.0, 1.25);",
  "  float r = length(p);",
  "  float a = atan(p.y, p.x);",
  "  float pulse = 0.82 + 0.18*sin(uTime*2.4);",
  "  float flick = 0.85 + 0.15*sin(a*9.0 + uTime*3.1) * sin(a*5.0 - uTime*2.3);",
  "  float glow = exp(-r*r*11.0) * 0.36 + exp(-r*r*40.0) * 0.17;",
  "  vec3 c = mix(vec3(1.0,0.72,0.22), uAcc, 0.25) * glow * pulse * flick * uI;",
  "  gl_FragColor = vec4(c, 1.0);",
  "}",
].join("\n");

const BEAM_FS = [
  "uniform float uI; varying vec2 vUv;",
  "void main(){",
  "  float x = abs(vUv.x - 0.5) * 2.0;",
  "  float spread = mix(0.18, 1.0, vUv.y);",
  "  float core = smoothstep(spread, 0.0, x);",
  "  float fade = pow(1.0 - vUv.y, 1.4);",
  "  vec3 c = mix(vec3(1.0,0.80,0.35), vec3(1.0), core*core) * core * fade * uI * 0.85;",
  "  gl_FragColor = vec4(c, 1.0);",
  "}",
].join("\n");

/* ───────────── scéna ───────────── */

export async function createPackScene(o: PackSceneOptions): Promise<PackScene> {
  const med = o.quality === "medium";
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !med, alpha: false, powerPreference: "high-performance" });
  if (!renderer.getContext()) throw new Error("WebGL nedostupné");
  renderer.setPixelRatio(Math.min(med ? 1 : 1.75, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.7;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const acc = new THREE.Color(o.color);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);
  scene.add(camera);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.03);
  scene.environment = envRT.texture;
  room.traverse((ob) => {
    const m = ob as THREE.Mesh;
    m.geometry?.dispose?.();
  });

  // pozadie
  const bgU = { uTime: { value: 0 }, uReveal: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: 1 }, uAcc: { value: acc.clone() }, uCenter: { value: new THREE.Vector2(0.5, 0.5) } };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: BG_VS, fragmentShader: BG_FS, depthWrite: false }));
  bg.position.z = -40;
  bg.renderOrder = -10;
  camera.add(bg);

  // záblesk pred kamerou
  const flashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.25, 0.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashMat);
  flash.position.z = -1;
  flash.renderOrder = 100;
  camera.add(flash);

  // svetlá: kľúčové + kontra v farbe tieru + putujúci ostrý odlesk
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.DirectionalLight(0xffffff, 0.85);
  key.position.set(-3, 4, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(acc, 1.8);
  rim.position.set(4, 1, -3);
  scene.add(rim);
  const glint = new THREE.PointLight(0xffffff, 5, 0, 2);
  glint.position.set(0, 0, 3);
  scene.add(glint);

  // balíček
  const root = new THREE.Group();
  scene.add(root);
  const pack = new THREE.Group();
  root.add(pack);

  const [gltf, token] = await Promise.all([new GLTFLoader().loadAsync(o.modelUrl), loadImage(o.tokenSrc)]);
  const frontTex = new THREE.CanvasTexture(drawFront(o, token));
  const backTex = new THREE.CanvasTexture(drawBack(o));
  for (const t of [frontTex, backTex]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  let body: THREE.Object3D | null = null;
  let strip: THREE.Object3D | null = null;
  let glowMesh: THREE.Mesh | null = null;
  const disposables: { dispose(): void }[] = [frontTex, backTex, envRT, pmrem];
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.5, 0.75), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  disposables.push(glowMat);
  gltf.scene.traverse((ob) => {
    const m = ob as THREE.Mesh;
    if (!m.isMesh) return;
    const old = m.material as THREE.MeshStandardMaterial;
    if (old.name === "InnerGlow") {
      m.material = glowMat;
      return;
    }
    const front = old.name === "FoilFront";
    const mat = new THREE.MeshPhysicalMaterial({
      name: old.name,
      map: front ? frontTex : backTex,
      emissiveMap: front ? frontTex : backTex,
      emissive: new THREE.Color(1, 1, 1),
      emissiveIntensity: front ? 0.34 - lum(o.color) * 0.1 : 0.15,
      metalness: 0.7,
      roughness: front ? 0.32 : 0.4,
      normalMap: old.normalMap ?? null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      clearcoat: 0.45,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.5,
    });
    m.material = mat;
    disposables.push(mat, m.geometry);
    if (old.normalMap) disposables.push(old.normalMap);
    old.dispose();
  });
  body = gltf.scene.getObjectByName("PackBody") ?? null;
  strip = gltf.scene.getObjectByName("TearStrip") ?? null;
  glowMesh = (gltf.scene.getObjectByName("InnerGlow") as THREE.Mesh) ?? null;
  if (!body || !strip) throw new Error("Model balíčka nemá PackBody/TearStrip");
  if (glowMesh) glowMesh.renderOrder = 5;
  gltf.scene.position.y = 0;
  pack.add(gltf.scene);
  const seamY = strip.position.y;
  const stripBase = strip.position.clone();

  // aura za balíčkom
  const auraU = { uTime: { value: 0 }, uI: { value: 1 }, uAcc: { value: acc.clone() } };
  const auraMat = new THREE.ShaderMaterial({ uniforms: auraU, vertexShader: BG_VS, fragmentShader: AURA_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(PACK_W * 3.2, PACK_H * 2.4), auraMat);
  aura.position.z = -0.9;
  aura.renderOrder = -1;
  pack.add(aura);
  disposables.push(auraMat, aura.geometry);

  // lúč zo štrbiny
  const beamU = { uI: { value: 0 } };
  const beamMat = new THREE.ShaderMaterial({ uniforms: beamU, vertexShader: BG_VS, fragmentShader: BEAM_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.translate(0, 0.5, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, seamY, 0.02);
  beam.scale.set(PACK_W * 1.1, 0.01, 1);
  beam.renderOrder = 6;
  pack.add(beam);
  disposables.push(beamMat, beamGeo);

  // blesky (pásky s HDR farbou → bloom)
  const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.55, 1.75), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  disposables.push(boltMat);
  type Bolt = { mesh: THREE.Mesh; geo: THREE.BufferGeometry; pos: Float32Array; life: number; ttl: number; mat: THREE.MeshBasicMaterial };
  const boltIndex: number[] = [];
  for (let i = 0; i < BOLT_PTS - 1; i++) {
    const a = i * 2;
    boltIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const bolts: Bolt[] = [];
  for (let b = 0; b < BOLTS; b++) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(BOLT_PTS * 2 * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(boltIndex);
    const mat = boltMat.clone();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 8;
    mesh.frustumCulled = false;
    mesh.visible = false;
    pack.add(mesh);
    bolts.push({ mesh, geo, pos, life: 0, ttl: 0, mat });
    disposables.push(geo, mat);
  }
  const perim = (t: number): THREE.Vector2 => {
    const w = PACK_W / 2 + 0.16;
    const h = PACK_H / 2 + 0.14;
    const L = 4 * (w + h);
    let d = (((t % 1) + 1) % 1) * L;
    if (d < 2 * w) return new THREE.Vector2(-w + d, h);
    d -= 2 * w;
    if (d < 2 * h) return new THREE.Vector2(w, h - d);
    d -= 2 * h;
    if (d < 2 * w) return new THREE.Vector2(w - d, -h);
    d -= 2 * w;
    return new THREE.Vector2(-w, -h + d);
  };
  const strike = (bl: Bolt, energy: number) => {
    const t0 = Math.random();
    const a = perim(t0);
    const b = perim(t0 + 0.06 + Math.random() * 0.14 * (0.6 + energy));
    const pts: THREE.Vector2[] = new Array(BOLT_PTS);
    pts[0] = a;
    pts[BOLT_PTS - 1] = b;
    const sub = (i0: number, i1: number, amp: number) => {
      if (i1 - i0 < 2) return;
      const m = (i0 + i1) >> 1;
      const p0 = pts[i0]!;
      const p1 = pts[i1]!;
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const n = new THREE.Vector2(-(p1.y - p0.y), p1.x - p0.x).normalize();
      // výboje sa vydúvajú smerom von od balíčka
      const outward = mid.clone().normalize();
      const s = (Math.random() - 0.35) * amp;
      mid.add(n.multiplyScalar(s * 0.6)).add(outward.multiplyScalar(Math.abs(s) * 0.5));
      pts[m] = mid;
      sub(i0, m, amp * 0.55);
      sub(m, i1, amp * 0.55);
    };
    sub(0, BOLT_PTS - 1, 0.5 + energy * 0.4);
    const width = 0.016 + Math.random() * 0.014 + energy * 0.01;
    for (let i = 0; i < BOLT_PTS; i++) {
      const p = pts[i]!;
      const q = pts[Math.min(BOLT_PTS - 1, i + 1)]!;
      const r = pts[Math.max(0, i - 1)]!;
      const tx = q.x - r.x;
      const ty = q.y - r.y;
      const l = Math.hypot(tx, ty) || 1;
      const taper = Math.sin((i / (BOLT_PTS - 1)) * Math.PI) * 0.8 + 0.2;
      const nx = (-ty / l) * width * taper;
      const ny = (tx / l) * width * taper;
      bl.pos.set([p.x + nx, p.y + ny, 0.3, p.x - nx, p.y - ny, 0.3], i * 6);
    }
    bl.geo.attributes.position!.needsUpdate = true;
    bl.geo.computeBoundingSphere();
    bl.ttl = 0.09 + Math.random() * 0.14;
    bl.life = bl.ttl;
    bl.mesh.visible = true;
  };

  // črepy + svetelné stopy
  const shardGeo = new THREE.BufferGeometry();
  shardGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0.11, 0, -0.045, -0.06, 0, 0.05, -0.05, 0]), 3));
  const shardMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, SHARDS);
  shards.frustumCulled = false;
  shards.visible = false;
  shards.renderOrder = 20;
  const sTex = streakTexture();
  const streakGeo = new THREE.PlaneGeometry(1, 1);
  const streakMat = new THREE.MeshBasicMaterial({ map: sTex, color: new THREE.Color(1, 1, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const streaks = new THREE.InstancedMesh(streakGeo, streakMat, SHARDS);
  streaks.frustumCulled = false;
  streaks.visible = false;
  streaks.renderOrder = 19;
  root.add(streaks, shards);
  disposables.push(shardGeo, shardMat, sTex, streakGeo, streakMat);
  const gold = new THREE.Color(3.0, 2.1, 0.8);
  const white = new THREE.Color(3.2, 3.0, 2.6);
  const tint = acc.clone().multiplyScalar(2.6);
  type Shard = { p: THREE.Vector3; v: THREE.Vector3; rot: number; spin: number; s: number };
  const shardState: Shard[] = Array.from({ length: SHARDS }, (_, i) => {
    const c = i % 5 === 0 ? tint : i % 2 ? gold : white;
    shards.setColorAt(i, c);
    streaks.setColorAt(i, c);
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), rot: 0, spin: 0, s: 1 };
  });
  const dummy = new THREE.Object3D();
  const launchShards = (origin: THREE.Vector3) => {
    for (const s of shardState) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.sin(a) > 0 ? 1.15 : 0.85;
      const sp = (3.5 + Math.random() * 9) * up;
      s.p.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.3, 0));
      s.v.set(Math.cos(a) * sp, Math.sin(a) * sp + 1.5, 1 + Math.random() * 6);
      s.rot = Math.random() * 6.28;
      s.spin = (Math.random() - 0.5) * 18;
      s.s = 0.6 + Math.random() * 1.6;
    }
    shards.visible = streaks.visible = true;
  };

  // stúpajúce iskry
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS);
  const spawnSpark = (i: number, anyY: boolean) => {
    sparkPos[i * 3] = (Math.random() - 0.5) * 10;
    sparkPos[i * 3 + 1] = anyY ? (Math.random() - 0.5) * 9 : -4.6 - Math.random();
    sparkPos[i * 3 + 2] = -2 + Math.random() * 4;
    sparkVel[i] = 0.5 + Math.random() * 1.6;
  };
  for (let i = 0; i < SPARKS; i++) spawnSpark(i, true);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkTex = radialSprite("rgba(255,255,255,1)");
  const sparkMat = new THREE.PointsMaterial({ map: sparkTex, size: 0.14, color: new THREE.Color(2.4, 1.7, 0.7), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 2;
  root.add(sparks);
  disposables.push(sparkGeo, sparkTex, sparkMat);

  // post-processing: bloom
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.4, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ───── stav ───── */
  let phase: PackScenePhase = "idle";
  let phaseAt = 0;
  let tearProg = 0;
  let tearProgV = 0;
  let now = 0;
  let tilt = new THREE.Vector2();
  const tiltT = new THREE.Vector2();
  let viewW = 1;
  let viewH = 1;
  let focus: PackFocus | null = null;
  let packScale = 1;
  let revealV = 0;
  let launched = false;
  let disposed = false;
  let raf = 0;
  let last = performance.now();
  let boltClock = 0;

  const layout = () => {
    camera.aspect = viewW / viewH;
    camera.updateProjectionMatrix();
    const visH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const k = visH / viewH; // svetové jednotky na CSS px pri z = 0
    const f = focus ?? { cx: viewW / 2, cy: viewH / 2, w: viewW, h: viewH };
    packScale = Math.max(0.2, Math.min((f.h * 0.7) / PACK_H, (f.w * 0.6) / PACK_W) * k);
    root.position.set((f.cx - viewW / 2) * k, -(f.cy - viewH / 2) * k, 0);
    const bgH = 2 * 40 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 1.08;
    bg.scale.set(bgH * camera.aspect, bgH, 1);
    const fH = 2 * 1 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 1.2;
    flash.scale.set(fH * camera.aspect, fH, 1);
    bgU.uAspect.value = camera.aspect;
    bgU.uCenter.value.set(f.cx / viewW, 1 - f.cy / viewH);
    sparks.scale.setScalar(Math.max(1, (visH * camera.aspect) / 10));
  };

  const onLost = (e: Event) => {
    e.preventDefault();
    o.onLost?.();
  };
  o.canvas.addEventListener("webglcontextlost", onLost);

  const frame = (t: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = t;
      return;
    }
    if (med && t - last < 32) return;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    now += dt;
    const pt = now - phaseAt;
    bgU.uTime.value = now;
    auraU.uTime.value = now;

    tilt.lerp(tiltT, 1 - Math.pow(0.002, dt));
    tearProgV += (tearProg - tearProgV) * (1 - Math.pow(0.0004, dt));
    if (Math.abs(tearProg - tearProgV) < 0.001) tearProgV = tearProg;

    // pohyb balíčka
    const idleY = Math.sin(now * 1.15) * 0.07 * (1 - tearProgV * 0.7);
    let s = packScale;
    let z = 0;
    let jitter = 0;
    if (phase === "idle" && tearProgV > 0.004) {
      s *= 1 + 0.07 * tearProgV;
      z = 0.36 * tearProgV;
      jitter = 0.024 * tearProgV;
    } else if (phase === "charge") {
      const c = Math.max(tearProgV, easeOut(pt / 0.28));
      s *= 1 + 0.08 * c;
      z = 0.4 * c;
      jitter = 0.028 * c;
    } else if (phase === "tear") {
      const c = easeIn((pt - 0.1) / 0.34);
      s *= 1.08 * (1 - c);
      z = 0.4 + 1.4 * c;
    } else if (phase === "reveal") {
      s = 0;
    }
    pack.visible = s > 0.001;
    pack.scale.setScalar(Math.max(0.0001, s));
    pack.position.set((Math.random() - 0.5) * jitter, idleY + (Math.random() - 0.5) * jitter, z);
    pack.rotation.y = Math.sin(now * 0.7) * 0.3 + tilt.x * 0.45;
    pack.rotation.x = Math.sin(now * 0.53) * 0.08 - 0.05 - tilt.y * 0.3;
    pack.rotation.z = Math.sin(now * 0.41) * 0.03;
    glint.position.set(root.position.x + Math.sin(now * 0.9) * 2.4 * packScale, root.position.y + (0.9 + Math.cos(now * 0.6) * 1.2) * packScale, 2.6 * packScale);
    glint.intensity = 3.2 * packScale * packScale;

    // odtrhnutie prúžku (plynulo pri potiahnutí prstom + dokončenie pri tear) + ostré biele svetlo zo štrbiny
    if (phase === "tear" || phase === "reveal") {
      const c = Math.max(tearProgV, easeOut(pt / (TEAR_MS / 1000)));
      strip!.rotation.x = phase === "reveal" ? -2.2 : -2.2 * c;
      strip!.position.set(stripBase.x + 0.38 * c, stripBase.y + 0.55 * c + Math.max(0, pt - 0.15) * 2.5, stripBase.z - 0.4 * c);
      strip!.rotation.z = -0.52 * c;
      const g = phase === "reveal" ? 0 : Math.max(tearProgV, clamp01(pt / 0.08));
      glowMat.opacity = g * 0.62;
      beamU.uI.value = g * 0.85 * Math.max(0, 1 - Math.max(0, pt - 0.28) / 0.32);
      beam.scale.y = 0.2 + 3.8 * Math.max(tearProgV, easeOut(pt / 0.22));
      if (phase === "tear" && !launched && pt >= TEAR_MS / 1000) {
        launched = true;
        const o3 = new THREE.Vector3(0, seamY, 0.3);
        pack.localToWorld(o3);
        root.worldToLocal(o3);
        launchShards(o3);
      }
    } else if (tearProgV > 0.004) {
      const c = tearProgV;
      strip!.rotation.set(-1.65 * c, 0, -0.36 * c);
      strip!.position.set(stripBase.x + 0.28 * c, stripBase.y + 0.36 * c, stripBase.z - 0.25 * c);
      glowMat.opacity = clamp01(c * 0.8);
      beamU.uI.value = c * 0.8;
      beam.scale.y = 0.22 + 3.0 * c;
    } else {
      strip!.rotation.set(0, 0, 0);
      strip!.position.copy(stripBase);
      glowMat.opacity = 0;
      beamU.uI.value = phase === "charge" ? 0.24 * easeOut(pt / 0.28) : 0;
      beam.scale.y = 0.15;
    }

    // záblesk + trasenie kamery (~0,3 s)
    const ft = phase === "tear" ? pt - TEAR_MS / 1000 : -1;
    const fl = ft < 0 ? 0 : ft < 0.035 ? ft / 0.035 : Math.pow(Math.max(0, 1 - (ft - 0.035) / 0.25), 2.2);
    flashMat.opacity = fl * 0.42;
    bgU.uFlash.value = fl * 0.22;
    const shake = ft < 0 ? 0 : Math.max(0, 1 - ft / 0.32);
    camera.position.set((Math.random() - 0.5) * 0.32 * shake, (Math.random() - 0.5) * 0.32 * shake, CAM_Z);
    camera.rotation.z = (Math.random() - 0.5) * 0.03 * shake;
    bloom.strength = 0.32 + fl * 0.2 + tearProgV * 0.18 + (phase === "charge" ? 0.08 : 0) - revealV * 0.08;

    // odhalenie (jemnejšie 3D pozadie, aby popredné WWE reflektory/starburst/prstence vynikli)
    const wantReveal = phase === "reveal" ? 1 : phase === "tear" ? clamp01((pt - 0.2) / 0.55) : 0;
    revealV += (wantReveal - revealV) * (1 - Math.pow(0.02, dt));
    if (phase === "reveal" && revealV > 0.995) revealV = 1;
    bgU.uReveal.value = revealV * 0.42;
    auraU.uI.value = phase === "idle" ? 1 : phase === "charge" ? 1.15 : Math.max(0, 1.15 - pt * 4);
    sparkMat.opacity = 0.24 + 0.36 * revealV;
    sparkMat.color.setRGB(1.4 + revealV, 1.0 + revealV * 0.75, 1.6 - revealV * 0.9);
    for (let i = 0; i < SPARKS; i++) {
      sparkPos[i * 3 + 1]! += sparkVel[i]! * dt * (0.5 + revealV * 1.2);
      sparkPos[i * 3]! += Math.sin(now * 1.3 + i) * dt * 0.15;
      if (sparkPos[i * 3 + 1]! > 4.8) spawnSpark(i, false);
    }
    sparkGeo.attributes.position!.needsUpdate = true;

    // blesky
    const energy = phase === "charge" || tearProgV > 0.2 ? 1 : phase === "idle" ? 0 : -1;
    boltClock -= dt;
    for (const bl of bolts) {
      if (bl.life > 0) {
        bl.life -= dt;
        bl.mat.opacity = Math.min(1, 0.35 + (bl.life / bl.ttl) * 0.9) * (0.75 + Math.random() * 0.25);
        if (bl.life <= 0) bl.mesh.visible = false;
      }
    }
    if (energy >= 0 && boltClock <= 0) {
      const free = bolts.find((b) => b.life <= 0);
      if (free) strike(free, energy);
      boltClock = energy ? 0.025 + Math.random() * 0.04 : 0.05 + Math.random() * 0.12;
    }

    // črepy
    if (shards.visible) {
      let alive = 0;
      const life = clamp01(1 - (ft - 0) / 1.3);
      for (let i = 0; i < SHARDS; i++) {
        const sh = shardState[i]!;
        sh.v.multiplyScalar(Math.pow(0.35, dt));
        sh.v.y -= 2.2 * dt;
        sh.p.addScaledVector(sh.v, dt);
        sh.rot += sh.spin * dt;
        const sc = sh.s * life * (0.6 / Math.max(0.3, packScale / 0.9));
        dummy.position.copy(sh.p);
        dummy.rotation.set(sh.rot * 0.5, sh.rot * 0.3, sh.rot);
        dummy.scale.setScalar(Math.max(0.0001, sc) * 1.6);
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
        const speed = Math.hypot(sh.v.x, sh.v.y);
        const len = Math.min(2.4, speed * 0.16) * life;
        dummy.position.copy(sh.p).add(new THREE.Vector3(-sh.v.x, -sh.v.y, 0).normalize().multiplyScalar(len / 2));
        dummy.rotation.set(0, 0, Math.atan2(sh.v.y, sh.v.x));
        dummy.scale.set(Math.max(0.0001, len), 0.05 * sh.s * life + 0.0001, 1);
        dummy.updateMatrix();
        streaks.setMatrixAt(i, dummy.matrix);
        if (life > 0) alive++;
      }
      shards.instanceMatrix.needsUpdate = true;
      streaks.instanceMatrix.needsUpdate = true;
      shardMat.opacity = streakMat.opacity = life;
      if (!alive || phase !== "tear") shards.visible = streaks.visible = phase === "tear" && alive > 0;
    }

    composer.render(dt);
  };

  const api: PackScene = {
    setPhase(p) {
      if (p === phase) return;
      phase = p;
      phaseAt = now;
      if (p !== "tear") launched = p === "reveal" ? launched : false;
    },
    setTearProgress(p) {
      tearProg = clamp01(p);
    },
    setFocus(f) {
      focus = f;
      layout();
    },
    resize(w, h) {
      viewW = Math.max(1, w);
      viewH = Math.max(1, h);
      renderer.setSize(viewW, viewH, false);
      composer.setSize(viewW, viewH);
      layout();
    },
    pointer(nx, ny) {
      tiltT.set(nx, ny);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      o.canvas.removeEventListener("webglcontextlost", onLost);
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          /* nič */
        }
      }
      bg.geometry.dispose();
      (bg.material as THREE.Material).dispose();
      flash.geometry.dispose();
      flashMat.dispose();
      shards.dispose();
      streaks.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
  tilt = new THREE.Vector2();
  const r = o.canvas.getBoundingClientRect();
  api.resize(r.width, r.height);
  raf = requestAnimationFrame(frame);
  return api;
}
