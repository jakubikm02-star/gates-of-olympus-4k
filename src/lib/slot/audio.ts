/**
 * Sample bank: Mixkit (slot/thunder/whoosh) + Kenney Casino (CC0)
 * + Freesound LilMati coin05 (CC0). Pragmatic Play SFX are not used.
 * Synth fallbacks fire only if a buffer has not decoded yet.
 *
 * Node graph (master volume is the LAST stage, after every analyser tap):
 *
 *   one-shot / loop ▶ voice gain ─▶ cue[key] 0–2 ─▶ sfx ─┐
 *   synth music ─────────────────────────────────▶ music ┴▶ master (mute, 0.92) ▶ glue comp ─┐
 *   bed/zásah <audio> ─▶ MediaElementSource (mediaSource(el, key)) ─▶ cue[el:key] 0–2 ────────┤
 *                       └─ (4KA TV visualizer analyser taps here, before every volume) ─────  │
 *                                                                                             ▼
 *                                             out = audioOut(): volume Gain 0–2 ▶ limiter ▶ destination
 *
 * cue[key] is the per-sound slider, so effective = cue × master. Both are GLOBAL: set by the admin in
 * Settings, stored in Supabase public.sfx_volume, loaded by every client at start (100 % until then).
 * Analysers (e.g. the 4KA TV visualizer) tap `mediaSource(el)` or the voice gain, so they read
 * the signal before both the per-sound and the master volume. Nothing may connect to
 * ctx.destination directly, or it would skip the volume sliders: connect to audioOut() instead.
 * Fallback sounds are counted to the slot whose moment they play (withCue): e.g. zásah start
 * without its own upload plays the KONTROLA sample on the „Štart zásahu“ slider.
 *
 * Every sample voice also has its own "fader" gain (voice gain ▶ fader ▶ cue bus). The fader carries the
 * per-sound cut-off (Max. dĺžka) and fade-out ramp (lib/slot/cue-fade, global like the volumes: public.sfx_fade,
 * localStorage fallback) and the ramp used when a voice is stopped early, so nothing else that moves the voice
 * gain (spin energy, anticipation swell) can cancel it and no stop ends in a click.
 */

import { VIZ } from "./bed-viz.ts";
import { ADMIN_DENIED, PREVIEW_BUILD, adminRpc } from "./admin-rpc.ts";
import { SOUND_EVENTS, SOUND_EVENT_IDS } from "./sound-events.ts";
import { revPlan, revs } from "./live-rev.ts";
import { FILE_GAIN_MAX, SET_GAIN_MAX, clampGain, fileGain, setGain, trimGain, DEFAULT_SET, createSetRotation, emptySetup, isVariantKey, newVariantKey, parseSetup, pickFrom, playableSets, isSetSlot, setAntiSlot, slotHead, slotMembers, slotPool, slotTouched, variantsOf, type Pick, type SoundSetup, type Variant } from "./sound-sets.ts";
import { dropCache, readCache, writeCache } from "./local-cache.ts";
import { fxId, isLayerKey, newLayerKey, musicStart, parseFxMap, pickEffect, layerEdited, layerEnvelope, parseLayerTiming, scheduleLayerEnvelope, type LayerTiming, type FxEffect, type FxMap, type FxMusic, type FxSlot } from "./sound-fx.ts";
import { TAX_BUFF_CUE, TAX_DEBUFF_CUE, createTaxPlayer } from "./tax-cue.ts";
import { antiFallback, type AntiCue } from "./anticipation.ts";
import { CUE_WAIT_MS, cueRoute } from "./cue-ready.ts";
import { CAN_DROP_WINDOW_MS, CAN_STRIKE_GAP_MS, createSfxGate } from "./can-sfx.ts";
import {
  CUE_LEVEL_MAX,
  MASTER_KEY,
  clampCueLevel,
  directElementVolume,
  globalLevelsPayload,
  isLegacyVolumeKey,
  parseGlobalLevels,
} from "./cue-volume.ts";
import { rampOut, scheduleEnd } from "./voice-fade.ts";
import { b64Size, forgetCue, parseCueRows, pruneCues, readCue, writeCue, type CueRow } from "./sfx-cache.ts";
import { sfxPublicUrl, storagePathForRow } from "./sfx-storage.ts";
import {
  FADE_LOCAL_KEY,
  endPlan,
  fadePayload,
  isDefaultFade,
  normFade,
  parseFadeRows,
  payloadRows,
  sameFade,
  stopFadeSec,
  type CueFade,
} from "./cue-fade.ts";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfx: GainNode | null = null;
let music: GainNode | null = null;
let muted = false;
let musicTimer: number | null = null;
let whiteBuf: AudioBuffer | null = null;
let brownBuf: AudioBuffer | null = null;
let spinNodes: { stop: () => void; gain: GainNode } | null = null;
let anticipateNodes: { stop: () => void } | null = null;
let liveBed: { stop: () => void; duck: (amount: number) => void } | null = null;
let liveEl: HTMLAudioElement | null = null;
let loopKey: string | null = null;
let loopGen = 0;
let pendingLoop: "bed" | "zasah" | null = null;
const LIVE_VOL = 0.62;
let liveDuck = 1;
const playing: Partial<Record<string, { stop: () => void }>> = {};
const CUT_PREV = new Set(["win", "winFull", "payout", "bigwin", "tumble", "pop", "tableA", "tableB", "massive"]);
/** Player master volume, 0 … 2 (0 % … 200 %). Above 1 the limiter engages. */
export const VOLUME_MAX = 2;
/** Global master volume (admin-set, loaded from Supabase). These are the saved mix until the fetch returns. */
const DEFAULT_LEVELS: Record<string, number> = {
  _master: 2,
  anticipate: 1.1,
  anticipation2: 1.1,
  anticipation3: 1.1,
  bed: 0.69,
  collect: 0.1,
  fsStart: 0.34,
  harp: 0.5,
  koleso_bankrot: 0.11,
  koleso_solve: 0,
  kontrola: 1.46,
  land: 0.05,
  land2: 0.42,
  land3: 0.11,
  massive: 1.69,
  payout: 0,
  spin: 0.35,
  tableA: 0.59,
  tableB: 0.61,
  thunder: 0.8,
  ticketOk: 1.4,
  winFull: 1.5,
  zap: 2,
  zasah: 2,
  zNeutral: 2,
  zStart: 2,
  zTax: 2,
};
let volume = DEFAULT_LEVELS._master;
let out: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
const elSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
/** Which per-sound bus an element routed by mediaSource() feeds ("" = straight to out). */
const elRoute = new WeakMap<HTMLMediaElement, string>();
/** Global per-sound volume, 0 … 2 (missing = 100 %). */
const cueLevels: Record<string, number> = Object.fromEntries(
  Object.entries(DEFAULT_LEVELS).filter(([k]) => k !== "_master"),
);
/** Per-sound gain nodes: "fx:<key>" feeds sfx, "el:<key>" (HTMLAudio) feeds out. */
const cueBuses = new Map<string, GainNode>();
/** Slot that owns the sounds started right now (fallbacks play on the event's slider). */
let scope: string | null = null;
const volumeListeners = new Set<() => void>();
const bufs: Record<string, AudioBuffer> = {};
/** 4KA TV visualizer tap: read-only analyser on the bed loop. Never feeds the speakers. */
const VIZ_KEYS = new Set(["bed"]);
let vizAnalyser: AnalyserNode | null = null;
let vizSource: AudioNode | null = null;
const tappedEls = new WeakSet<HTMLAudioElement>();

/** Original bed.flac md5 from sfx_keys2. Recompressed to Opus/AAC; that upload still means "play the static pack file". */
const SHIPPED_FLAC_MD5: Record<string, string> = {
  bed: "524c7627642c2d8c122bf0dd7b2bdd21",
};

/**
 * Pack bed: Opus in .ogg (~128 kb/s stereo). AAC .m4a (~160 kb/s) when the browser cannot play
 * Opus-in-Ogg (Safari before 18.4 / older iOS). iOS Safari 18.4+ reports opus-in-ogg; everyone else
 * that lacks it gets m4a. Node (tests) defaults to .ogg.
 */
function bedPackUrl(): string {
  const v = "bed2";
  if (typeof Audio !== "undefined") {
    try {
      const probe = new Audio().canPlayType('audio/ogg; codecs="opus"');
      if (probe === "probably" || probe === "maybe") return `/sfx/pack/bed.ogg?v=${v}`;
    } catch {
      /* no Audio API */
    }
    return `/sfx/pack/bed.m4a?v=${v}`;
  }
  return `/sfx/pack/bed.ogg?v=${v}`;
}

const FILES: Record<string, string> = {
  spin: "/sfx/spin.mp3?v=trailer1",
  land: "/sfx/land.mp3?v=keys1",
  land2: "/sfx/land2.mp3?v=keys1",
  land3: "/sfx/land3.mp3?v=keys1",
  click: "/sfx/click.mp3",
  win: "/sfx/win.mp3?v=phaser1",
  winFull: "/sfx/pack/winFull.mp3?v=pack1",
  payout: "/sfx/pack/payout.mp3?v=pack1",
  coin: "/sfx/coin.mp3",
  ticketOk: "/sfx/pack/ticketOk.mp3?v=pack1",
  scatter: "/sfx/pack/scatter.mp3?v=pack1",
  collect: "/sfx/collect.mp3",
  tumble: "/sfx/tumble.mp3?v=mech1",
  pop: "/sfx/pop.mp3?v=pneumatic1",
  zap: "/sfx/pack/zap.mp3?v=pack1",
  electric: "/sfx/electric.mp3?v=park1",
  thunder: "/sfx/pack/thunder.mp3?v=pack1",
  bigwin: "/sfx/bigwin.mp3",
  tableA: "/sfx/pack/tableA.mp3?v=pack1",
  tableB: "/sfx/pack/tableB.mp3?v=pack1",
  siren: "/sfx/siren.mp3",
  harp: "/sfx/pack/harp.mp3?v=pack1",
  kontrola: "/sfx/pack/kontrola.mp3?v=pack1",
  fsStart: "/sfx/pack/fsStart.mp3?v=pack1",
  anticipate: "/sfx/pack/anticipate.flac?v=pack1",
  /** Anticipation 2 (5th–9th tease in a row without a bonus) and 3 (10th+). */
  anticipation2: "/sfx/pack/anticipation2.flac?v=pack1",
  anticipation3: "/sfx/pack/anticipation3.flac?v=pack1",
  can: "/sfx/can-open.mp3?v=open2",
  /** Blesk do plechovky: the bolt hits a winning can (activation). */
  can_lightning: "/sfx/pack/can_lightning.mp3?v=pack1",
  bed: bedPackUrl(),
  zasah: "/sfx/pack/zasah.mp3?v=pack1",
  /** Zásah one-shots. */
  zStart: "/sfx/pack/zStart.mp3?v=pack1",
  zTravel: "/sfx/pack/zTravel.mp3?v=pack1",
  zHit: "/sfx/pack/zHit.mp3?v=pack1",
  zFs: "/sfx/pack/zFs.mp3?v=pack1",
  zHeart: "",
  zEscape: "/sfx/pack/zEscape.mp3?v=pack1",
  zTax: "/sfx/pack/zTax.mp3?v=pack1",
  zNeutral: "/sfx/pack/zNeutral.mp3?v=pack1",
  /** MASÍVNA VÝHRA (250×+). */
  massive: "/sfx/pack/massive.flac?v=pack1",
  /** Ž-BOX (PAKEŤÁK). Synth when the file is empty. The roof can reuses Hrom + Plechovka. */
  zbox_beep: "/sfx/pack/zbox_beep.mp3?v=pack1",
  /** Sken zatvorenej schránky. Sloty 1–3 sa miešajú, slot 4 je ozvena na konci vlny. Súbory sú tie isté nahrávky ako v Supabase, takže sa nesťahujú znova. */
  zbox_scan: "/sfx/pack/zbox_scan.mp3?v=scan1",
  zbox_scan2: "/sfx/pack/zbox_scan2.mp3?v=scan1",
  zbox_scan3: "/sfx/pack/zbox_scan3.mp3?v=scan1",
  zbox_scan4: "/sfx/pack/zbox_scan4.mp3?v=scan1",
  zbox_open: "/sfx/pack/zbox_open.mp3?v=pack1",
  zbox_miss: "",
  /** DAŇOVÝ ÚRAD (−23 %) and BEZ DANE (+23 %): two recordings per slot, one picked at random (lib/slot/tax-cue). */
  taxDebuff: "/sfx/pack/taxDebuff.mp3?v=tax1",
  taxDebuff2: "/sfx/pack/taxDebuff2.mp3?v=tax1",
  taxBuff: "/sfx/pack/taxBuff.mp3?v=tax1",
  taxBuff2: "/sfx/pack/taxBuff2.mp3?v=tax1",
  /** PREPLATOK NA DANI: čvirikanie vtákov (Freesound 686635, CC0). Vlastný slot s hlasitosťou v ovládači. */
  birdsChirp: "/sfx/birds-chirp.mp3",
  zbox_slam: "/sfx/land2.mp3?v=keys1",
  zbox_full: "/sfx/pack/zbox_full.mp3?v=pack1",
  /** KOLESO NEŠŤASTIA. Effects: synth when empty (pointer tick, tile ding, buzzer), existing files otherwise. */
  koleso_tick: "",
  koleso_letter: "",
  koleso_miss: "",
  koleso_bankrot: "/sfx/table-b.mp3?v=fail1",
  koleso_solve: "/sfx/ticket-ok.mp3?v=garand1",
  /** Host lines (Peter Marcipán, fictional): original TTS takes v2 in public/sfx/koleso (scripts/koleso-vo/make_vo_v2.sh). */
  koleso_vo_welcome: "/sfx/pack/koleso_vo_welcome.mp3?v=pack1",
  koleso_vo_spin: "/sfx/pack/koleso_vo_spin.mp3?v=pack1",
  koleso_vo_bankrot: "/sfx/pack/koleso_vo_bankrot.mp3?v=pack1",
  koleso_vo_vowel: "/sfx/pack/koleso_vo_vowel.mp3?v=pack1",
  koleso_vo_solve: "/sfx/pack/koleso_vo_solve.mp3?v=pack1",
  koleso_vo_lost: "/sfx/pack/koleso_vo_lost.mp3?v=pack1",
  koleso_vo_tax: "/sfx/koleso/vo-tax.mp3?v=k2",
  koleso_vo_exek: "/sfx/pack/koleso_vo_exek.mp3?v=pack1",
  koleso_vo_courier: "/sfx/koleso/vo-courier.mp3?v=k2",
  koleso_vo_courier_vola: "/sfx/koleso/vo-courier-vola.mp3?v=k1",
  koleso_vo_extra: "/sfx/pack/koleso_vo_extra.mp3?v=pack1",
  koleso_vo_x2: "/sfx/pack/koleso_vo_x2.mp3?v=pack1",
  koleso_vo_none: "/sfx/pack/koleso_vo_none.mp3?v=pack1",
  koleso_vo_end: "/sfx/pack/koleso_vo_end.mp3?v=pack1",
};
/** Event slots (lib/slot/sound-events): empty until the admin uploads a file; until then they layer over the borrowed sound. */
const EVENT_KEYS = new Set<string>(SOUND_EVENT_IDS);
for (const id of SOUND_EVENT_IDS) FILES[id] = "";
/** Kópie na zariadení obsahujú len známe sloty: s novými slotmi sa raz obnovia. */
const REV_TAG = Object.keys(FILES).length + "x";
/**
 * ULT-212: Ovládač doplní sloty udalostí, ktoré pribudli v hre po vydaní APK (zo zoznamu v manifeste).
 * Správajú sa ako ostatné sloty udalostí: prázdne, kým správca nenahrá súbor, dovtedy hrajú požičaný zvuk.
 */
export function registerAdminEvents(ids: readonly string[]): number {
  let n = 0;
  for (const id of ids) {
    if (!/^ev_[A-Za-z0-9_-]{1,36}$/.test(id) || id in FILES) continue;
    FILES[id] = "";
    EVENT_KEYS.add(id);
    n++;
  }
  return n;
}

const CUE_MAX = 50 * 1024 * 1024;
const MUSIC_KEYS = new Set(["bed", "zasah"]);
const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";
const custom = new Set<string>();
const previewUrl: Record<string, string> = {};
const stored: Record<string, { bytes: ArrayBuffer; type: string }> = {};
const listeners = new Set<() => void>();
let io: Promise<void> = Promise.resolve();
/** Slots the server lists an upload for (sfx_keys), known before their bytes arrive. */
const remoteKeys = new Set<string>();
/** decodeAudioData in flight per slot (one per stored upload). */
const decoding: Partial<Record<string, Promise<void>>> = {};
/** Slots whose stored upload Web Audio could not decode (played through an <audio> element instead). */
const decodeFailed = new Set<string>();
/** Resolves once the short (non-music) uploads are on the device, or the hydrate gave up. */
let shortResolve: () => void = () => {};
const shortGate = new Promise<void>((resolve) => {
  shortResolve = resolve;
});
let shortSettled = false;
/** sfx_keys answered (remoteKeys is the full list from now on). */
let keysKnown = false;
function shortDone(): void {
  shortSettled = true;
  shortResolve();
}

function queue(task: () => Promise<void>): Promise<void> {
  const run = io.then(task, task);
  io = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function emitSfx(): void {
  for (const fn of listeners) fn();
}

export function subscribeSfx(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function cueMax(_key: string): number {
  return CUE_MAX;
}

function cueMaxLabel(_key: string): string {
  return "50 MB";
}

/** Built-in files already fetched by the preloader, as blob URLs: <audio> elements never touch the network in play. */
const localUrl: Record<string, string> = {};

export function cueSrc(key: string): string {
  return previewUrl[key] || localUrl[key] || FILES[key] || "";
}

export function isCustomCue(key: string): boolean {
  return custom.has(key) || shippedSame.has(key);
}

/** The slot's default file is one of the admin's uploads shipped with the site (public/sfx/pack/). */
function isPackDefault(key: string): boolean {
  return (FILES[key] || "").startsWith("/sfx/pack/");
}

/**
 * The slot has a real recording, not just a synth / borrowed fallback: an upload fetched from Supabase,
 * an upload byte-identical to the shipped file (served from Vercel, kept in `shippedSame`, never in `custom`),
 * or a shipped pack file (those are Martin's uploads). Every "own sound, else synth" branch asks this,
 * not `custom.has`: since the static-pack change a matching upload is never put into `custom`, so the
 * Ž-BOX scans / beep, the ZÁSAH one-shots and MASÍVNA fell back to synth beeps although the file was loaded.
 */
export function isRecordedCue(key: string): boolean {
  return custom.has(key) || shippedSame.has(key) || isPackDefault(key);
}

function sniffMime(bytes: ArrayBuffer, fallback: string): string {
  const u = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
  if (u.length >= 4 && u[0] === 0x66 && u[1] === 0x4c && u[2] === 0x61 && u[3] === 0x43) return "audio/flac";
  if (u.length >= 4 && u[0] === 0x4f && u[1] === 0x67 && u[2] === 0x67 && u[3] === 0x53) return "audio/ogg";
  if (u.length >= 12 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x41 && u[10] === 0x56 && u[11] === 0x45) return "audio/wav";
  if (u.length >= 3 && u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) return "audio/mpeg";
  if (u.length >= 2 && u[0] === 0xff && (u[1] & 0xe0) === 0xe0) return "audio/mpeg";
  if (fallback === "audio/x-flac" || fallback === "audio/flac") return "audio/flac";
  return fallback && fallback.startsWith("audio/") ? fallback : "audio/mpeg";
}

function mimeFromFile(file: File, bytes: ArrayBuffer): string {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() || "";
  const byExt: Record<string, string> = {
    flac: "audio/flac",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    opus: "audio/ogg",
    m4a: "audio/mp4",
    aac: "audio/aac",
    webm: "audio/webm",
  };
  return sniffMime(bytes, byExt[ext] || file.type);
}

function rememberPreview(key: string, bytes: ArrayBuffer, type: string): void {
  if (previewUrl[key]) URL.revokeObjectURL(previewUrl[key]);
  previewUrl[key] = URL.createObjectURL(new Blob([bytes.slice(0)], { type: type || "audio/mpeg" }));
}

async function sfxRpc(name: string, body: Record<string, unknown>, low = false): Promise<Response> {
  return fetch(`${SUPA_URL}/rest/v1/rpc/${name}`, {
    // Music blobs are tens of MB of base64; let the jackpot / board calls on the same host go first.
    ...(low ? ({ priority: "low" } as RequestInit) : {}),
    method: "POST",
    headers: {
      apikey: SUPA_ANON,
      Authorization: `Bearer ${SUPA_ANON}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function b64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** atob of a 19 MB bed is one long main-thread stall. Yield between chunks; Postgres base64 has newlines. */
async function b64ToBytesYield(b64: string): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let total = 0;
  const STEP = 256 * 1024;
  let carry = "";
  const take = (clean: string) => {
    if (!clean) return;
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    parts.push(bytes);
    total += bytes.length;
  };
  for (let i = 0; i < b64.length; i += STEP) {
    const clean = (carry + b64.slice(i, i + STEP)).replace(/\s+/g, "");
    const usable = clean.length - (clean.length % 4);
    take(clean.slice(0, usable));
    carry = clean.slice(usable);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  if (carry) take(carry);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out.buffer;
}

function fileToB64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || "");
      resolve(data.slice(data.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/* ---------- Uploaded cues (Supabase sfx_cue) ----------
   1. List: sfx_keys2 (key, mime, md5, len, path) when migrated, else sfx_keys (key, mime). Metadata only.
   2. A cue whose upload is byte-identical to the file shipped in public/sfx plays that static file:
      Vercel serves it with a year-long immutable cache, nothing comes from Supabase.
   3. Any other upload is downloaded once, and only if this slot needs it (remotePlan / pullCue):
      from the public Storage URL when `path` matches the md5, else sfx_audio (base64). Either way the
      bytes land in Cache Storage (sfx-cache.ts) and are not fetched again until the hash changes.
   The boot preloader (preloader.ts) drives step 3 before HRAŤ; nothing here downloads during play. */

/** Rows of the last listing; null = not listed yet. */
let cueRows: CueRow[] | null = null;
let listPromise: Promise<CueRow[] | null> | null = null;
/** Slots served from the static file because the upload equals it (shown as uploaded in the admin panel). */
const shippedSame = new Set<string>();
/** md5 of static files by path, injected by the preloader from the build (virtual:park-public-assets). */
let staticMd5: Record<string, string> = {};
let staticSize: Record<string, number> = {};
/** Network fetches of uploads (for tests / the debug HUD). */
export const sfxNet = { listed: 0, downloaded: 0, cacheHits: 0, shipped: 0, bytes: 0 };

export function setShippedSfx(md5ByPath: Record<string, string>, sizeByPath: Record<string, number> = {}): void {
  staticMd5 = md5ByPath || {};
  staticSize = sizeByPath || {};
}

const KEYS2_OFF = "parkizmus-sfx-keys2-off";

function keys2Off(): boolean {
  try {
    const t = Number(localStorage.getItem(KEYS2_OFF) || 0);
    return t > 0 && Date.now() - t < 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/** sfx_keys2 when the migration is in (404 remembered for a day), else sfx_keys. null = Supabase unreachable. */
const SFX_META_TTL_MS = 6 * 60 * 60 * 1000;
const SFX_LIST_CACHE_KEY = "parkizmus-cache-sfx-list-v1";
const SFX_VOL_CACHE_KEY = "parkizmus-cache-sfx-vol-v1";
const SFX_FADE_SYNC_KEY = "parkizmus-cache-sfx-fade-sync-v1";


/* ---------- Viac zvukov v slote a bonusové sety (lib/slot/sound-sets) ----------
   Pridané zvuky ležia v sfx_cue pod kľúčmi xv_*. Do FILES nepatria: hrajú cez hlasitosť a fade svojho slotu.
   Kým nie je nič nastavené, setupLive je false a prehrávanie ide pôvodnou cestou. */
const SETUP_CACHE_KEY = "parkizmus-cache-sfx-setup-v1";
const SET_PICK_KEY = "parkizmus-bonus-set-v1";
const FX_CACHE_KEY = "parkizmus-cache-sfx-fx-v1";
let fxMap: FxMap = {};
let fxFiles: Record<string, { label: string; dur: number | null; gain: number }> = {};
let fxPromise: Promise<void> | null = null;
let fxMissing = false;
const fxLast: Record<string, string> = {};
/** Posledné vybrané efekty (testy a ladenie). */
export const fxLog: { slot: string; set: number; effect: number; id: string; layers: string[] }[] = [];
let setup: SoundSetup = emptySetup();
let setupLive = false;
let setupState: "unknown" | "ok" | "missing" | "down" = "unknown";
let setupPromise: Promise<void> | null = null;
const touched = new Set<string>();
const variantByKey = new Map<string, Variant>();
const lastPick: Record<string, string> = {};
/** Zdroj vybraný vopred (rodina slotov, set, náhľad v ovládači). */
let pinned: Pick | null = null;
/** Náhľad v ovládači hrá presne ten zvuk, ktorý admin zvolil. */
let rawPlay = false;
let inBonus = false;
let adminMode = false;
const rotation = createSetRotation({
  load: () => readCache<number>(SET_PICK_KEY, Infinity)?.value ?? null,
  save: (id) => writeCache(SET_PICK_KEY, id),
});
/** Posledné rozhodnutia prehrávača (ladenie a testy). */
export const soundLog: { what: string; set: number; slot: string; src: string }[] = [];
function logSound(what: string, slot: string, src: string): void {
  soundLog.push({ what, set: rotation.current, slot, src });
  if (soundLog.length > 60) soundLog.shift();
}

function applySetup(next: SoundSetup): void {
  setup = next;
  touched.clear();
  variantByKey.clear();
  for (const v of next.variants) {
    if (!(v.slot in FILES)) continue;
    variantByKey.set(v.key, v);
    if (v.slot === "bed") MUSIC_KEYS.add(v.key);
  }
  for (const k of Object.keys(FILES)) if (slotTouched(next, k)) touched.add(k);
  setupLive = touched.size > 0;
  syncTrims();
  // Rozohraný bonus dohrá so svojím setom, pokiaľ ten set ešte existuje.
  if (!(inBonus && next.sets.some((s) => s.id === rotation.current))) rotation.update(playableSets(next));
}


/* Hlasitosť setu × hlasitosť súboru. Pri 100 % sa do grafu nič nepridáva. */
interface Trim { src: string; set: number; bus: string; node?: GainNode }
const gainDraft = { sets: new Map<number, number>(), files: new Map<string, number>() };
let trimLive = false;
let trimBoost = false;
/** Set, v ktorého mene sa práve spúšťa zvuk (0 = mimo setu). */
let trimSet = 0;
const liveTrims = new Set<Trim>();
const elTrim = new WeakMap<HTMLMediaElement, Trim>();

export function getSetGain(id: number): number { return gainDraft.sets.get(id) ?? setGain(setup, id); }
export function getFileGain(src: string): number { return gainDraft.files.get(src) ?? fileGain(setup, src); }
const trimOf = (t: Trim): number => trimGain(getCueLevel(t.bus), t.set ? getSetGain(t.set) : 1, getFileGain(t.src));
function makeTrim(src: string, bus: string, set: number): Trim | null {
  if (!trimLive && !adminMode) return null;
  const t = { src, set, bus };
  return adminMode || trimOf(t) !== 1 ? t : null;
}
function trimNode(t: Trim, dest: AudioNode): GainNode {
  const g = ctx!.createGain();
  g.gain.value = trimOf(t);
  g.connect(dest);
  t.node = g;
  liveTrims.add(t);
  return g;
}
function syncTrims(): void {
  const all = [...setup.sets.map((s) => getSetGain(s.id)), ...setup.variants.map((v) => getFileGain(v.key)), ...Object.keys(setup.slots).map(getFileGain), ...gainDraft.files.values()];
  trimLive = all.some((g) => g !== 1);
  const boost = all.some((g) => g > 1);
  if (boost !== trimBoost) { trimBoost = boost; if (ctx) tuneLimiter(ctx.currentTime); }
  if (ctx) for (const t of liveTrims) t.node?.gain.setTargetAtTime(trimOf(t), ctx.currentTime, 0.03);
}
function elVolume(el: HTMLMediaElement, level: number, cue: string): number {
  const t = elTrim.get(el);
  if (!t || elSources.has(el)) return elementVolume(el, level, cue);
  return elementVolume(el, level * trimOf(t), cue);
}
/** Kam vedie zdroj elementu: zbernica slotu, pri úprave hlasitosti cez vlastný stupeň. */
function elDest(el: HTMLMediaElement, cue: string): AudioNode | null {
  const t = elTrim.get(el);
  if (t?.node) return t.node;
  const bus = cueBus(cue, true);
  return t && bus ? trimNode(t, bus) : bus;
}

export function getSoundSetup(): SoundSetup { return setup; }
export function soundSetupState(): typeof setupState { return setupState; }
export function currentBonusSet(): number { return rotation.current; }
/** Koniec bonusu: vylosuje set pre ďalšie čakanie aj ďalší bonus. */
export function rerollBonusSet(): number {
  inBonus = false;
  rotation.update(playableSets(setup));
  const id = rotation.reroll();
  logSound("reroll", "", String(id));
  return id;
}

async function fetchSetup(force: boolean): Promise<void> {
  const kept = readCache<SoundSetup>(SETUP_CACHE_KEY, SFX_META_TTL_MS);
  const cached = kept ? parseSetup(kept.value) : null;
  if (cached && setupState === "unknown") applySetup(cached);
  const r = await revs();
  if (r && r.sets === undefined) {
    setupState = "missing";
    if (adminMode) localPreview = true;
    if (kept) { dropCache(SETUP_CACHE_KEY); applySetup(emptySetup()); }
    return;
  }
  if (!r && !force) {
    setupState = cached ? "ok" : "down";
    return;
  }
  const plan = await revPlan("sets", cached ? kept : null, { force });
  if (plan.skip && cached) { applySetup(cached); setupState = "ok"; return; }
  try {
    const res = await sfxRpc("sfx_setup", {});
    if (res.status === 404) { setupState = "missing"; if (adminMode) localPreview = true; return; }
    const next = res.ok ? parseSetup(await res.json()) : null;
    if (!next) { setupState = cached && !force ? "ok" : "down"; return; }
    writeCache(SETUP_CACHE_KEY, next);
    plan.done();
    applySetup(next);
    setupState = "ok";
  } catch {
    setupState = cached && !force ? "ok" : "down";
  }
}
function loadSetup(force = false): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (force || !setupPromise) setupPromise = fetchSetup(force).catch(() => { setupState = "down"; });
  if (force || !fxPromise) fxPromise = fetchFx().catch(() => {});
  return setupPromise;
}

function applyFx(raw: unknown): void {
  const r = raw && typeof raw === "object" ? (raw as { slots?: unknown; files?: unknown }) : {};
  fxMap = parseFxMap(r.slots);
  fxFiles = {};
  for (const f of Array.isArray(r.files) ? r.files : []) {
    const x = f as Record<string, unknown>;
    if (typeof x.key === "string" && isLayerKey(x.key)) fxFiles[x.key] = { label: typeof x.label === "string" ? x.label : "", dur: typeof x.dur === "number" ? x.dur : null, gain: typeof x.gain === "number" ? x.gain : 1 };
  }
  for (const k of Object.keys(fxFiles)) MUSIC_KEYS.has(k);
  emitSfx();
}

async function fetchFx(): Promise<void> {
  const kept = readCache<unknown>(FX_CACHE_KEY, 0);
  if (kept && !Object.keys(fxMap).length) applyFx(kept.value);
  try {
    const res = await sfxRpc("sfx_fx", {});
    if (res.status === 404) { fxMissing = true; if (kept) { dropCache(FX_CACHE_KEY); applyFx({}); } return; }
    if (!res.ok) return;
    const raw = await res.json();
    fxMissing = false;
    writeCache(FX_CACHE_KEY, raw);
    applyFx(raw);
  } catch { /* ostáva kópia */ }
}

export function getFxMap(): FxMap { return fxMap; }
export function fxAvailable(): boolean { return !fxMissing; }
export function getFxFiles(): typeof fxFiles { return fxFiles; }
export function getFxSlot(slot: string, set = DEFAULT_SET): FxSlot | null { return fxMap[fxId(slot, set)] ?? null; }

/** Efekt slotu pre toto spustenie, alebo null keď slot nemá uložené efekty. */
function fxPick(name: string, set: number): { fx: FxSlot; e: FxEffect; i: number } | null {
  if (rawPlay) return null;
  const head = slotHead(name);
  const fx = fxMap[fxId(head, set)] ?? (set !== DEFAULT_SET ? fxMap[fxId(head, DEFAULT_SET)] : undefined);
  if (!fx || !fx.effects.some((e) => e.layers.length)) return null;
  const id = fxId(head, fx.set);
  const e = pickEffect(fx.effects, fxLast[id]);
  if (!e) return null;
  fxLast[id] = e.id;
  const i = fx.effects.indexOf(e);
  fxLog.push({ slot: head, set: fx.set, effect: i + 1, id: e.id, layers: e.layers.map((l) => l.src) });
  if (fxLog.length > 60) fxLog.shift();
  logSound("effect", head, "Efekt " + (i + 1));
  return { fx, e, i };
}

type FxHandle = { stop: () => void; gain: GainNode } | null;
function playFxEffect(name: string, e: FxEffect, opts: PlayOpts, fxMusic: FxMusic | null = null): FxHandle {
  if (!ctx) return null;
  const base = opts.when ?? ctx.currentTime;
  const handles: { stop: () => void; gain: GainNode }[] = [];
  let longest = 0;
  for (const l of e.layers) {
    const synth = defaultSynth(l.src);
    if (synth) {
      const delay = Math.max(0, (base - ctx.currentTime) * 1000) + l.offsetMs;
      const h = playSynthLayer(name, l.src, synth, l.gain * (fxFiles[l.src]?.gain ?? 1), delay < 35 ? 0 : delay, l);
      if (h) { handles.push(h); longest = Math.max(longest, l.offsetMs / 1000 + synthLayerSeconds(l)); }
      continue;
    }
    const from = layerSrc(l.src);
    if (!(from in FILES) && !custom.has(from) && !bufs[from]) {
      if (remoteKeys.has(from)) void decodeLater(from);
      continue;
    }
    const b = bufs[from];
    const offset = opts.loop && fxMusic?.randomStart && b ? musicStart(fxMusic, b.duration) : 0;
    const h = playBufFrom(name, from, { ...opts, offset, layer: l, gain: (opts.gain ?? 0.85) * l.gain * (fxFiles[from]?.gain ?? 1), when: base + l.offsetMs / 1000, onEnded: undefined });
    const edited = layerEdited(l);
    const seconds = b ? (edited ? layerEnvelope(l, b.duration, opts.rate ?? 1).duration : b.duration) : (l.lengthMs ?? (fxFiles[from]?.dur ? fxFiles[from]!.dur! * 1000 : 0)) / 1000;
    if (h) { handles.push(h); longest = Math.max(longest, l.offsetMs / 1000 + seconds); }
  }
  if (opts.onEnded) window.setTimeout(opts.onEnded, Math.max(0, longest * 1000));
  if (!handles.length) return { stop: () => {}, gain: ctx.createGain() };
  return { gain: handles[0].gain, stop: () => { for (const h of handles) h.stop(); } };
}

const EVENT_BASE = new Map(SOUND_EVENTS.map((e) => [e.id, e.base]));
/** Vrstva ukazuje na slot bez vlastného súboru: hrá sa zvuk, ktorý slot požičiava (napr. hrom). */
function layerSrc(src: string): string {
  if (bufs[src] || custom.has(src) || stored[src] || remoteKeys.has(src)) return src;
  const base = EVENT_BASE.get(src);
  if (base && (bufs[base] || base in FILES)) return base;
  return src;
}
/** Predvolený syntetický zvuk slotu, ktorý nemá vlastnú nahrávku. */
function defaultSynth(key: string): (() => void) | null {
  if (custom.has(key) || stored[key] || remoteKeys.has(key)) return null;
  if (EVENT_KEYS.has(key)) {
    const run = EVENT_PREVIEW[key];
    if (!run) return null;
    const base = EVENT_BASE.get(key);
    if (!base) return run;
    // Požičaný slot môže byť sám syntetický.
    if (base !== key && (SYNTH_PREVIEW[base] || base === "zHeart" || (EVENT_KEYS.has(base) && !EVENT_BASE.get(base)))) return run;
    return null;
  }
  if (isRecordedCue(key)) return null;
  if (SYNTH_PREVIEW[key]) return SYNTH_PREVIEW[key];
  if (key === "zHeart") return previewHeartbeat;
  return null;
}

let synthTap: ((from: AudioNode, to: AudioNode) => AudioNode) | null = null;
let synthConnectPatched = false;
let synthLater: ((cb: () => void) => () => void) | null = null;

function synthTimeout(cb: () => void, ms: number): void {
  window.setTimeout(synthLater ? synthLater(cb) : cb, ms);
}

/**
 * Syntetický zvuk ako vrstva: jeho výstup presmerujem cez vlastnú hlasitosť vrstvy.
 * Zbernice slotov ostávajú zapojené ako predtým.
 */
function synthLayerSeconds(l: LayerTiming): number {
  const t = parseLayerTiming(l);
  return t.lengthMs !== null ? t.lengthMs / 1000 : layerEdited(l) ? Math.max(1.2, (t.fadeInMs + t.fadeOutMs) / 1000) : 1;
}

function playSynthLayer(name: string, key: string, run: () => void, gain: number, delayMs: number, timing?: LayerTiming): { stop: () => void; gain: GainNode } | null {
  if (!ctx || !sfx) return null;
  const ac = ctx;
  const g = ac.createGain();
  const got: { stop: () => void }[] = [];
  const taps: GainNode[] = [];
  const envNodes: GainNode[] = [];
  let synthStart = 0;
  let synthEndTimer = 0;
  let stopped = false;
  if (!synthConnectPatched && typeof AudioNode !== "undefined") {
    synthConnectPatched = true;
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, dest: AudioNode | AudioParam, ...rest: number[]) {
      if (synthTap && dest instanceof AudioNode) dest = synthTap(this, dest);
      return Reflect.apply(orig, this, [dest, ...rest]);
    } as typeof AudioNode.prototype.connect;
  }
  const sources = new Map<AudioNode, GainNode>();
  const route = (fn: () => void) => {
    if (stopped || ctx !== ac) return;
    const prevTap = synthTap, prevCapture = capture, prevRaw = rawPlay, prevScope = scope, prevLater = synthLater;
    synthTap = (from, to) => {
      const buses = new Set<AudioNode>(cueBuses.values());
      if (sfx) buses.add(sfx);
      if (music) buses.add(music);
      if (out) buses.add(out);
      if (buses.has(from) || taps.includes(from as GainNode) || envNodes.includes(from as GainNode) || !buses.has(to)) return to;
      let t = sources.get(to);
      if (!t) {
        t = ac.createGain();
        t.gain.value = gain;
        sources.set(to, t);
        taps.push(t);
        if (timing && layerEdited(timing)) {
          const lf = ac.createGain();
          envNodes.push(lf);
          const tm = parseLayerTiming(timing);
          const length = synthLayerSeconds(timing);
          const e = layerEnvelope({ ...tm, trimStartMs: 0, lengthMs: tm.lengthMs }, length);
          if (tm.lengthMs === null && tm.fadeOutMs === 0) e.fadeOut = 0;
          scheduleLayerEnvelope(lf.gain, e, synthStart, tm.lengthMs === null && tm.fadeOutMs === 0);
          t.connect(lf);
          lf.connect(to);
        } else t.connect(to);
      }
      return t;
    };
    capture = got;
    rawPlay = true;
    scope = name;
    synthLater = (cb) => () => route(cb);
    try {
      withEvent(name, fn);
    } finally {
      synthTap = prevTap;
      capture = prevCapture;
      rawPlay = prevRaw;
      scope = prevScope;
      synthLater = prevLater;
    }
  };
  const fire = () => {
    synthStart = ac.currentTime;
    route(run);
    if (timing && parseLayerTiming(timing).lengthMs !== null) {
      synthEndTimer = window.setTimeout(() => {
        for (const h of got) h.stop();
        for (const n of envNodes) try { n.disconnect(); } catch { /* */ }
      }, (parseLayerTiming(timing).lengthMs ?? 0) + 30);
    }
  };
  let timer = 0;
  if (delayMs > 0) timer = window.setTimeout(fire, delayMs);
  else fire();
  return {
    gain: g,
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      window.clearTimeout(synthEndTimer);
      for (const h of got) h.stop();
      window.setTimeout(() => { for (const n of envNodes) try { n.disconnect(); } catch { /* */ } }, 80);
      for (const t of taps) {
        try {
          t.gain.cancelScheduledValues(ac.currentTime);
          t.gain.setValueAtTime(t.gain.value, ac.currentTime);
          t.gain.linearRampToValueAtTime(0, ac.currentTime + 0.03);
        } catch { /* */ }
      }
      window.setTimeout(() => { for (const t of taps) try { t.disconnect(); } catch { /* */ } }, 80);
    },
  };
}

/** Hudba sa bežne nedekóduje (hrá cez <audio>). Pre efekty ju dekódujeme až pri použití. */
async function ensureFxBuffer(key: string): Promise<void> {
  if (bufs[key] || !ctx) return;
  try {
    if (stored[key]) { bufs[key] = await ctx.decodeAudioData(stored[key].bytes.slice(0)); return; }
    if (!custom.has(key) && remoteKeys.has(key)) {
      const row = (cueRows || []).find((r) => r.key === key);
      if (row) await pullCue(row);
      const got = stored[key] as { bytes: ArrayBuffer } | undefined; if (got) { bufs[key] = await ctx.decodeAudioData(got.bytes.slice(0)); return; }
    }
    const url = cueSrc(key);
    if (!url || custom.has(key)) return;
    const raw = await fetchBuiltin(url);
    if (!bufs[key]) bufs[key] = await ctx.decodeAudioData(raw.slice(0));
  } catch { /* vrstva ostane tichá */ }
}

function decodeLater(key: string): void {
  if (MUSIC_KEYS.has(key) || !remotePlan().some((r) => r.key === key)) { void ensureFxBuffer(key); return; }
  const row = remotePlan().find((r) => r.key === key);
  if (!row) return;
  void pullCue(row).then(() => decodeCustom(key)).catch(() => {});
}

/** Hra sťahuje len zvuky bežných slotov a aktívnych setov. Ovládač potrebuje všetky. */
function wantVariant(key: string): boolean {
  const v = variantByKey.get(key);
  if (!v) return false;
  return adminMode || v.set === DEFAULT_SET || rotation.ids.includes(v.set) || v.set === rotation.current;
}

const srcReady = (src: string): boolean => (MUSIC_KEYS.has(src) ? Boolean(cueSrc(src)) && (src in FILES || custom.has(src)) : Boolean(bufs[src]) || custom.has(src));
/** Pôvodný zvuk slotu je skutočná nahrávka, ktorá môže byť v mixe s pridanými. */
const OWN_ONLY = new Set(["zStart", "zTravel", "zHit", "zFs", "zHeart", "zEscape", "zTax", "zNeutral", "massive", "zbox_beep", "zbox_scan", "zbox_scan2", "zbox_scan3", "zbox_scan4", "zbox_miss", "taxDebuff", "taxDebuff2", "taxBuff", "taxBuff2", "koleso_tick", "koleso_letter", "koleso_miss", "anticipation2", "anticipation3"]);
export function hasPrimarySound(key: string): boolean {
  if (EVENT_KEYS.has(key)) return custom.has(key) || remoteKeys.has(key);
  if (OWN_ONLY.has(key)) return isRecordedCue(key) || remoteKeys.has(key);
  return Boolean(cueSrc(key)) || remoteKeys.has(key);
}
function livePool(key: string, set = DEFAULT_SET): Pick[] {
  return slotPool(setup, key, set).filter((p) => !(p.src in FILES) || hasPrimarySound(p.src));
}
/** Slot, z ktorého admin odstránil všetky zvuky. */
function slotSilent(key: string): boolean {
  return touched.has(key) && slotMembers(key).some((k) => setup.slots[k]?.off) && livePool(key).length === 0;
}
function extraReady(key: string): boolean {
  return touched.has(key) && variantsOf(setup, key).some((v) => srcReady(v.key));
}
function choose(key: string, set = DEFAULT_SET): Pick | null {
  const id = set + ":" + slotHead(key);
  const p = pickFrom(livePool(key, set).filter((x) => srcReady(x.src)), lastPick[id]);
  if (p) lastPick[id] = p.src;
  return p;
}
/** Rodina slotov s úpravami vyberá rovnomerne zo všetkých zvukov. */
function familyPick(key: string): Pick | null {
  return setupLive && !rawPlay && touched.has(key) ? choose(key) : null;
}
function withPin<T>(p: Pick | null, fn: () => T): T {
  if (!p) return fn();
  const prev = pinned;
  pinned = p;
  try { return fn(); } finally { pinned = prev; }
}
function eventOwned(id: string): boolean {
  if (setupLive && touched.has(id)) return slotSilent(id) || extraReady(id) || (custom.has(id) && !setup.slots[id]?.off);
  return custom.has(id);
}
function recordedNow(key: string): boolean {
  return (setupLive && touched.has(key) && (slotSilent(key) || extraReady(key))) || isRecordedCue(key);
}
function anyBuf(key: string): AudioBuffer | undefined {
  if (setupLive && touched.has(key)) {
    for (const p of livePool(key)) if (bufs[p.src]) return bufs[p.src];
    return undefined;
  }
  return bufs[key];
}

function applyCueRows(rows: CueRow[]): CueRow[] {
  cueRows = rows;
  remoteKeys.clear();
  for (const row of rows) {
    if (shipsAsFile(row)) {
      shippedSame.add(row.key);
      sfxNet.shipped += 1;
    } else remoteKeys.add(row.key);
  }
  keysKnown = true;
  void pruneCues(rows.filter((r) => !shipsAsFile(r)));
  return rows;
}

export function listCues(force = false): Promise<CueRow[] | null> {
  if (!force && cueRows) return Promise.resolve(cueRows);
  if (force) {
    cueRows = null;
    listPromise = null;
    dropCache(SFX_LIST_CACHE_KEY);
  }
  if (!listPromise) {
    listPromise = (async () => {
      await loadSetup(force);
      const kept = readCache<CueRow[]>(SFX_LIST_CACHE_KEY, 0);
      const plan = await revPlan("cues", kept && Array.isArray(kept.value) ? kept : null, { force, tag: REV_TAG });
      if (plan.skip && kept) return applyCueRows(kept.value);
      let res: Response | null = null;
      if (!keys2Off()) {
        res = await sfxRpc("sfx_keys2", {});
        if (res.status === 404) {
          try {
            localStorage.setItem(KEYS2_OFF, String(Date.now()));
          } catch {
            /* ignore */
          }
          res = null;
        } else if (!res.ok) res = null; // a 5xx on the new listing: use the old one this time, try keys2 next visit
      }
      const versioned = Boolean(res);
      if (!res) res = await sfxRpc("sfx_keys", {});
      if (!res.ok) throw new Error(`sfx_keys ${res.status}`);
      const rows = parseCueRows(await res.json(), (k) => k in FILES || isVariantKey(k) || isLayerKey(k));
      sfxNet.listed += 1;
      writeCache(SFX_LIST_CACHE_KEY, rows);
      if (versioned) plan.done();
      return applyCueRows(rows);
    })().catch(() => {
      listPromise = null;
      const fallback = readCache<CueRow[]>(SFX_LIST_CACHE_KEY, 30 * 24 * 60 * 60 * 1000);
      if (fallback?.value && Array.isArray(fallback.value)) return applyCueRows(fallback.value);
      return null;
    });
  }
  return listPromise;
}

/** The upload of this slot is the very file shipped in public/sfx: play the static file instead. */
export function shipsAsFile(row: CueRow): boolean {
  const url = FILES[row.key];
  if (!url) return false;
  const path = url.split("?")[0];
  if (row.v) {
    const v = row.v.toLowerCase();
    if (staticMd5[path] && staticMd5[path] === v) return true;
    // Pack music recompressed (flac → opus/aac): server may still list the old flac md5.
    if (SHIPPED_FLAC_MD5[row.key] === v && path.startsWith("/sfx/pack/")) return true;
    return false;
  }
  // No md5 (sfx_keys2 missing or failing, old listing): we cannot prove the upload equals the shipped file, so the
  // upload wins and is downloaded (then kept in Cache Storage). A guess here silently hid re-uploads.
  return false;
}

/** Expected download size of an upload (progress bar). Storage sends raw bytes; the RPC sends base64. */
export function cueBytesHint(row: CueRow): number {
  if (row.len && storagePathForRow(row)) return row.len;
  if (row.len) return b64Size(row.len);
  return 160 * 1024;
}

/** Built-in files (path → bytes) the game plays given the current listing: every slot not served by an upload. */
export function builtinPlan(): { key: string; url: string; bytes: number; music: boolean }[] {
  const out: { key: string; url: string; bytes: number; music: boolean }[] = [];
  for (const [key, url] of Object.entries(FILES)) {
    if (!url || custom.has(key) || remoteKeys.has(key)) continue;
    out.push({ key, url, bytes: staticSize[url.split("?")[0]] || 0, music: MUSIC_KEYS.has(key) });
  }
  return out;
}

/** Uploads to fetch from Supabase / Cache Storage (not shipped as a file). */
export function remotePlan(): CueRow[] {
  return (cueRows || []).filter((r) => remoteKeys.has(r.key) && (r.key in FILES || wantVariant(r.key) || isLayerKey(r.key)));
}

function acceptCue(key: string, bytes: ArrayBuffer, type: string): void {
  stored[key] = { bytes, type };
  delete decoding[key];
  decodeFailed.delete(key);
  custom.add(key);
  rememberPreview(key, bytes, type);
}

async function readBody(res: Response, onBytes?: (n: number) => void): Promise<Uint8Array> {
  if (!res.body || typeof res.body.getReader !== "function") {
    const buf = new Uint8Array(await res.arrayBuffer());
    onBytes?.(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.byteLength;
      onBytes?.(total);
    }
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

/** Same md5 already on the device under another slot (ticketOk = zbox_full): reuse, do not download twice. */
const byHash = new Map<string, { bytes: ArrayBuffer; type: string }>();

/**
 * One upload onto the device: Cache Storage first, else the public Storage object (when `path` is the
 * current md5), else sfx_audio (base64). Throws on a network / server failure so the preloader can retry.
 * `signal` aborts a stalled download. A missing object falls through to the RPC instead of failing the slot.
 */
const pulling = new Map<string, Promise<void>>();

/** Súbežné požiadavky na ten istý súbor (aj pod iným slotom) zdieľajú jedno sťahovanie. */
export async function pullCue(row: CueRow, onBytes?: (n: number) => void, signal?: AbortSignal): Promise<void> {
  if (custom.has(row.key) && stored[row.key]) return;
  const id = row.v || "k:" + row.key;
  const running = pulling.get(id);
  if (running) {
    await running.catch(() => {});
    if (custom.has(row.key) && stored[row.key]) return;
  }
  const p = pullCueOnce(row, onBytes, signal);
  pulling.set(id, p);
  try {
    await p;
  } finally {
    if (pulling.get(id) === p) pulling.delete(id);
  }
}

async function pullCueOnce(row: CueRow, onBytes?: (n: number) => void, signal?: AbortSignal): Promise<void> {
  const key = row.key;
  if (custom.has(key) && stored[key]) return;
  const twin = row.v ? byHash.get(row.v) : undefined;
  if (twin) {
    acceptCue(key, twin.bytes, twin.type);
    return;
  }
  const hit = await readCue(row);
  if (hit) {
    sfxNet.cacheHits += 1;
    acceptCue(key, hit.bytes, sniffMime(hit.bytes, hit.type));
    if (row.v) byHash.set(row.v, { bytes: hit.bytes, type: hit.type });
    onBytes?.(cueBytesHint(row));
    return;
  }
  const cdnPath = storagePathForRow(row);
  if (cdnPath) {
    try {
      const cdn = await fetch(sfxPublicUrl(SUPA_URL, cdnPath), { method: "GET", signal, cache: "force-cache" });
      if (cdn.ok) {
        const raw = await readBody(cdn, onBytes);
        if (raw.byteLength >= 8) {
          sfxNet.downloaded += 1;
          sfxNet.bytes += raw.byteLength;
          const bytes = new ArrayBuffer(raw.byteLength);
          new Uint8Array(bytes).set(raw);
          const type = sniffMime(bytes, row.mime || "");
          acceptCue(key, bytes, type);
          if (row.v) byHash.set(row.v, { bytes, type });
          await writeCue(row, bytes, type);
          return;
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  const res = await fetch(`${SUPA_URL}/rest/v1/rpc/sfx_audio`, {
    method: "POST",
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_key: key }),
    signal,
  });
  if (!res.ok) throw new Error(`sfx_audio ${key} ${res.status}`);
  const raw = await readBody(res, onBytes);
  sfxNet.downloaded += 1;
  sfxNet.bytes += raw.byteLength;
  const b64 = JSON.parse(new TextDecoder().decode(raw)) as unknown;
  if (typeof b64 !== "string" || b64.length < 8) {
    // Listed but empty on the server: play the built-in file / synth.
    remoteKeys.delete(key);
    return;
  }
  const bytes = b64.length > 512 * 1024 ? await b64ToBytesYield(b64) : b64ToBytes(b64);
  const type = sniffMime(bytes, row.mime || "");
  acceptCue(key, bytes, type);
  if (row.v) byHash.set(row.v, { bytes, type });
  await writeCue(row, bytes, type);
}

/** The upload of this slot could not be fetched even after retries: fall back to its built-in file / synth. */
export function dropRemote(key: string): void {
  remoteKeys.delete(key);
  emitSfx();
}

async function pullRemote(musicOnly = false): Promise<void> {
  const rows = await listCues();
  if (!rows) return;
  for (const row of rows) if (shipsAsFile(row)) shippedSame.add(row.key);
  const todo = remotePlan().filter((row) => (musicOnly ? MUSIC_KEYS.has(row.key) : !MUSIC_KEYS.has(row.key)));
  await Promise.all(
    todo.map((row) =>
      pullCue(row)
        .then(() => {
          if (ctx && !MUSIC_KEYS.has(row.key)) void decodeCustom(row.key);
        })
        .catch(() => dropRemote(row.key)),
    ),
  );
}

let hydrated = false;

function hydrateCustoms(): Promise<void> {
  if (hydrated) return Promise.resolve();
  return queue(async () => {
    if (hydrated) return;
    try {
      await pullRemote();
    } catch {
      /* originals stay */
    }
    shortDone();
    hydrated = true;
    emitSfx();
  });
}

/** Preloader finished every upload itself: open the gates the play code waits on. */
export function markCuesHydrated(): void {
  if (cueRows) for (const row of cueRows) if (shipsAsFile(row)) shippedSame.add(row.key);
  hydrated = true;
  musicPromise = Promise.resolve();
  shortDone();
  emitSfx();
}

let musicPromise: Promise<void> | null = null;

/** Bed / zásah uploads (already on the device when the boot preloader ran). */
function ensureMusic(): Promise<void> {
  if (!musicPromise) {
    musicPromise = hydrateCustoms()
      .then(() => pullRemote(true))
      .then(() => {
        emitSfx();
      })
      .catch(() => {
        musicPromise = null;
      });
  }
  return musicPromise;
}

/**
 * Short uploads are usable once this resolves: sfx_keys listed and every non-music cue pulled. The music
 * beds (tens of MB of base64) keep downloading behind it; ensureMusic() waits for those, never boot.
 */
function shortHydrate(): Promise<void> {
  void hydrateCustoms();
  return shortGate;
}

function decodeCustom(key: string): Promise<void> {
  const row = stored[key];
  if (!ctx || !row) return Promise.resolve();
  const running = decoding[key];
  if (running) return running;
  const ac = ctx;
  const p = (async () => {
    try {
      const buf = await ac.decodeAudioData(row.bytes.slice(0));
      // A newer upload / reset replaced the bytes meanwhile: drop this result.
      if (stored[key] !== row) return;
      bufs[key] = buf;
      decodeFailed.delete(key);
    } catch {
      if (stored[key] !== row) return;
      delete bufs[key];
      decodeFailed.add(key);
    }
  })();
  decoding[key] = p;
  return p;
}

/** Decode an upload now (preloader). */
export function decodeCue(key: string): Promise<void> {
  return MUSIC_KEYS.has(key) ? Promise.resolve() : decodeCustom(key);
}


export function isMuted(): boolean {
  return muted;
}

/** Volumes used to be per device in localStorage (p4k.volume*). They are global now: drop the old keys once. */
function dropLegacyVolumes(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const old: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (isLegacyVolumeKey(k)) old.push(k as string);
    }
    for (const k of old) localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
}

/** Last levels loaded from / saved to the server (what every player hears). */
let savedLevels: Record<string, number> = { ...DEFAULT_LEVELS };
let levelsLoaded = false;

function applyLevels(levels: Record<string, number>): void {
  setMasterNow(levels[MASTER_KEY] ?? 1);
  for (const key of Object.keys(FILES)) {
    cueLevels[key] = clampCueLevel(levels[key] ?? 1);
    applyCueLevel(key);
  }
  liveBed?.duck(liveDuck);
  refreshPreviewEl();
  for (const fn of volumeListeners) fn();
}

/**
 * Global volumes: one cheap public GET at start (public.sfx_volume, a few rows). Missing rows or a
 * failed fetch = 100 %. Applied live (gains glide, nothing restarts).
 */
let freshOk = { vol: false, fade: false };
async function loadGlobalVolumes(force = false): Promise<void> {
  await Promise.resolve();
  const cached = readCache<Record<string, number>>(SFX_VOL_CACHE_KEY, SFX_META_TTL_MS);
  if (cached?.value && typeof cached.value === "object") {
    savedLevels = cached.value;
    levelsLoaded = true;
    applyLevels(savedLevels);
  }
  const plan = await revPlan("vol", cached?.value ? cached : null, { force, tag: REV_TAG });
  if (plan.skip) return;
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/sfx_volume?select=key,level`, {
      headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` },
    });
    if (!res.ok) return;
    savedLevels = parseGlobalLevels(await res.json(), new Set(Object.keys(FILES)));
    freshOk.vol = true;
    levelsLoaded = true;
    writeCache(SFX_VOL_CACHE_KEY, savedLevels);
    plan.done();
    applyLevels(savedLevels);
  } catch {
    /* cached / defaults stay */
  }
}

/** Settles once the global volumes answered (or failed); the boot preloader waits for it. */
export const volumesReady: Promise<void> =
  typeof window !== "undefined" ? (dropLegacyVolumes(), loadGlobalVolumes()) : Promise.resolve();

/** True when the admin moved a slider since the last load/save (preview only, not saved yet). */
export function volumesDirty(): boolean {
  if (Math.round(volume * 100) !== Math.round((savedLevels[MASTER_KEY] ?? 1) * 100)) return true;
  return Object.keys(FILES).some((k) => Math.round(getCueLevel(k) * 100) !== Math.round((savedLevels[k] ?? 1) * 100));
}

/** Throw away unsaved slider moves: back to what every player hears. */
export function revertVolumes(): void {
  applyLevels(savedLevels);
}

/** Whether the global levels came from the server (false: defaults, fetch failed or pending). */
export function volumesLoaded(): boolean {
  return levelsLoaded;
}

/** Admin: save the master + every per-sound level for all players (admin password, like sfx_put). */
export async function saveVolumes(): Promise<string | null> {
  const levels = globalLevelsPayload(volume, cueLevels, Object.keys(FILES));
  let res: Response;
  try {
    res = await adminRpc("sfx_volume_put", { p_levels: levels });
  } catch {
    return "Hlasitosť sa nepodarilo uložiť.";
  }
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("denied")) return ADMIN_DENIED;
    return "Hlasitosť sa nepodarilo uložiť.";
  }
  savedLevels = levels;
  levelsLoaded = true;
  writeCache(SFX_VOL_CACHE_KEY, savedLevels);
  for (const fn of volumeListeners) fn();
  return null;
}

/** Per-sound cut-off + fade-out (preview edits live here until saved). Missing = off / 0 ms. */
let cueFades: Record<string, CueFade> = { fsStart: { maxS: null, fadeMs: 3000 } };
/** Last fades loaded from / saved to the server (or the localStorage fallback). */
let savedFades: Record<string, CueFade> = { fsStart: { maxS: null, fadeMs: 3000 } };
/** Where savedFades came from: built-in defaults, this device's localStorage copy, or public.sfx_fade. */
let fadesFrom: "default" | "local" | "server" = "default";

function emitVolume(): void {
  for (const fn of volumeListeners) fn();
}

function readLocalFades(): Record<string, CueFade> | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(FADE_LOCAL_KEY);
    if (!raw) return null;
    return parseFadeRows(JSON.parse(raw), new Set(Object.keys(FILES)));
  } catch {
    return null;
  }
}

function writeLocalFades(fades: Record<string, CueFade>): void {
  try {
    if (typeof localStorage === "undefined") return;
    const rows = payloadRows(fadePayload(fades, Object.keys(FILES))).filter(
      (r) => !isDefaultFade(normFade({ maxS: (r as { max_s: number | null }).max_s, fadeMs: (r as { fade_ms: number }).fade_ms })),
    );
    localStorage.setItem(FADE_LOCAL_KEY, JSON.stringify(rows));
  } catch {
    /* private mode / quota */
  }
}

/**
 * Global fades: the localStorage copy first (instant, and the only source while public.sfx_fade does not exist),
 * then one public GET (public.sfx_fade, a few rows). A successful fetch wins and refreshes the local copy.
 */
async function loadGlobalFades(force = false): Promise<void> {
  await Promise.resolve();
  const local = readLocalFades();
  const synced = readCache<boolean>(SFX_FADE_SYNC_KEY, SFX_META_TTL_MS);
  if (local) {
    savedFades = local;
    cueFades = { ...local };
    fadesFrom = synced?.fresh ? "server" : "local";
    emitVolume();
  }
  const plan = await revPlan("fade", local ? synced : null, { force, tag: REV_TAG });
  if (plan.skip) {
    fadesFrom = "server";
    return;
  }
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/sfx_fade?select=key,max_s,fade_ms`, {
      headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` },
    });
    if (!res.ok) return;
    savedFades = parseFadeRows(await res.json(), new Set(Object.keys(FILES)));
    freshOk.fade = true;
    cueFades = { ...savedFades };
    fadesFrom = "server";
    writeLocalFades(savedFades);
    writeCache(SFX_FADE_SYNC_KEY, true);
    plan.done();
    emitVolume();
  } catch {
    /* local copy / defaults stay */
  }
}

/** Settles once the global fades answered (or failed). */
export const fadesReady: Promise<void> = typeof window !== "undefined" ? loadGlobalFades() : Promise.resolve();

/** Počas hry: zmenená hlasitosť a fade sa prejavia hneď, bez reštartu. */
export async function refreshLiveAudio(): Promise<void> {
  await Promise.all([volumesReady, fadesReady]);
  const vol = await revPlan("vol", readCache(SFX_VOL_CACHE_KEY, SFX_META_TTL_MS), { tag: REV_TAG });
  const fade = await revPlan("fade", readCache(SFX_FADE_SYNC_KEY, SFX_META_TTL_MS), { tag: REV_TAG });
  await Promise.all([vol.skip ? null : loadGlobalVolumes(), fade.skip ? null : loadGlobalFades(), refreshSetup()]);
}

/** Admin app: skip the 6 h device cache and read the current server state. */
/** Zmena setov počas hry: nové nastavenie a chýbajúce súbory na pozadí. */
async function refreshSetup(): Promise<void> {
  if (!setupPromise || adminMode) return;
  await setupPromise;
  const r = await revs();
  if (!r?.sets) return;
  const plan = await revPlan("sets", readCache(SETUP_CACHE_KEY, SFX_META_TTL_MS));
  if (plan.skip) return;
  await loadSetup(false);
  setupPromise = Promise.resolve();
  fxPromise = fetchFx().catch(() => {});
  const kept = readCache<CueRow[]>(SFX_LIST_CACHE_KEY, 0);
  const cues = await revPlan("cues", kept, { tag: REV_TAG });
  if (!cues.skip || setup.variants.some((v) => !remoteKeys.has(v.key))) {
    cueRows = null;
    listPromise = null;
    await listCues();
  }
  for (const row of remotePlan()) {
    if (row.key in FILES) continue;
    try { await pullCue(row); await decodeCue(row.key); } catch { dropRemote(row.key); }
  }
}

export async function reloadAdminAudio(): Promise<boolean> {
  adminMode = true;
  await Promise.all([volumesReady, fadesReady]);
  freshOk = { vol: false, fade: false };
  await Promise.all([loadGlobalVolumes(true), loadGlobalFades(true), listCues(true)]);
  void pullAdminSounds();
  emitSfx();
  return freshOk.vol && freshOk.fade;
}

/** Cut-off + fade of one slot (off / 0 ms by default). */
export function getCueFade(key: string): CueFade {
  return cueFades[key] ?? { maxS: null, fadeMs: 0 };
}

/** Admin: change one slot's cut-off / fade, live on this device (preview). saveFades() makes it global. */
export function setCueFade(key: string, next: Partial<CueFade>): void {
  if (!(key in FILES)) return;
  const f = normFade({ ...getCueFade(key), ...next });
  if (sameFade(f, cueFades[key])) return;
  if (isDefaultFade(f)) delete cueFades[key];
  else cueFades[key] = f;
  emitVolume();
}

/** Whether a slot can be cut (the 4KA TV / zásah music beds only fade when stopped). */
export function cueCanCut(key: string): boolean {
  return key in FILES && !MUSIC_KEYS.has(key);
}

export function fadesDirty(): boolean {
  return Object.keys(FILES).some((k) => !sameFade(cueFades[k], savedFades[k]));
}

export function revertFades(): void {
  cueFades = { ...savedFades };
  emitVolume();
}

/** "server" / "local" (this device only, sfx_fade not reachable) / "default". */
export function fadesSource(): "default" | "local" | "server" {
  return fadesFrom;
}

/**
 * Admin: save every slot's cut-off + fade for all players (sfx_fade_put, admin password). While the server has
 * no sfx_fade_put yet (migration 20261004_sfx_fade.sql not applied) or is unreachable, they are kept in this
 * device's localStorage instead and `localOnly` says so.
 */
export async function saveFades(): Promise<{ error: string | null; localOnly: boolean }> {
  const keys = Object.keys(FILES);
  const payload = fadePayload(cueFades, keys);
  const next = parseFadeRows(payloadRows(payload), new Set(keys));
  let res: Response | null = null;
  try {
    res = await adminRpc("sfx_fade_put", { p_fades: payload });
  } catch {
    res = null;
  }
  if (res && res.ok) {
    savedFades = next;
    cueFades = { ...next };
    fadesFrom = "server";
    writeLocalFades(next);
    writeCache(SFX_FADE_SYNC_KEY, true);
    emitVolume();
    return { error: null, localOnly: false };
  }
  if (res) {
    const text = await res.text().catch(() => "");
    if (text.includes("denied")) return { error: ADMIN_DENIED, localOnly: false };
    const missing = res.status === 404 || text.includes("PGRST202") || text.includes("sfx_fade");
    if (!missing) return { error: "Orezanie a fade sa nepodarilo uložiť.", localOnly: false };
  }
  savedFades = next;
  cueFades = { ...next };
  fadesFrom = "local";
  writeLocalFades(next);
  emitVolume();
  return { error: null, localOnly: true };
}

/** Real file length per slot (s): the decoded buffer, else the file's metadata (probed once per source). */
const durProbe: Record<string, { src: string; dur: number | null }> = {};

export function cueDuration(key: string): number | null {
  const b = bufs[key];
  if (b) return b.duration;
  const src = cueSrc(key);
  if (!src || typeof Audio === "undefined") return null;
  const known = durProbe[key];
  if (known && known.src === src) return known.dur;
  const entry: { src: string; dur: number | null } = { src, dur: null };
  durProbe[key] = entry;
  const el = new Audio();
  el.preload = "metadata";
  const done = () => {
    el.onloadedmetadata = null;
    el.onerror = null;
    const d = el.duration;
    entry.dur = Number.isFinite(d) && d > 0 ? d : null;
    el.removeAttribute("src");
    if (durProbe[key] === entry && entry.dur !== null) emitVolume();
  };
  el.onloadedmetadata = done;
  el.onerror = done;
  el.src = src;
  return null;
}

/**
 * HTMLAudio streamed outside a voice fader (music beds, bed preview): fade out, then `done`.
 * Routed through the graph (mediaSource): the element's source is re-wired through a temporary GainNode ramped
 * to 0 on the AudioContext clock — sample-accurate and independent of HTMLMediaElement.volume, which mobile
 * browsers may ignore. Only an element playing directly (context not running) steps its volume down.
 * Returns a cancel (for an element that is reused before the fade ended; `done` then does not run and the
 * element's routing is restored).
 */
function fadeElement(el: HTMLMediaElement, sec: number, done: () => void): () => void {
  if (el.paused || sec * 1000 < 1) {
    done();
    return () => {};
  }
  const node = elSources.get(el);
  const route = elRoute.get(el);
  const dest = node && route !== undefined ? elDest(el, route) : null;
  if (ctx && node && dest && ctx.state === "running") {
    const ac = ctx;
    const g = ac.createGain();
    g.gain.setValueAtTime(1, ac.currentTime);
    // Same render quantum: connect the new path, then drop the direct one (no gap, no doubling audible).
    node.connect(g);
    g.connect(dest);
    try {
      node.disconnect(dest);
    } catch {
      /* not connected directly */
    }
    rampOut(g.gain, null, ac.currentTime, sec);
    let live = true;
    let rewired = false;
    // Back to the direct route for the element's next use (preview element is reused). Not for an element whose
    // source was dropped (the live bed), nor if something re-routed it meanwhile (mediaSource with another slot).
    const restore = () => {
      if (rewired) return;
      rewired = true;
      try {
        node.disconnect(g);
        g.disconnect();
      } catch {
        /* already */
      }
      if (el.getAttribute("src") && elRoute.get(el) === route) node.connect(dest);
    };
    const id = window.setTimeout(() => {
      if (!live) return;
      live = false;
      // Pause / drop first while the gain is still at 0, re-wire a moment later (no blip at the end).
      done();
      window.setTimeout(restore, 80);
    }, sec * 1000 + 30);
    return () => {
      live = false;
      window.clearTimeout(id);
      restore();
    };
  }
  const from = el.volume;
  const ms = Math.max(0, sec * 1000);
  if (ms < 20 || from <= 0) {
    done();
    return () => {};
  }
  const t0 = performance.now();
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    try {
      el.volume = Math.max(0, from * (1 - k));
    } catch {
      /* detached */
    }
    if (k >= 1) {
      window.clearInterval(id);
      done();
    }
  }, 16);
  return () => window.clearInterval(id);
}

/** Soft limiter: transparent up to 100 %, a fast brick-wall-ish knee above it so 200 % does not clip. */
function tuneLimiter(when: number): void {
  if (!limiter) return;
  const hot = volume > 1.001 || trimBoost;
  limiter.threshold.setValueAtTime(hot ? -3 : 0, when);
  limiter.knee.setValueAtTime(hot ? 4 : 0, when);
  limiter.ratio.setValueAtTime(hot ? 14 : 1, when);
  limiter.attack.setValueAtTime(0.002, when);
  limiter.release.setValueAtTime(0.14, when);
}

export function getVolume(): number {
  return volume;
}

export { CUE_LEVEL_MAX };

/** Every sound slot with its own per-sound slider (the FILES keys). */
export function cueKeys(): string[] {
  return Object.keys(FILES);
}

/** Per-sound volume of one slot, 0 … 2 (default 1). */
export function getCueLevel(key: string): number {
  if (!key || !(key in FILES)) return 1;
  return cueLevels[key] ?? 1;
}

function applyCueLevel(key: string): void {
  const v = getCueLevel(key);
  if (ctx) {
    const ids = ["fx:" + key, "el:" + key];
    if (EVENT_KEYS.has(key)) for (const id of cueBuses.keys()) if (id.startsWith("ev:" + key + ">")) ids.push(id);
    for (const id of ids) {
      const g = cueBuses.get(id);
      if (!g) continue;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
    }
  }
}

/** Admin slider: 0 … 2 for one slot, applied live on this device. saveVolumes() makes it global. */
export function setCueLevel(key: string, next: number): void {
  if (!(key in FILES)) return;
  const v = clampCueLevel(next);
  if (v === getCueLevel(key)) return;
  cueLevels[key] = v;
  applyCueLevel(key);
  if (liveTrims.size) syncTrims();
  liveBed?.duck(liveDuck);
  refreshPreviewEl();
  for (const fn of volumeListeners) fn();
}

/** Admin: every slot back to 100 % (preview until saved). The master volume is left alone. */
export function resetCueLevels(): void {
  for (const key of Object.keys(FILES)) {
    cueLevels[key] = 1;
    applyCueLevel(key);
  }
  liveBed?.duck(liveDuck);
  refreshPreviewEl();
  for (const fn of volumeListeners) fn();
}

/** Live gain from the per-sound bus through the master volume (for checks): cue × master. */
export function cueGainNow(key: string): { cue: number; master: number; effective: number } | null {
  let g = cueBuses.get("fx:" + key) ?? cueBuses.get("el:" + key);
  if (!g && EVENT_KEYS.has(key)) for (const [id, b] of cueBuses) if (id.startsWith("ev:" + key + ">")) { g = b; break; }
  if (!g || !out) return null;
  return { cue: g.gain.value, master: out.gain.value, effective: g.gain.value * out.gain.value };
}

/** Per-sound gain node. Buffer sounds feed sfx (mix bus), media elements feed out directly. */
function cueBus(key: string, element = false): AudioNode | null {
  if (!ctx || !sfx || !out) return null;
  const target = element ? out : sfx;
  if (!key || !(key in FILES)) return target;
  const id = (element ? "el:" : "fx:") + key;
  let g = cueBuses.get(id);
  if (!g) {
    g = ctx.createGain();
    cueBuses.set(id, g);
    g.gain.value = getCueLevel(key);
    g.connect(target);
  }
  return g;
}

/** Event slot whose borrowed sound is starting right now: its slider multiplies the borrowed slot's. */
let layer: string | null = null;
let capture: { stop: () => void }[] | null = null;

/** Bus for one voice: the slot's bus, behind the event's own gain while an event borrows the sound. */
function voiceBus(key: string): AudioNode | null {
  const base = cueBus(key);
  if (!base || !ctx || !layer || layer === key) return base;
  const id = "ev:" + layer + ">" + key;
  let g = cueBuses.get(id);
  if (!g) {
    g = ctx.createGain();
    cueBuses.set(id, g);
    g.gain.value = getCueLevel(layer);
    g.connect(base);
  }
  return g;
}

function voiceFade(key: string): CueFade {
  const own = layer ? getCueFade(layer) : null;
  return own && !isDefaultFade(own) ? own : getCueFade(key);
}

const eventOwnAt: Record<string, number> = {};

/**
 * Play a game event on its own slider. With an uploaded file only that file plays; otherwise `borrowed`
 * runs unchanged (same sound, same mix at 100 %) through the event's gain.
 */
export function playEvent(id: string, borrowed: () => void): void {
  const fx = fxPick(id, DEFAULT_SET);
  if (fx) {
    wake();
    const prev = scope;
    scope = id;
    try { playFxEffect(slotHead(id), fx.e, { gain: 0.85 }, fx.fx.music); } finally { scope = prev; }
    return;
  }
  if (eventOwned(id)) {
    wake();
    const now = performance.now();
    // Two borrowed layers fired together (hit + coin) must not double the upload.
    if (now - (eventOwnAt[id] ?? -1e9) < 120) return;
    eventOwnAt[id] = now;
    const prev = scope;
    scope = id;
    try {
      if (playBuf(id, { gain: 0.85 })) return;
    } finally {
      scope = prev;
    }
  }
  withEvent(id, borrowed);
}

/** playEvent bound to one sound, for call sites that pass a function. */
export function eventSfx(id: string, borrowed: () => void): () => void {
  return () => playEvent(id, borrowed);
}

function withEvent(id: string, fn: () => void): void {
  const prev = layer;
  layer = prev ?? id;
  try {
    fn();
  } finally {
    layer = prev;
  }
}

/** Run `fn` with its sounds on `key`'s slider. An outer scope wins (fallback chains keep the event's slot). */
function withCue<T>(key: string, fn: () => T): T {
  const prev = scope;
  scope = prev ?? key;
  try {
    return fn();
  } finally {
    scope = prev;
  }
}

/** Where synth fallbacks connect: the current slot's bus, else the plain sfx bus. */
function synthOut(): AudioNode | null {
  return (scope && voiceBus(scope)) || (layer && cueBus(layer)) || sfx;
}

export function subscribeVolume(fn: () => void): () => void {
  volumeListeners.add(fn);
  return () => volumeListeners.delete(fn);
}

/** Admin master slider, 0 … 2, applied live on this device; saveVolumes() makes it global. */
export function setVolume(next: number): void {
  if (!setMasterNow(next)) return;
  liveBed?.duck(liveDuck);
  refreshPreviewEl();
  for (const fn of volumeListeners) fn();
}

/** Master gain glide (Web Audio) + limiter mode; HTMLAudio fallbacks are capped at 1.0. */
function setMasterNow(next: number): boolean {
  const v = Math.max(0, Math.min(VOLUME_MAX, Math.round(next * 100) / 100));
  if (v === volume) return false;
  volume = v;
  if (ctx && out) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
    tuneLimiter(ctx.currentTime);
  }
  return true;
}

/** Final stage input (volume → limiter → speakers). Connect here, never to ctx.destination. */
export function audioOut(): AudioNode | null {
  return out;
}

/**
 * One MediaElementSource per element (the API allows only one), wired to audioOut().
 * Only while the context runs: an element captured by a suspended context plays silence.
 * Analysers can fan out from the returned node; it is upstream of the volume gain.
 */
export function mediaSource(el: HTMLMediaElement, cue = ""): MediaElementAudioSourceNode | null {
  const known = elSources.get(el);
  if (known) {
    const was = elRoute.get(el);
    // Elements from playBlob() are wired by hand (was === undefined): leave them.
    if (was === undefined || was === cue) return known;
    const from = elDest(el, was);
    const to = cueBus(cue, true);
    if (!to) return known;
    const tr = elTrim.get(el);
    if (tr?.node) {
      tr.node.disconnect();
      tr.node.connect(to);
      elRoute.set(el, cue);
      return known;
    }
    try {
      if (from) known.disconnect(from);
    } catch {
      /* not connected */
    }
    known.connect(to);
    elRoute.set(el, cue);
    return known;
  }
  if (!ctx || !out || ctx.state !== "running") return null;
  try {
    const node = ctx.createMediaElementSource(el);
    node.connect(elDest(el, cue) ?? out);
    elSources.set(el, node);
    elRoute.set(el, cue);
    return node;
  } catch {
    return null;
  }
}

/**
 * Element volume for a part of the mix: exact through the graph (the cue bus and the master
 * volume do the rest), min(1, level × cue × master) when the element plays direct.
 */
export function elementVolume(el: HTMLMediaElement, level: number, cue = ""): number {
  return elSources.has(el) ? Math.min(1, level) : directElementVolume(level, cue ? getCueLevel(cue) : 1, volume);
}

/** Build the audio graph without resuming it (allowed before a tap): buffers can decode during boot. */
export function prepareAudio(): void {
  if (typeof window === "undefined") return;
  if (!ctx) buildGraph(false);
}

export function unlockAudio(): void {
  if (!ctx) buildGraph(true);
  if (ctx && ctx.state !== "running" && ctx.state !== "closed") void Promise.resolve(ctx.resume()).catch(() => {});
}

function buildGraph(fromTap: boolean): void {
  {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: "interactive" });
    master = ctx.createGain();
    sfx = ctx.createGain();
    music = ctx.createGain();
    sfx.gain.value = 0.86;
    music.gain.value = 0.14;
    master.gain.value = muted ? 0 : 0.92;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 10;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    sfx.connect(master);
    music.connect(master);
    out = ctx.createGain();
    out.gain.value = volume;
    limiter = ctx.createDynamicsCompressor();
    tuneLimiter(0);
    master.connect(comp);
    comp.connect(out);
    out.connect(limiter);
    limiter.connect(ctx.destination);
    ctx.addEventListener("statechange", () => {
      // A bed routed through the graph (volume chain and/or visualizer tap) goes quiet if the context sleeps mid-loop; wake it.
      const routed = (liveEl && elSources.has(liveEl)) || vizSource;
      if (ctx?.state === "suspended" && routed && !muted && document.visibilityState === "visible") void ctx.resume();
    });
    whiteBuf = makeNoise(ctx, 1.4, "white");
    brownBuf = makeNoise(ctx, 1.6, "brown");
    // Boot preloader path: it fetches / decodes everything itself (with progress); a tap without it falls back
    // to the old lazy bank load.
    if (fromTap) {
      void loadBank();
      // Uploads that arrived before the context existed decode now; the rest decode as they arrive (pullRemote).
      void applyCustoms();
      void shortHydrate().then(() => applyCustoms());
    }
  }
}

/** A one-shot fired mid-sequence (no tap): wake a context the OS suspended (Samsung Internet PWA, iOS). */
function wake(): void {
  if (!ctx || muted) return;
  if (ctx.state === "running") return;
  if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
  void Promise.resolve(ctx.resume()).catch(() => {});
}

const pending: Partial<Record<string, Promise<void>>> = {};
let bankAll: Promise<void> | null = null;

/** Built-in file bytes by URL (several slots share a file); the preloader fills it with progress. */
const fileBytes = new Map<string, Promise<ArrayBuffer>>();

/** Fetch one built-in file once (throws on HTTP / network failure; the preloader retries). */
export function fetchBuiltin(url: string, onBytes?: (n: number) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  const known = fileBytes.get(url);
  if (known) return known;
  const p = (async (): Promise<ArrayBuffer> => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    const raw = await readBody(res, onBytes);
    const out = new ArrayBuffer(raw.byteLength);
    new Uint8Array(out).set(raw);
    return out;
  })();
  fileBytes.set(url, p);
  p.catch(() => fileBytes.delete(url));
  return p;
}

/** Android aplikácia: hudobné podklady z pribalených súborov ako blob URL (bez range požiadaviek). */
export function holdBuiltinMusic(): Promise<unknown> {
  return Promise.all([...MUSIC_KEYS].map((k) => loadOne(k)));
}

function loadOne(key: string): Promise<void> {
  if (custom.has(key)) return Promise.resolve();
  if (bufs[key] || localUrl[key]) return Promise.resolve();
  const existing = pending[key];
  if (existing) return existing;
  const url = FILES[key];
  if (!url) return Promise.resolve();
  // Music beds play through an <audio> element: keep the bytes as a blob URL, never a 70 MB PCM buffer.
  if (!ctx && !MUSIC_KEYS.has(key)) return Promise.resolve();
  const p = (async () => {
    try {
      const raw = await fetchBuiltin(url);
      if (custom.has(key)) return;
      if (MUSIC_KEYS.has(key)) {
        localUrl[key] = URL.createObjectURL(new Blob([raw], { type: sniffMime(raw, "") }));
        return;
      }
      if (!ctx) return;
      bufs[key] = await ctx.decodeAudioData(raw.slice(0));
    } catch {
      /* keep synth fallback */
    } finally {
      delete pending[key];
    }
  })();
  pending[key] = p;
  return p;
}

/** Preloader: fetch (with progress) and decode one built-in slot. Throws when the file cannot be fetched. */
export async function preloadBuiltin(key: string, onBytes?: (n: number) => void, signal?: AbortSignal): Promise<void> {
  const url = FILES[key];
  if (!url || custom.has(key)) return;
  await fetchBuiltin(url, onBytes, signal);
  await loadOne(key);
}

async function applyCustoms(): Promise<void> {
  if (!ctx) return;
  await Promise.all(
    [...custom].filter((key) => !MUSIC_KEYS.has(key)).map((key) => decodeCustom(key).catch(() => undefined)),
  );
}

function loadBank(): Promise<void> {
  if (!ctx) return Promise.resolve();
  if (!bankAll) {
    // Short cues as soon as the short uploads are known (not after the music beds), the beds after the full hydrate.
    const short = shortHydrate()
      .then(() => Promise.all(Object.keys(FILES).filter((key) => !MUSIC_KEYS.has(key)).map((key) => loadOne(key))))
      .then(() => applyCustoms());
    const beds = hydrateCustoms().then(() =>
      Promise.all(Object.keys(FILES).filter((key) => MUSIC_KEYS.has(key)).map((key) => loadOne(key))),
    );
    bankAll = Promise.all([short, beds]).then(() => undefined);
  }
  return bankAll;
}

function probeAudio(bytes: ArrayBuffer, type: string): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: type || "audio/mpeg" }));
    const el = new Audio();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      el.onloadedmetadata = null;
      el.onerror = null;
      el.src = "";
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => finish(el.duration > 0.2);
    el.onerror = () => finish(false);
    window.setTimeout(() => finish(false), 12000);
    el.src = url;
  });
}

export async function replaceCue(key: string, file: File): Promise<string | null> {
  if (!(key in FILES)) return "Tento zvuk sa nedá vymeniť.";
  if (localPreview) return localPut(key, key, DEFAULT_SET, file, true);
  const limit = cueMaxLabel(key);
  if (file.size > cueMax(key)) return `Súbor je väčší ako ${limit}.`;
  const named = /\.(mp3|wav|ogg|opus|m4a|aac|webm|flac)$/i.test(file.name);
  if (file.type && !file.type.startsWith("audio/") && !named) return "To nie je zvuk.";
  unlockAudio();
  const bytes = await file.arrayBuffer();
  const type = mimeFromFile(file, bytes);
  let probe: AudioBuffer | null = null;
  if (MUSIC_KEYS.has(key)) {
    if (!(await probeAudio(bytes, type))) return "Súbor sa nedá prehrať.";
  } else if (ctx) {
    try {
      probe = await ctx.decodeAudioData(bytes.slice(0));
    } catch {
      probe = null;
    }
    if (!probe && !(await probeAudio(bytes, type))) return "Súbor sa nedá prehrať.";
  } else if (!(await probeAudio(bytes, type))) {
    return "Súbor sa nedá prehrať.";
  }
  const b64 = await fileToB64(new Blob([bytes], { type }));
  const res = await adminRpc("sfx_put", { p_key: key, p_mime: type, p_b64: b64 });
  if (res.ok) dropCache(SFX_LIST_CACHE_KEY);
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("denied")) return ADMIN_DENIED;
    if (text.includes("size")) return `Súbor je väčší ako ${limit}.`;
    return "Zvuk sa nepodarilo uložiť.";
  }
  await hydrateCustoms();
  void forgetCue(key);
  shippedSame.delete(key);
  stored[key] = { bytes, type };
  delete decoding[key];
  decodeFailed.delete(key);
  remoteKeys.add(key);
  custom.add(key);
  if (probe) bufs[key] = probe;
  else if (!MUSIC_KEYS.has(key)) await decodeCustom(key);
  rememberPreview(key, bytes, type);
  emitSfx();
  return null;
}

export async function resetCue(key: string): Promise<string | null> {
  if (!(key in FILES)) return "Tento zvuk sa nedá vrátiť.";
  if (localPreview) return "V náhľade sa pôvodné nahrávky na serveri nemažú.";
  unlockAudio();
  const res = await adminRpc("sfx_drop", { p_key: key });
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("denied")) return ADMIN_DENIED;
    return "Zvuk sa nepodarilo vrátiť.";
  }
  await hydrateCustoms();
  void forgetCue(key);
  shippedSame.delete(key);
  custom.delete(key);
  remoteKeys.delete(key);
  decodeFailed.delete(key);
  delete decoding[key];
  if (previewUrl[key]) URL.revokeObjectURL(previewUrl[key]);
  delete previewUrl[key];
  delete stored[key];
  delete bufs[key];
  delete pending[key];
  await loadOne(key);
  emitSfx();
  return null;
}

export async function resetCues(): Promise<string | null> {
  if (localPreview) return "V náhľade sa nahrávky na serveri nemažú.";
  const res = await adminRpc("sfx_reset");
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("denied")) return ADMIN_DENIED;
    return "Pôvodné zvuky sa nepodarilo vrátiť.";
  }
  await hydrateCustoms();
  const keys = [...custom];
  for (const key of keys) void forgetCue(key);
  shippedSame.clear();
  custom.clear();
  remoteKeys.clear();
  decodeFailed.clear();
  for (const key of keys) {
    delete decoding[key];
    if (previewUrl[key]) URL.revokeObjectURL(previewUrl[key]);
    delete previewUrl[key];
    delete stored[key];
    delete bufs[key];
    delete pending[key];
  }
  bankAll = null;
  if (setupState === "ok") await loadSetup(true);
  await loadBank();
  emitSfx();
  return null;
}

/** Resolves once the reel-loop sample is decoded. Other cues keep loading behind it. */
export function whenSpinReady(): Promise<void> {
  unlockAudio();
  return shortHydrate()
    .then(() => (custom.has("spin") ? decodeCustom("spin") : loadOne("spin")))
    .then(() => undefined);
}

function makeNoise(ac: AudioContext, seconds: number, kind: "white" | "brown"): AudioBuffer {
  const n = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "brown") {
      last = Math.max(-1, Math.min(1, last * 0.98 + w * 0.04));
      d[i] = last * 3.2;
    } else d[i] = w;
  }
  return buf;
}

export function setMuted(next: boolean): void {
  muted = next;
  if (next) stopHeartbeat();
  if (master && ctx) master.gain.setTargetAtTime(next ? 0 : 0.92, ctx.currentTime, 0.04);
  if (liveEl) {
    liveEl.muted = next;
    if (next) liveEl.pause();
    else void liveEl.play().catch(() => {});
  }
}

export function duckMusic(amount: number): void {
  if (!music || !ctx) return;
  const a = Math.max(0.04, Math.min(1, amount));
  music.gain.setTargetAtTime(muted ? 0 : 0.14 * a, ctx.currentTime, 0.08);
}

/**
 * Detach a finished one-shot voice from the graph. Chrome collects ended sources on its own, but
 * WebKit (iOS Safari) keeps connected nodes processing until they are disconnected, so a long
 * session would pile hundreds of dead voices (source → panner → gain) onto the mix bus.
 */
function releaseOnEnd(src: AudioScheduledSourceNode, ...chain: AudioNode[]): void {
  src.addEventListener(
    "ended",
    () => {
      for (const n of [src, ...chain]) {
        try {
          n.disconnect();
        } catch {
          /* already */
        }
      }
    },
    { once: true },
  );
}

function playBlob(
  name: string,
  opts: { gain?: number; rate?: number; pan?: number; loop?: boolean; when?: number; src?: string; trim?: Trim | null },
): { stop: () => void; gain: GainNode } | null {
  const url = previewUrl[opts.src ?? name];
  const bus = voiceBus(scope ?? name);
  if (!ctx || !sfx || !url) return null;
  const el = new Audio(url);
  el.loop = !!opts.loop;
  el.preservesPitch = false;
  el.playbackRate = opts.rate ?? 1;
  el.preload = "auto";
  let node: MediaElementAudioSourceNode;
  try {
    node = ctx.createMediaElementSource(el);
  } catch {
    // Never throw into the spin sequence: a sound is optional.
    return null;
  }
  elSources.set(el, node);
  const ac = ctx;
  const fade = voiceFade(scope ?? name);
  const g = ctx.createGain();
  const t = opts.when ?? ctx.currentTime;
  g.gain.setValueAtTime(opts.gain ?? 0.85, t);
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan ?? 0)), t);
  const fader = ctx.createGain();
  fader.gain.setValueAtTime(1, t);
  node.connect(p);
  p.connect(g);
  g.connect(fader);
  fader.connect(opts.trim ? trimNode(opts.trim, bus ?? sfx) : bus ?? sfx);
  let stopped = false;
  let cutTimer = 0;
  const teardown = () => {
    window.clearTimeout(cutTimer);
    el.pause();
    if (opts.trim?.node) { opts.trim.node.disconnect(); liveTrims.delete(opts.trim); }
    for (const n of [node, p, g, fader]) {
      try {
        n.disconnect();
      } catch {
        /* already */
      }
    }
  };
  // Fallback only (this upload could not be decoded to a buffer). Cut / end fade are scheduled on the fader once
  // playback really runs, from the element's real length and position (duration is NaN before metadata).
  const rate = opts.rate ?? 1;
  el.addEventListener(
    "playing",
    () => {
      if (stopped) return;
      const plan = endPlan(Number.isFinite(el.duration) ? el.duration : Infinity, rate, fade, !!opts.loop);
      if (!plan) return;
      const t0 = ac.currentTime - el.currentTime / rate;
      const stopAt = scheduleEnd(fader.gain, null, t0, plan);
      cutTimer = window.setTimeout(() => {
        stopped = true;
        teardown();
      }, Math.max(0, stopAt - ac.currentTime) * 1000 + 30);
    },
    { once: true },
  );
  el.addEventListener("ended", () => !el.loop && teardown(), { once: true });
  const start = () => {
    if (stopped) return;
    void el.play().catch(() => {});
  };
  if (opts.when && ctx) {
    const wait = Math.max(0, (opts.when - ctx.currentTime) * 1000);
    window.setTimeout(start, wait);
  } else start();
  const handle = {
    gain: g,
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(cutTimer);
      const stopAt = rampOut(fader.gain, null, ac.currentTime, stopFadeSec(fade));
      window.setTimeout(teardown, Math.max(0, stopAt - ac.currentTime) * 1000 + 30);
    },
  };
  capture?.push(handle);
  if (CUT_PREV.has(name)) {
    playing[name]?.stop();
    playing[name] = handle;
  }
  return handle;
}

type PlayOpts = { gain?: number; rate?: number; pan?: number; loop?: boolean; when?: number; onEnded?: () => void; offset?: number; layer?: LayerTiming };

function playBuf(name: string, opts: PlayOpts = {}): { stop: () => void; gain: GainNode } | null {
  const fx = fxPick(name, isSetSlot(name) && trimSet ? trimSet : DEFAULT_SET);
  if (fx) return playFxEffect(slotHead(name), fx.e, opts, fx.fx.music);
  if (!pinned && (!setupLive || rawPlay || !touched.has(name))) return playBufFrom(name, name, opts);
  if (!ctx || !sfx) return null;
  let p: Pick | null;
  if (pinned && slotHead(pinned.bus) === slotHead(name)) p = pinned;
  // Člen rodiny požičaný iným slotom hrá sám seba, kým ho admin neodstránil.
  else if (slotMembers(name).length > 1 && !setup.slots[name]?.off) return playBufFrom(name, name, opts);
  else p = choose(name);
  if (!p) {
    if (!slotSilent(name)) return setup.slots[name]?.off ? null : playBufFrom(name, name, opts);
    if (opts.onEnded) window.setTimeout(opts.onEnded, 0);
    return { stop: () => {}, gain: ctx.createGain() };
  }
  logSound("play", name, p.src);
  return playBufFrom(p.bus, p.src, opts);
}

function playBufFrom(name: string, from: string, opts: PlayOpts): { stop: () => void; gain: GainNode } | null {
  const b = bufs[from];
  if (!ctx || !sfx) return null;
  if (!b && ctx && opts.layer && layerEdited(opts.layer) && stored[from]) {
    const ac = ctx;
    const g = ac.createGain();
    let cancelled = false;
    let inner: { stop: () => void; gain: GainNode } | null = null;
    const began = ac.currentTime;
    const savedScope = scope;
    void ensureFxBuffer(from).then(() => {
      if (cancelled || ctx !== ac || !bufs[from]) return;
      const wait = Math.max(0, (opts.when ?? began) - ac.currentTime);
      const prev = scope;
      scope = savedScope;
      try { inner = playBufFrom(name, from, { ...opts, when: ac.currentTime + wait }); }
      finally { scope = prev; }
    });
    return { gain: g, stop: () => { cancelled = true; inner?.stop(); } };
  }
  const trim = trimLive || adminMode ? makeTrim(from, scope ?? name, trimSet) : null;
  if (!b) return custom.has(from) ? playBlob(name, from === name && !trim ? opts : { ...opts, src: from, trim }) : null;
  const bus = voiceBus(scope ?? name);
  const ac = ctx;
  const fade = voiceFade(scope ?? name);
  const rate = opts.rate ?? 1;
  const t = opts.when ?? ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.loop = !!opts.loop;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.85, t);
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan ?? 0)), t);
  // Own fader after the voice gain: cut-off / stop ramps live here, untouched by callers moving `gain`.
  const fader = ctx.createGain();
  fader.gain.setValueAtTime(1, t);
  const layerTiming = opts.layer && layerEdited(opts.layer) ? opts.layer : null;
  const layerEnv = layerTiming ? layerEnvelope(layerTiming, b.duration, rate, !!opts.loop) : null;
  if (layerEnv) {
    const timer = parseLayerTiming(layerTiming!);
    // Náhodný štart hudby ostáva, ak vrstva nemá vlastné Od ani Dĺžku.
    if (opts.loop && opts.offset && timer.trimStartMs === 0 && timer.lengthMs === null) {
      layerEnv.start = Math.min(opts.offset, Math.max(0, b.duration - 0.01));
    }
    if (opts.loop && (timer.trimStartMs > 0 || timer.lengthMs !== null)) {
      src.loopStart = layerEnv.start;
      src.loopEnd = layerEnv.end;
    }
  }
  src.connect(p);
  p.connect(g);
  if (layerEnv) {
    // Vlastná obálka vrstvy: násobí sa s fade slota aj s predčasným zastavením.
    const lf = ac.createGain();
    g.connect(lf);
    lf.connect(fader);
    scheduleLayerEnvelope(lf.gain, layerEnv, Math.max(t, 0), !!opts.loop);
    releaseOnEnd(src, lf);
  } else g.connect(fader);
  fader.connect(trim ? trimNode(trim, bus ?? sfx) : bus ?? sfx);
  // Visualizer reads the voice gain, i.e. before the per-sound and master volume.
  const tapped = VIZ_KEYS.has(name) && tapNode(g);
  releaseOnEnd(src, p, g, fader);
  if (trim) { releaseOnEnd(src, trim.node!); src.addEventListener("ended", () => liveTrims.delete(trim), { once: true }); }
  if (opts.onEnded) src.addEventListener("ended", opts.onEnded, { once: true });
  src.start(t, layerEnv ? layerEnv.start : opts.offset && b.duration > opts.offset ? opts.offset : 0);
  // Cut at Max. dĺžka, or fade into the natural end when only Fade out is set (cue-fade endPlan).
  const plan = endPlan(layerEnv ? b.duration - layerEnv.start : b.duration, rate, fade, !!opts.loop);
  if (layerEnv && !opts.loop) {
    const layerEnd = layerEnv.duration;
    if (plan && plan.endAt < layerEnd) scheduleEnd(fader.gain, src, t, plan);
    else {
      if (plan && fade.fadeMs > 0 && !parseLayerTiming(layerTiming!).fadeOutMs) {
        // Slotový fade out, keď vrstva nemá vlastný.
        const fo = Math.min(layerEnd, fade.fadeMs / 1000);
        scheduleEnd(fader.gain, src, t, { endAt: layerEnd, fadeStart: layerEnd - fo, fadeLen: fo });
      } else src.stop(t + layerEnd + 0.005);
    }
  } else if (plan) scheduleEnd(fader.gain, src, t, plan);
  else if (!opts.loop) src.stop(t + b.duration / rate + 0.02);
  let stopped = false;
  const handle = {
    gain: g,
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (tapped) untapViz(g);
      // Replaces a later scheduled end; the ramp starts from wherever the fader is (also mid-fade).
      rampOut(fader.gain, src, Math.max(ac.currentTime, t), stopFadeSec(fade));
    },
  };
  capture?.push(handle);
  if (CUT_PREV.has(name)) {
    playing[name]?.stop();
    playing[name] = handle;
  }
  return handle;
}

function env(duration: number, peak: number, attack = 0.005, when = 0): GainNode | null {
  if (!ctx || !sfx) return null;
  const g = ctx.createGain();
  const t = when || ctx.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  g.connect(synthOut() ?? sfx);
  return g;
}

function tone(type: OscillatorType, freq: number, duration: number, peak = 0.1, slide?: number, when?: number, pan = 0): void {
  if (!ctx || !sfx) return;
  const t = when ?? ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + duration);
  const g = env(duration, peak, 0.006, t);
  if (!g) return;
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
  o.connect(p);
  p.connect(g);
  releaseOnEnd(o, p, g);
  o.start(t);
  o.stop(t + duration + 0.03);
}

function noise(kind: "white" | "brown", duration: number, peak: number, hp = 200, lp = 2400, when?: number, pan = 0): void {
  if (!ctx || !sfx) return;
  const buf = kind === "brown" ? brownBuf : whiteBuf;
  if (!buf) return;
  const t = when ?? ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 0.88 + Math.random() * 0.22;
  const f1 = ctx.createBiquadFilter();
  f1.type = "highpass";
  f1.frequency.value = hp;
  const f2 = ctx.createBiquadFilter();
  f2.type = "lowpass";
  f2.frequency.value = lp;
  const g = env(duration, peak, 0.003, t);
  if (!g) return;
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
  src.connect(f1);
  f1.connect(f2);
  f2.connect(p);
  p.connect(g);
  releaseOnEnd(src, f1, f2, p, g);
  src.start(t);
  src.stop(t + duration + 0.03);
}

export function playClick(): void {
  withCue("click", () => {
    if (!playBuf("click", { gain: 0.7, rate: 0.95 + Math.random() * 0.1 })) {
      noise("white", 0.04, 0.06, 1200, 5000);
      tone("triangle", 880, 0.05, 0.035);
    }
  });
}

export function playCollect(): void {
  withCue("collect", () => {
    if (!playBuf("collect", { gain: 0.72, rate: 0.96 + Math.random() * 0.08 })) {
      playCoin();
    }
  });
}

export function startSpin(): void {
  withCue("spin", () => {
    if (!ctx || !sfx) return;
    stopSpin();
    duckMusic(0.45);
    liveBed?.duck(0.78);
    const sample = playBuf("spin", { gain: 0.62, loop: true, rate: 1 });
    if (sample) {
      spinNodes = { gain: sample.gain, stop: sample.stop };
      return;
    }
    if (!whiteBuf || !brownBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 920;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.value = 0.07;
    src.connect(bp);
    bp.connect(g);
    g.connect(synthOut() ?? sfx);
    releaseOnEnd(src, bp, g);
    src.start();
    spinNodes = {
      gain: g,
      stop: () => {
        g.gain.setTargetAtTime(0.0001, ctx!.currentTime, 0.05);
        window.setTimeout(() => {
          try {
            src.stop();
          } catch {
            /* already */
          }
        }, 90);
      },
    };
  });
}

export function setSpinEnergy(t: number): void {
  if (!ctx || !spinNodes) return;
  const x = Math.max(0, Math.min(1, t));
  spinNodes.gain.gain.setTargetAtTime(((setupLive ? anyBuf("spin") : bufs.spin) ? 0.62 : 0.07) * x, ctx.currentTime, 0.05);
}

export function stopSpin(): void {
  spinNodes?.stop();
  spinNodes = null;
  liveBed?.duck(1);
}

const LAND_KEYS = ["land", "land2", "land3"] as const;
let lastLand = -1;

export function playLand(col = 0): void {
  const pan = (col / 5) * 1.3 - 0.65;
  const fam = familyPick("land");
  if (fam) { withPin(fam, () => withCue(fam.bus, () => playBuf(fam.bus, { gain: 0.38, rate: 0.97 + Math.random() * 0.06, pan }))); return; }
  let pick = Math.floor(Math.random() * LAND_KEYS.length);
  if (pick === lastLand) pick = (pick + 1 + Math.floor(Math.random() * 2)) % LAND_KEYS.length;
  lastLand = pick;
  const name = LAND_KEYS[pick];
  withCue(name, () => {
    if (!playBuf(name, { gain: 0.38, rate: 0.97 + Math.random() * 0.06, pan })) {
      noise("white", 0.055, 0.13, 1800, 7000, undefined, pan);
      tone("sine", 118 - col * 8, 0.14, 0.09, 48, undefined, pan);
    }
  });
}

export function playWin(size: "spark" | "full" = "spark"): void {
  withCue(size === "full" ? "winFull" : "win", () => {
    if (size === "full") {
      if (playBuf("winFull", { gain: 0.62 })) return;
    } else if (playBuf("win", { gain: 0.72, rate: 0.94 + Math.random() * 0.12 })) {
      return;
    }
    if (!ctx) return;
    const t = ctx.currentTime;
    if (size === "full") {
      tone("sine", 261, 0.32, 0.05, undefined, t);
      tone("sine", 329, 0.34, 0.045, undefined, t + 0.05);
      tone("sine", 392, 0.36, 0.05, undefined, t + 0.1);
    } else {
      tone("sine", 392, 0.18, 0.045, 330, t);
      tone("sine", 523, 0.16, 0.03, undefined, t + 0.02);
    }
  });
}

export function playCoin(): void {
  withCue("coin", () => {
    if (!playBuf("coin", { gain: 0.65, rate: 0.96 + Math.random() * 0.08 })) {
      tone("sine", 1480, 0.12, 0.05, 1360);
    }
  });
}

export function playTicketOk(): void {
  withCue("ticketOk", () => {
    if (!playBuf("ticketOk", { gain: 0.9 })) playCoin();
  });
}

export function playPayout(): void {
  withCue("payout", () => {
    if (!playBuf("payout", { gain: 0.46 })) playCoin();
  });
}

export function playTumble(cascade = 0): void {
  withCue("tumble", () => {
    playing["pop"]?.stop();
    const rate = Math.min(1.12, 0.96 + cascade * 0.03);
    if (!playBuf("tumble", { gain: Math.min(0.9, 0.62 + cascade * 0.06), rate })) {
      noise("brown", 0.32, 0.11, 50, 900);
    }
  });
}

export function playPop(): void {
  withCue("pop", () => {
    if (!playBuf("pop", { gain: 0.7 }) && !playBuf("electric", { gain: 0.55 })) {
      noise("white", 0.1, 0.12, 600, 7000);
    }
  });
}

/**
 * One-shot that waits (≤ CUE_WAIT_MS) for an upload still downloading / decoding instead of silently
 * playing something else or nothing (lib/slot/cue-ready cueRoute). `fallback` runs when the upload is not
 * usable in time and no built-in buffer is decoded.
 */
function playSoon(
  name: string,
  opts: { gain?: number; rate?: number; pan?: number },
  fallback?: () => void,
): void {
  if (!ctx || !sfx) return;
  if (setupLive && touched.has(name) && (slotSilent(name) || extraReady(name))) { playBuf(name, opts); return; }
  const owner = scope;
  const asked = performance.now();
  const ev = layer;
  const scoped = (fn: () => void) => (owner ? withCue(owner, fn) : fn());
  const run = (fn: () => void) => (ev ? withEvent(ev, () => scoped(fn)) : scoped(fn));
  const attempt = (final: boolean, seen?: Promise<void>) => {
    if (custom.has(name) && !bufs[name] && !decoding[name] && !decodeFailed.has(name)) void decodeCustom(name);
    const how = cueRoute({
      decoded: Boolean(bufs[name]),
      // Until the short uploads are in, an upload may still be on its way (or not even listed yet).
      remote: !shortSettled && (!keysKnown || remoteKeys.has(name)),
      stored: custom.has(name),
      failed: decodeFailed.has(name),
      loading: !custom.has(name) && Boolean(pending[name]) && !bufs[name],
      waitedMs: final ? Number.POSITIVE_INFINITY : performance.now() - asked,
      maxWaitMs: CUE_WAIT_MS,
    });
    if (how === "wait") {
      const ready = custom.has(name) ? decoding[name] : shortSettled ? pending[name] : shortGate;
      // Nothing to wait on, or the thing we waited on already settled without a buffer: stop waiting.
      if (!ready || ready === seen) {
        attempt(true);
        return;
      }
      const left = Math.max(0, CUE_WAIT_MS - (performance.now() - asked));
      const timeout = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(true), left));
      void Promise.race([ready.then(() => false), timeout]).then((timedOut) => attempt(timedOut, ready));
      return;
    }
    run(() => {
      if (how === "buffer" || how === "element") {
        if (playBuf(name, opts)) return;
      }
      fallback?.();
    });
  };
  attempt(false);
}

/** Rampa: every can drop (after the reels stop and after a tumble, lib/slot/cue-ready canEventCue), with Elektrika. */
export function playZap(): void {
  wake();
  playSoon("electric", { gain: 0.7, rate: 1.05 });
  playSoon("zap", { gain: 0.8 }, () =>
    withCue("zap", () => {
      noise("white", 0.08, 0.2, 1800, 9000);
      tone("sawtooth", 520, 0.1, 0.06, 70);
    }),
  );
}

/**
 * Land sound of the n-th scatter on the board (every scatter, from the first). Called when it really lands
 * (reel stopped / cascade drop ended, see lib/slot/scatter-sfx). `delayMs` spaces scatters landing together.
 * `thunder`: this land brought the board to 4+ scatters.
 */
export function playScatterLand(n: number, delayMs = 0, thunder = false): void {
  const play = () => playBuf("scatter", { gain: 0.45 + n * 0.08, rate: 0.92 + n * 0.04 });
  if (delayMs > 0) window.setTimeout(play, delayMs);
  else play();
  if (thunder) playThunder();
}

/** +5 4KA TV announcement (retrigger): the old cue minus the harp (harp is only the exact-3 settle cue now). */
export function playRetrigger(): void {
  playEvent("ev_retrigger", () => {
    playBuf("collect", { gain: 0.55 });
    playThunder();
  });
}

/** Third scatter: the settled final board has exactly 3 scatters (never on 4+). Harp + Zber, as the old 3rd-land cue. */
export function playThirdScatter(): void {
  playBuf("harp", { gain: 0.45 + 3 * 0.08, rate: 0.92 + 3 * 0.04 });
  playBuf("collect", { gain: 0.55 });
}

/**
 * Tease loop while reels still run with 2+ scatters. `cue` picks the slot (lib/slot/anticipation antiCue); an empty
 * anticipation3 / anticipation2 falls back down the chain and then plays on the slider of the slot that sounds.
 * Returns the slot that actually plays (null if nothing started, e.g. already running or no audio).
 */
export function startAnticipate(cue: AntiCue = "anticipate"): AntiCue | null {
  if (!ctx || !sfx || anticipateNodes) return null;
  const set = rotation.current;
  const inSet = set === DEFAULT_SET ? null : setAntiSlot(cue, (k) => livePool(k, set).some((p) => srcReady(p.src)));
  const pin = inSet ? choose(inSet, set) : null;
  const key = inSet && pin ? (inSet as AntiCue) : antiFallback(cue, ownCue);
  logSound("anticipate", key, pin ? pin.src : key);
  trimSet = set;
  withPin(pin, () => withCue(key, () => {
    if (!ctx || !sfx || anticipateNodes) return;
    duckMusic(0.16);
    const t = ctx.currentTime;
    const bed = playBuf(key, { gain: 0.01, loop: true, rate: 1 });
    if (bed) {
      bed.gain.gain.setValueAtTime(0.01, t);
      bed.gain.gain.linearRampToValueAtTime(0.78, t + 0.18);
      anticipateNodes = {
        stop: () => {
          bed.gain.gain.setTargetAtTime(0.0001, ctx!.currentTime, 0.18);
          window.setTimeout(bed.stop, 380);
        },
      };
      return;
    }
    const harp = playBuf("harp", { gain: 0.12, rate: 0.82, loop: true });
    if (harp) {
      harp.gain.gain.linearRampToValueAtTime(0.4, t + 1.2);
      anticipateNodes = {
        stop: () => {
          harp.gain.gain.setTargetAtTime(0.0001, ctx!.currentTime, 0.2);
          window.setTimeout(harp.stop, 400);
        },
      };
    }
  }));
  trimSet = 0;
  return anticipateNodes ? key : null;
}

export function stopAnticipate(): void {
  anticipateNodes?.stop();
  anticipateNodes = null;
}

export function playThunder(): void {
  withCue("thunder", () => {
    if (!playBuf("thunder", { gain: 0.9 })) {
      noise("brown", 0.7, 0.24, 20, 380);
      noise("white", 0.12, 0.16, 900, 6000);
    }
  });
}

const canDropGate = createSfxGate(CAN_DROP_WINDOW_MS);
const canStrikeGate = createSfxGate(CAN_STRIKE_GAP_MS);

/**
 * Dedupes a can-drop key. The Plechovka slot itself plays only when a winning multiplier is counted
 * (playMult), not while the cans are falling.
 */
export function playCanDrop(key: string): boolean {
  return canDropGate.take(key, performance.now());
}

/**
 * Blesk do plechovky: once per spin (lib/slot/can-sfx canBoltKey), on the first bolt, however many cans
 * ignite. Own upload, else the built-in crackle (Elektrika's file), else a synth zap, all on this slot's slider.
 */
export function playCanLightning(key: string): boolean {
  if (!canStrikeGate.take(key, performance.now())) return false;
  wake();
  withCue("can_lightning", () =>
    playSoon("can_lightning", { gain: 0.8, rate: 0.97 + Math.random() * 0.06 }, () => {
      noise("white", 0.09, 0.22, 2200, 9000);
      tone("sawtooth", 880, 0.12, 0.05, 140);
    }),
  );
  return true;
}

/**
 * CHÉMIA PLECHOVIEK: coloured can landing. A heavy metallic thump (sub drop + tin ping), a little
 * brighter for every extra coloured can. Synth on the can bus, so the master volume and mute apply.
 */
export function playSpekLand(n = 1): void {
  playEvent("ev_spek_land", () => spekLandSynth(n));
}

function spekLandSynth(n = 1): void {
  withCue("can", () => {
    const k = Math.min(4, Math.max(1, n));
    tone("sine", 150, 0.22, 0.16, 46);
    noise("brown", 0.12, 0.08, 60, 900);
    tone("triangle", 1180 + k * 120, 0.09, 0.035, 900, undefined, k % 2 ? 0.2 : -0.2);
  });
}

/** Combo stinger: zap for a good reaction / fusion, crackle-boom for SKRAT, buzz for a backfire. */
export function playSpekCombo(kind: string): void {
  const id = kind === "clash" ? "ev_spek_clash" : kind === "backfire" || kind === "bad" ? "ev_spek_bad" : "ev_spek_good";
  playEvent(id, () => spekComboSynth(kind));
}

function spekComboSynth(kind: string): void {
  withCue("can", () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (kind === "clash") {
      noise("white", 0.18, 0.14, 1800, 9000, t);
      tone("square", 95, 0.45, 0.12, 40, t + 0.04);
      noise("brown", 0.5, 0.14, 40, 700, t + 0.06);
      tone("sawtooth", 1400, 0.25, 0.05, 3200, t + 0.02);
      return;
    }
    if (kind === "backfire" || kind === "bad") {
      tone("sawtooth", 330, 0.32, 0.08, 120, t);
      noise("white", 0.12, 0.06, 900, 4000, t);
      return;
    }
    // good, fusion, reaction: rising electric zap.
    tone("sawtooth", 420, 0.22, 0.06, 1600, t);
    tone("triangle", 880, 0.3, 0.05, 1760, t + 0.05);
    noise("white", 0.1, 0.05, 2500, 10000, t);
  });
}

/**
 * Tax period sound slots: Daňový debuff (−23 %) when DAŇOVÝ ÚRAD takes from a win, Bez dane buff (+23 %)
 * when BEZ DANE adds to it. Two recordings per slot, one random pick per trigger; while a slot is still
 * playing it never starts again (no overlay). Volume / mute / uploads act through each recording's own cue
 * (withCue → cueBus). An empty slot stays silent (no synth).
 */
const taxPlayer = createTaxPlayer({
  start: (key, done) => {
    let ms: number | null = null;
    const fam = familyPick(key);
    if (fam) {
      withPin(fam, () => withCue(fam.bus, () => {
        if (playBuf(fam.bus, { gain: 0.9, onEnded: done })) ms = (bufs[fam.src]?.duration ?? 0) * 1000;
      }));
      return ms;
    }
    withCue(key, () => {
      if (playOwn(key, { gain: 0.9, onEnded: done })) ms = (bufs[key]?.duration ?? 0) * 1000;
    });
    return ms;
  },
});

export function playTaxMod(slot: string): void {
  if (slot !== TAX_DEBUFF_CUE && slot !== TAX_BUFF_CUE) return;
  wake();
  taxPlayer.play(slot);
}

export function playMult(): void {
  withCue("can", () => {
    if (!playBuf("can", { gain: 1, rate: 0.98 + Math.random() * 0.05 })) {
      playBuf("collect", { gain: 0.5, rate: 0.98 });
    }
  });
}

export function playFsStart(): void {
  withCue("fsStart", () => {
    stopSpin();
    duckMusic(0.18);
    if (!playBuf("fsStart", { gain: 0.82 })) {
      playThunder();
      playBuf("harp", { gain: 0.7 });
    }
  });
}

export function startLiveBed(): void {
  inBonus = true;
  const gen = ++loopGen;
  pendingLoop = "bed";
  void ensureMusic().then(() => {
    if (gen !== loopGen) return;
    startCueLoop("bed");
  });
}

export function startChaseBed(): void {
  if (loopKey === "zasah" && liveEl) return;
  const gen = ++loopGen;
  pendingLoop = "zasah";
  void ensureMusic().then(() => {
    if (gen !== loopGen) return;
    startCueLoop("zasah");
  });
}

export function stopChaseBed(): void {
  if (pendingLoop === "zasah") {
    pendingLoop = null;
    loopGen += 1;
  }
  if (loopKey !== "zasah") return;
  stopLiveBed();
}

function haltLiveBed(): void {
  loopKey = null;
  const tap = vizSource instanceof MediaElementAudioSourceNode ? vizSource : null;
  liveBed?.stop();
  if (tap) untapViz(tap);
  liveBed = null;
  liveEl = null;
  duckMusic(1);
}

/** Hudba s uloženými efektmi: vrstvy, slučka, náhodný štart, prelínanie a playlist. */
function startFxBed(key: string, set: number): boolean {
  const fx = fxMap[fxId(key, set)] ?? (set !== DEFAULT_SET ? fxMap[fxId(key, DEFAULT_SET)] : undefined);
  if (!fx || !ctx || !fx.effects.some((e) => e.layers.length)) return false;
  const srcs = fx.effects.flatMap((e) => e.layers.map((l) => l.src));
  if (srcs.some((k) => !bufs[k])) {
    const gen = loopGen;
    void Promise.all(srcs.map(ensureFxBuffer)).then(() => {
      // Medzitým už hrá pôvodná cesta (loopKey === key). Ak medzitým nikto hudbu nezastavil ani neprepol, prepneme na efekty.
      if (gen !== loopGen || (loopKey !== key && pendingLoop !== key)) return;
      if (srcs.some((k) => bufs[k])) startCueLoop(key);
    });
    // Kým sa dekóduje, hrá pôvodná cesta nižšie.
    return false;
  }
  haltLiveBed();
  pendingLoop = null;
  loopKey = key;
  const m: FxMusic = fx.music ?? { loop: true, randomStart: key === "bed" || key === "zasah", startMin: null, startMax: null, fadeInMs: 0, fadeOutMs: 0, crossfadeMs: 0, shuffle: false };
  const ac = ctx;
  const bus = cueBus(key, true) ?? sfx!;
  const master = ac.createGain();
  master.gain.value = 1;
  master.connect(bus);
  let stopped = false;
  let timer = 0;
  let voices: { src: AudioBufferSourceNode; g: GainNode; trim?: Trim }[] = [];
  let last: string | undefined;
  const live = () => !stopped && loopKey === key;
  const kill = (list: typeof voices, at: number) => {
    for (const v of list) { try { v.src.stop(at); } catch { /* už stojí */ } }
  };
  const startEffect = (first: boolean) => {
    if (!live()) return;
    // Playlist: ďalší efekt. Bez playlistu ostáva pri slučke ten istý efekt.
    const e = !first && !m.shuffle && last ? (fx.effects.find((x) => x.id === last) ?? null) : pickEffect(fx.effects, m.shuffle ? last : undefined);
    if (!e) return;
    last = e.id;
    const i = fx.effects.indexOf(e);
    fxLog.push({ slot: key, set: fx.set, effect: i + 1, id: e.id, layers: e.layers.map((l) => l.src) });
    logSound("bed", key, "Efekt " + (i + 1));
    const bufsL = e.layers.map((l) => ({ l, b: bufs[l.src] }));
    const missing = bufsL.filter((x) => !x.b);
    if (missing.length === bufsL.length) {
      for (const x of missing) decodeLater(x.l.src);
      return;
    }
    const dur = Math.max(...bufsL.map((x) => x.b ? (layerEdited(x.l) ? layerEnvelope(x.l, x.b.duration).duration : x.b.duration) : 0));
    const xf = m.loop && m.crossfadeMs > 0 ? Math.min(m.crossfadeMs / 1000, dur / 3) : 0;
    const t0 = ac.currentTime + 0.02;
    const old = voices;
    voices = [];
    const group = ac.createGain();
    group.connect(master);
    const fadeIn = first ? m.fadeInMs / 1000 : xf;
    group.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : 1, t0);
    if (fadeIn > 0) group.gain.linearRampToValueAtTime(1, t0 + fadeIn);
    if (old.length) {
      // Predchádzajúci efekt doznie počas prelínania.
      const gOld = old[0].g;
      void gOld;
    }
    for (const v of old) {
      const fade = Math.max(xf, 0.05);
      v.g.gain.cancelScheduledValues(t0);
      v.g.gain.setTargetAtTime(0.0001, t0, fade / 3);
      kill([v], t0 + fade + 0.05);
    }
    let endAt = 0;
    for (const { l, b } of bufsL) {
      if (!b) { decodeLater(l.src); continue; }
      const src = ac.createBufferSource();
      src.buffer = b;
      const g = ac.createGain();
      g.gain.value = l.gain * (fxFiles[l.src]?.gain ?? 1);
      const trim = makeTrim(l.src, key, key === "bed" ? set : 0);
      src.connect(g);
      const single = e.layers.length === 1 && m.loop && !m.shuffle && xf === 0;
      src.loop = single;
      let off = m.randomStart ? musicStart(m, b.duration) : 0;
      const at = t0 + l.offsetMs / 1000;
      const dest = trim ? trimNode(trim, group) : group;
      if (layerEdited(l)) {
        const tm = parseLayerTiming(l);
        const le = layerEnvelope(l, b.duration, 1, single);
        if (tm.trimStartMs > 0 || tm.lengthMs !== null) off = le.start;
        else if (single) le.start = Math.min(off, Math.max(0, b.duration - 0.05));
        if (single && (tm.trimStartMs > 0 || tm.lengthMs !== null)) {
          src.loopStart = le.start;
          src.loopEnd = le.end;
        }
        if (!single && tm.trimStartMs === 0 && tm.lengthMs === null && off > 0) {
          // Náhodný štart hudby: fade out musí skončiť s koncom prehrávanej časti.
          const short = layerEnvelope(l, b.duration - Math.min(off, Math.max(0, b.duration - 0.05)));
          le.duration = short.duration; le.fadeIn = short.fadeIn; le.fadeOut = short.fadeOut;
        }
        const lf = ac.createGain();
        g.connect(lf);
        lf.connect(dest);
        releaseOnEnd(src, lf);
        const finish = scheduleLayerEnvelope(lf.gain, le, at, single);
        src.start(at, Math.min(off, Math.max(0, b.duration - 0.005)));
        if (!single) src.stop(finish + 0.005);
        voices.push({ src, g, trim: trim ?? undefined });
        endAt = Math.max(endAt, finish);
        continue;
      }
      g.connect(dest);
      src.start(at, Math.min(off, Math.max(0, b.duration - 0.05)));
      voices.push({ src, g, trim: trim ?? undefined });
      endAt = Math.max(endAt, at + (b.duration - off));
    }
    if (!voices.length) return;
    const span = endAt - t0;
    if (m.loop && (m.shuffle || e.layers.length > 1 || xf > 0 || fx.effects.length > 1)) {
      timer = window.setTimeout(() => startEffect(false), Math.max(200, (span - xf) * 1000));
    } else if (!m.loop) {
      if (m.fadeOutMs > 0) {
        group.gain.setValueAtTime(1, Math.max(t0, endAt - m.fadeOutMs / 1000));
        group.gain.linearRampToValueAtTime(0.0001, endAt);
      }
    }
  };
  startEffect(true);
  liveBed = {
    duck: (amount) => {
      liveDuck = amount;
      master.gain.setTargetAtTime(Math.max(0.18, Math.min(1, amount)), ac.currentTime, 0.08);
    },
    stop: () => {
      stopped = true;
      window.clearTimeout(timer);
      const fade = Math.max(m.fadeOutMs / 1000, stopFadeSec(getCueFade(key)));
      const now = ac.currentTime;
      master.gain.setTargetAtTime(0.0001, now, fade / 3);
      const list = voices;
      window.setTimeout(() => { kill(list, ac.currentTime); try { master.disconnect(); } catch { /* */ } for (const v of list) if (v.trim) liveTrims.delete(v.trim); }, fade * 1000 + 60);
    },
  };
  return true;
}

function startCueLoop(key: string): void {
  unlockAudio();
  {
    const st = key === "bed" ? rotation.current : DEFAULT_SET;
    if (startFxBed(key, st)) return;
  }
  haltLiveBed();
  pendingLoop = null;
  let from = key;
  const set = key === "bed" ? rotation.current : DEFAULT_SET;
  if (set !== DEFAULT_SET) from = choose(key, set)?.src ?? key;
  else if (setupLive && touched.has(key)) {
    if (slotSilent(key)) return;
    from = choose(key)?.src ?? key;
  }
  logSound("bed", key, from);
  loopKey = key;
  const el = new Audio(cueSrc(from));
  const trim = makeTrim(from, key, key === "bed" ? set : 0);
  if (trim) elTrim.set(el, trim);
  el.loop = true;
  el.preload = "auto";
  el.setAttribute("playsinline", "true");
  el.muted = muted;
  liveDuck = 1;
  const vol = () => {
    el.volume = muted ? 0 : elVolume(el, LIVE_VOL * Math.max(0.18, Math.min(1, liveDuck)), key);
  };
  vol();
  const playSafe = () => {
    void (ctx?.state === "suspended" ? ctx.resume() : Promise.resolve()).then(() => {
      // Route through the volume chain first (running context only), then fan out to the visualizer.
      if (liveEl === el && mediaSource(el, key)) {
        if (VIZ_KEYS.has(key)) tapElement(el, key);
        vol();
      }
      void el.play().then(vol).catch(() => {
        window.setTimeout(() => void el.play().then(vol).catch(() => {}), 180);
      });
    });
  };
  const kick = () => {
    const dur = Number.isFinite(el.duration) && el.duration > 2 ? el.duration : 0;
    const span = dur > 2 ? dur - 0.4 : 0;
    const at = span > 0 ? Math.random() * span : 0;
    if (at <= 0) {
      playSafe();
      return;
    }
    let armed = false;
    const go = () => {
      if (armed) return;
      armed = true;
      playSafe();
    };
    el.addEventListener("seeked", go, { once: true });
    try {
      el.currentTime = at;
    } catch {
      go();
    }
    window.setTimeout(go, 500);
  };
  if (el.readyState >= 1) kick();
  else el.addEventListener("loadedmetadata", kick, { once: true });
  liveEl = el;
  liveBed = {
    duck: (amount) => {
      liveDuck = amount;
      vol();
    },
    stop: () => {
      // Fade the element out (the slot's Fade out, at least the anti-click floor), then drop it.
      fadeElement(el, stopFadeSec(getCueFade(key)), () => {
        try {
          el.pause();
          el.removeAttribute("src");
          el.load();
        } catch {
          /* already */
        }
        // The element is dropped; its MediaElementSource would otherwise stay wired to the bus for
        // the rest of the session (one more per bed ↔ zásah switch).
        try {
          elSources.get(el)?.disconnect();
          if (trim) { trim.node?.disconnect(); liveTrims.delete(trim); }
        } catch {
          /* not connected */
        }
      });
    },
  };
}

export function stopLiveBed(): void {
  inBonus = false;
  loopGen += 1;
  pendingLoop = null;
  haltLiveBed();
}

function vizNode(): AnalyserNode | null {
  if (!ctx) return null;
  if (!vizAnalyser) {
    vizAnalyser = ctx.createAnalyser();
    vizAnalyser.fftSize = VIZ.FFT_SIZE;
    vizAnalyser.smoothingTimeConstant = VIZ.SMOOTHING;
    vizAnalyser.minDecibels = VIZ.MIN_DB;
    vizAnalyser.maxDecibels = VIZ.MAX_DB;
  }
  return vizAnalyser;
}

/** AudioBuffer path: fan the bed's gain out to the analyser too. Output is untouched (the analyser has no outputs wired). */
function tapNode(node: AudioNode): boolean {
  const an = vizNode();
  if (!an) return false;
  if (vizSource && vizSource !== node) untapViz(vizSource);
  node.connect(an);
  vizSource = node;
  return true;
}

/**
 * HTMLAudioElement path. A media element can only be read through the graph and may have only
 * one MediaElementSource, so reuse the volume chain's mediaSource(el, key) (element → per-sound
 * gain → audioOut → volume → limiter → speakers) and fan it out to the analyser, which thus reads
 * the signal before the per-sound and the player's volume. Never connect to ctx.destination here
 * (it would skip the volume). mediaSource() only captures while the context is running: otherwise
 * the bed plays directly and the visualizer just breathes.
 */
function tapElement(el: HTMLAudioElement, key: string): boolean {
  if (!ctx || ctx.state !== "running" || tappedEls.has(el)) return false;
  const an = vizNode();
  if (!an) return false;
  const node = mediaSource(el, key);
  if (!node) return false;
  tappedEls.add(el);
  if (vizSource) untapViz(vizSource);
  node.connect(an);
  vizSource = node;
  return true;
}

function untapViz(node: AudioNode): void {
  if (vizSource !== node) return;
  try {
    if (vizAnalyser) node.disconnect(vizAnalyser);
  } catch {
    /* already */
  }
  vizSource = null;
}

/**
 * The bed loop's analyser while the 4KA TV bed is actually flowing through a running
 * AudioContext, otherwise null (muted, suspended, not tapped, other loop).
 */
export function bedAnalyser(): AnalyserNode | null {
  if (!ctx || ctx.state !== "running" || !vizSource || !vizAnalyser || muted) return null;
  return vizAnalyser;
}

/**
 * Seconds between the analyser seeing a sample and the speaker playing it (base + output latency,
 * as far as the browser reports them; 0 where unsupported). The visualizer holds frames back by this.
 */
export function bedLatency(): { output: number; base: number } {
  const c = ctx as (AudioContext & { outputLatency?: number }) | null;
  return { output: c?.outputLatency ?? 0, base: c?.baseLatency ?? 0 };
}

function ownCue(key: string): boolean {
  if (setupLive && !rawPlay && touched.has(key)) return slotSilent(key) || Boolean(anyBuf(key));
  return isRecordedCue(key) && Boolean(bufs[key]);
}

function playOwn(
  key: string,
  opts: { gain?: number; rate?: number; pan?: number; loop?: boolean; when?: number; onEnded?: () => void } = {},
): boolean {
  if (!ownCue(key)) return false;
  return Boolean(playBuf(key, opts));
}

export function playSiren(): void {
  withCue("zStart", () => {
    stopSpin();
    duckMusic(0.4);
    if (playOwn("zStart", { gain: 0.9 })) return;
    if (!playBuf("kontrola", { gain: 0.92 })) playBuf("siren", { gain: 0.7 });
  });
}

export function playHackTravel(): void {
  withCue("zTravel", () => {
    if (playOwn("zTravel", { gain: 0.55 })) return;
    playBuf("zap", { gain: 0.35, rate: 1.4 });
  });
}

export function playHack(): void {
  withCue("zHit", () => {
    if (playOwn("zHit", { gain: 0.8 })) return;
    playBuf("coin", { gain: 0.7, rate: 1.2 });
  });
}

let nsSfx = 0.55;
let nsHitAt = -Infinity;
let muff: BiquadFilterNode | null = null;

/** Night-shift hits only. Short, dull, and easy to miss if they pile up. */
export function setNsSfx(value: number): void {
  nsSfx = Math.max(0, Math.min(1, value));
}

export function playSoftHit(kind: "hit" | "big" | "riser" | "heart" | "drop" = "hit"): void {
  if (!layer && eventOwned("ev_nocna") && nsSfx > 0.01 && !muted) {
    unlockAudio();
    playEvent("ev_nocna", () => {});
    return;
  }
  unlockAudio();
  if (!ctx || !sfx || nsSfx <= 0.01 || muted) return;
  const now = ctx.currentTime;
  if ((kind === "hit" || kind === "heart") && !synthTap && now - nsHitAt < 0.14) return;
  if (kind === "hit" || kind === "big") nsHitAt = now;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  filter.type = "lowpass";
  filter.frequency.value = kind === "big" ? 880 : kind === "riser" ? 1400 : 560;
  const variant = Math.floor(Math.random() * 4);
  const base = kind === "heart" ? 62 : kind === "riser" ? 160 : kind === "drop" ? 120 : 196;
  osc.type = kind === "heart" ? "sine" : "triangle";
  osc.frequency.value = base * (0.9 + variant * 0.045) * (0.96 + Math.random() * 0.08);
  const peak = (kind === "big" ? 0.14 : kind === "heart" ? 0.07 : kind === "riser" ? 0.05 : 0.08) * nsSfx;
  const dur = kind === "riser" ? 0.42 : kind === "big" ? 0.2 : kind === "heart" ? 0.16 : 0.07;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  if (kind === "riser") osc.frequency.exponentialRampToValueAtTime(Math.max(40, base * 2.1), now + dur);
  if (kind === "drop") duckMusic(0.28);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(cueBus(layer ?? "ev_nocna") ?? sfx);
  osc.start(now);
  osc.stop(now + dur + 0.02);
  releaseOnEnd(osc, filter, gain);
}

/** Pull the bed under a low-pass while life is in the red. Restored on the way out. */
export function muffleMusic(on: boolean): void {
  if (!ctx || !music || !master) return;
  if (on && !muff) {
    muff = ctx.createBiquadFilter();
    muff.type = "lowpass";
    muff.frequency.value = 480;
    try {
      music.disconnect();
      music.connect(muff);
      muff.connect(master);
    } catch {
      muff = null;
    }
  } else if (!on && muff) {
    try {
      music.disconnect(muff);
      muff.disconnect();
      music.connect(master);
    } catch {
      /* already */
    }
    muff = null;
  }
}

export function playStrike(): void {
  withCue("zFs", () => {
    if (playOwn("zFs", { gain: 0.75 })) return;
    playBuf("thunder", { gain: 0.5 });
  });
}

export function playEscape(): void {
  withCue("zEscape", () => {
    if (playOwn("zEscape", { gain: 0.85 })) return;
    playBuf("ticketOk", { gain: 0.8 });
    playBuf("harp", { gain: 0.45 });
  });
}

export function playTaxLoss(): void {
  withCue("zTax", () => {
    if (playOwn("zTax", { gain: 0.75 })) return;
    playBuf("tableB", { gain: 0.7 });
  });
}

export function playChaseNeutral(): void {
  withCue("zNeutral", () => {
    playOwn("zNeutral", { gain: 0.8 });
  });
}

let heartTimer = 0;
let heartNodes: OscillatorNode[] = [];

function synthHeartbeat(): void {
  if (!ctx || !sfx || muted) return;
  const now = ctx.currentTime;
  for (const delay of [0, 0.16]) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(55, now + delay);
    g.gain.setValueAtTime(0.0001, now + delay);
    g.gain.exponentialRampToValueAtTime(0.35, now + delay + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.14);
    osc.connect(g);
    g.connect(synthOut() ?? sfx);
    releaseOnEnd(osc, g);
    // Keep only the voices still to play: a long ZÁSAH chase beats every 850 ms.
    osc.addEventListener("ended", () => (heartNodes = heartNodes.filter((n) => n !== osc)), { once: true });
    osc.start(now + delay);
    osc.stop(now + delay + 0.16);
    heartNodes.push(osc);
  }
}

export function stopHeartbeat(): void {
  window.clearInterval(heartTimer);
  heartTimer = 0;
  for (const node of heartNodes) {
    try {
      node.stop();
    } catch {
      /* already stopped */
    }
  }
  heartNodes = [];
}

export function startHeartbeat(): void {
  stopHeartbeat();
  if (muted) return;
  unlockAudio();
  const beat = () => {
    if (muted) return;
    withCue("zHeart", () => {
      if (playOwn("zHeart", { gain: 0.85 })) return;
      synthHeartbeat();
    });
  };
  beat();
  const dur = ownCue("zHeart") ? (anyBuf("zHeart")?.duration ?? 0) : 0;
  const gap = dur > 0.2 ? Math.max(850, Math.round(dur * 1000) + 80) : 850;
  heartTimer = window.setInterval(beat, gap);
}

let cuePreview: { stop: () => void } | null = null;
let cuePreviewTimer = 0;

/**
 * Player's per-sound preview (Settings): the slot's own sample through its per-sound bus and the
 * master volume, with its cut-off + fade, so it sounds exactly as in the game. Loops stop (with the fade)
 * after a few seconds; stopCuePreview() mid-sound fades out like an early stop in the game.
 * Returns false while the sample is not decoded yet (or the slot is empty).
 */
export function previewCue(key: string): boolean {
  unlockAudio();
  stopCuePreview();
  if (!(key in FILES)) return false;
  if (EVENT_KEYS.has(key) && !custom.has(key)) {
    const run = EVENT_PREVIEW[key];
    if (!run) return false;
    return previewLive(() => withEvent(key, run));
  }
  const own = (k: string) => isRecordedCue(k) && Boolean(bufs[k]);
  if (SYNTH_PREVIEW[key] && !own(key)) return previewLive(SYNTH_PREVIEW[key]);
  if (key === "zHeart" && !own("zHeart")) {
    previewHeartbeat();
    return true;
  }
  if (MUSIC_KEYS.has(key)) return previewLoopEl(key);
  const loop = key === "spin" || key === "anticipate" || key === "anticipation2" || key === "anticipation3";
  // An empty anticipation 2 / 3 previews what the game plays instead (the fallback chain, on that slot's slider).
  const src = key === "anticipation2" || key === "anticipation3" ? antiFallback(key, own) : key;
  // An upload not decoded yet: decode first, then play from the buffer (never the <audio> fallback, which can
  // only approximate the fade), unless decoding failed for good.
  if (custom.has(src) && !bufs[src] && !decodeFailed.has(src) && stored[src]) {
    const token = ++previewToken;
    const inSetNow = trimSet;
    void decodeCustom(src).then(() => {
      if (token === previewToken) { trimSet = inSetNow; startPreview(src, loop); trimSet = 0; }
    });
    return true;
  }
  return startPreview(src, loop);
}

let previewToken = 0;

/** Preview of a sound that is not one plain file: the game's own play function, stoppable. */
function previewLive(run: () => void): boolean {
  zboxMissBusyUntil = 0;
  const got: { stop: () => void }[] = [];
  capture = got;
  rawPlay = true;
  try {
    run();
  } finally {
    rawPlay = false;
    capture = null;
  }
  cuePreview = { stop: () => got.forEach((h) => h.stop()) };
  return true;
}

function startPreview(src: string, loop: boolean): boolean {
  stopCuePreview();
  const handle = withCue(src, () => playBufFrom(src, src, { gain: 0.85, loop }));
  if (!handle) {
    void loadBank();
    return false;
  }
  cuePreview = handle;
  if (loop) cuePreviewTimer = window.setTimeout(stopCuePreview, 5000);
  return true;
}

let previewEl: HTMLAudioElement | null = null;
let previewKey = "";
let previewGen = 0;
let previewFadeCancel: () => void = () => {};

/** Keep a direct-playing preview element in step with the sliders (routed ones follow the graph). */
function refreshPreviewEl(): void {
  if (previewEl && previewKey && !previewEl.paused) previewEl.volume = muted ? 0 : elVolume(previewEl, LIVE_VOL, previewKey);
}

/** Bed / zásah preview: an <audio> like the game's loop, on the same "el:<key>" bus. */
function previewLoopEl(key: string, from = key): boolean {
  const inSetNow = trimSet;
  const gen = ++previewGen;
  void ensureMusic().then(() => {
    if (gen !== previewGen) return;
    const src = cueSrc(from);
    if (!src) return;
    if (!previewEl) {
      previewEl = new Audio();
      previewEl.preload = "auto";
      previewEl.setAttribute("playsinline", "true");
    }
    const el = previewEl;
    previewKey = key;
    previewFadeCancel();
    const prevTrim = elTrim.get(el);
    if (prevTrim) { prevTrim.src = from; prevTrim.bus = key; prevTrim.set = inSetNow; if (prevTrim.node) { prevTrim.node.gain.cancelScheduledValues(0); prevTrim.node.gain.value = trimOf(prevTrim); } }
    else if (!elSources.has(el)) { const t = makeTrim(from, key, inSetNow); if (t) elTrim.set(el, t); }
    el.pause();
    el.loop = true;
    el.src = src;
    void (ctx?.state === "suspended" ? ctx.resume() : Promise.resolve()).then(() => {
      if (gen !== previewGen) return;
      mediaSource(el, key);
      el.volume = muted ? 0 : elVolume(el, LIVE_VOL, key);
      void el.play().catch(() => {});
    });
    cuePreview = {
      stop: () => {
        previewFadeCancel = fadeElement(el, stopFadeSec(getCueFade(key)), () => el.pause());
      },
    };
    cuePreviewTimer = window.setTimeout(stopCuePreview, 5000);
  });
  return true;
}

const previewListeners = new Set<() => void>();
let startingPreview = false;
export function subscribePreviewStop(fn: () => void): () => void {
  previewListeners.add(fn);
  return () => { previewListeners.delete(fn); };
}
export function previewGeneration(): number { return previewToken; }

export function stopCuePreview(): void {
  previewToken++;
  if (!startingPreview) for (const fn of [...previewListeners]) fn();
  previewGen += 1;
  window.clearTimeout(cuePreviewTimer);
  cuePreviewTimer = 0;
  cuePreview?.stop();
  cuePreview = null;
}

/** One beat in the settings preview, before a custom file exists. */
export function previewHeartbeat(): void {
  withCue("zHeart", () => {
    unlockAudio();
    if (isRecordedCue("zHeart") && bufs.zHeart && playBufFrom("zHeart", "zHeart", { gain: 0.85 })) return;
    synthHeartbeat();
  });
}

/** Ž-BOX display / keypad beep (mode strip ticks too). Own upload, else a two-tone synth beep. */
export function playZboxBeep(pitch = 1): void {
  wake();
  withCue("zbox_beep", () => {
    if (playOwn("zbox_beep", { gain: 0.7, rate: pitch })) return;
    tone("square", 1568 * pitch, 0.06, 0.05);
    tone("square", 2093 * pitch, 0.07, 0.04, undefined, (ctx?.currentTime ?? 0) + 0.07);
  });
}

const ZBOX_SCAN_SLOTS = ["zbox_scan", "zbox_scan2", "zbox_scan3"] as const;
let zboxScanBag: string[] = [];

/** Next scan cue: a fresh shuffle every three scans, so the three slots take turns in random order. */
function nextZboxScan(): string {
  if (!zboxScanBag.length) {
    zboxScanBag = [...ZBOX_SCAN_SLOTS];
    for (let i = zboxScanBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = zboxScanBag[i];
      zboxScanBag[i] = zboxScanBag[j];
      zboxScanBag[j] = tmp;
    }
  }
  return zboxScanBag.pop() as string;
}

/** One sound per locker scan. Own upload on that slot, else the Ž-BOX beep. Slot 4 is not in this bag. */
export function playZboxScan(): void {
  wake();
  const fam = familyPick("zbox_scan");
  if (fam) { withPin(fam, () => withCue(fam.bus, () => playBuf(fam.bus, { gain: 0.7 }))); return; }
  const key = nextZboxScan();
  withCue(key, () => {
    if (playOwn(key, { gain: 0.7 })) return;
    if (playOwn("zbox_beep", { gain: 0.7, rate: 0.7 })) return;
    tone("square", 1568 * 0.7, 0.06, 0.05);
    tone("square", 2093 * 0.7, 0.07, 0.04, undefined, (ctx?.currentTime ?? 0) + 0.07);
  });
}

/**
 * Ozvena poslednej schránky vlny sa nesmie vrstviť: kým predošlá (aj tá ešte naplánovaná o 160 ms)
 * úplne nedohrá, ďalšia sa nespustí. Pri spame klikania v Ž-BOXe tak neznie viackrát cez seba.
 */
let zboxTailBusyUntil = 0;
function bufSeconds(key: string): number | null {
  const b = anyBuf(key);
  return b && b.duration > 0 ? b.duration : null;
}
export function playZboxScanTail(): void {
  const now = performance.now();
  if (now < zboxTailBusyUntil) return;
  const own = bufSeconds("zbox_scan4");
  const beep = bufSeconds("zbox_beep");
  const secs = own ?? (beep != null ? beep / 0.55 : 0.25);
  zboxTailBusyUntil = now + 160 + secs * 1000 + 40;
  window.setTimeout(() => {
    wake();
    withCue("zbox_scan4", () => {
      if (playOwn("zbox_scan4", { gain: 0.62 })) return;
      if (playOwn("zbox_beep", { gain: 0.4, rate: 0.55 })) return;
      tone("square", 1568 * 0.5, 0.09, 0.04);
      tone("square", 2093 * 0.5, 0.12, 0.03, undefined, (ctx?.currentTime ?? 0) + 0.1);
    });
  }, 160);
}

/** Mode strip tick (quiet beep while the tiles pass). */
export function playStripTick(): void {
  wake();
  playEvent("ev_strip_tick", stripTickSound);
}

function stripTickSound(): void {
  withCue("zbox_beep", () => {
    if (playOwn("zbox_beep", { gain: 0.25, rate: 1.5 })) return;
    tone("square", 2400, 0.025, 0.025);
  });
}

/** Door flies open, parcel pops, green lock click. */
export function playZboxOpen(): void {
  wake();
  withCue("zbox_open", () => {
    if (!playBuf("zbox_open", { gain: 0.85, rate: 0.97 + Math.random() * 0.06 })) playBuf("collect", { gain: 0.6 });
    tone("square", 1200, 0.03, 0.05, 600, (ctx?.currentTime ?? 0) + 0.18);
  });
}

/** NEDORUČENÉ: "mimo prevádzky" buzzer. Own upload, else a synth buzzer. */
let zboxMissBusyUntil = 0;
export function playZboxMiss(): void {
  const now = performance.now();
  if (now < zboxMissBusyUntil) return;
  zboxMissBusyUntil = now + (bufSeconds("zbox_miss") ?? 0.34) * 1000 + 40;
  wake();
  withCue("zbox_miss", () => {
    if (playOwn("zbox_miss", { gain: 0.8 })) return;
    tone("sawtooth", 110, 0.32, 0.08);
    tone("square", 116, 0.32, 0.04);
  });
}

/** Doors slam (end, row by row). */
export function playZboxSlam(): void {
  wake();
  withCue("zbox_slam", () => {
    if (!playBuf("zbox_slam", { gain: 0.9, rate: 0.85 + Math.random() * 0.1 })) noise("brown", 0.18, 0.3, 40, 900);
  });
}

/** VŠETKO DORUČENÉ fanfare. */
export function playZboxFull(): void {
  wake();
  withCue("zbox_full", () => {
    stopSpin();
    if (!playBuf("zbox_full", { gain: 0.9 })) playBuf("ticketOk", { gain: 0.8 });
    if (!recordedNow("zbox_full")) playBuf("harp", { gain: 0.5 });
  });
}

/** Kuriérsky príplatok: a can lands on the roof — thunder, then the can sound. */
export function playZboxCan(): void {
  wake();
  if (eventOwned("ev_zbox_can")) return playEvent("ev_zbox_can", playThunder);
  withEvent("ev_zbox_can", playThunder);
  synthTimeout(() => withEvent("ev_zbox_can", playMult), 160);
}

export function playPickStart(): void {
  withCue("kontrola", () => {
    stopSpin();
    duckMusic(0.4);
    if (!playBuf("kontrola", { gain: 0.78 })) playBuf("siren", { gain: 0.4 });
  });
}

export function playBigWin(): void {
  stopSpin();
  duckMusic(0.35);
  playing["tableA"]?.stop();
  playing["tableB"]?.stop();
  playing["bigwin"]?.stop();
  const fam = familyPick("tableA");
  if (fam) { withPin(fam, () => withCue(fam.bus, () => playBuf(fam.bus, { gain: 0.82 }))); return; }
  const key = Math.random() < 0.5 ? "tableA" : "tableB";
  withCue(key, () => {
    if (!playBuf(key, { gain: 0.82 })) {
      playBuf("bigwin", { gain: 0.8 }) || playBuf("winFull", { gain: 0.8 });
    }
  });
}

export function playMaxWin(): void {
  if (eventOwned("ev_max_win")) stopSpin();
  playEvent("ev_max_win", playBigWin);
}

/** MASÍVNA VÝHRA. Own upload if the admin set one, else the existing big-win fanfare. */
export function playMassiveWin(): void {
  withCue("massive", () => {
    stopSpin();
    duckMusic(0.3);
    liveBed?.duck(0.35);
    playing["tableA"]?.stop();
    playing["tableB"]?.stop();
    playing["bigwin"]?.stop();
    if (playOwn("massive", { gain: 0.9 })) return;
    playBigWin();
  });
}

export function startAmbience(): void {
  if (musicTimer !== null) {
    window.clearTimeout(musicTimer);
    musicTimer = null;
  }
  if (music && ctx) music.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
  void ensureMusic();
}

export function resumeIfNeeded(): void {
  if (ctx?.state === "suspended") void ctx.resume();
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      resumeIfNeeded();
      if (liveEl && !muted) void liveEl.play().catch(() => {});
    } else {
      liveEl?.pause();
    }
  });
}

/** KOLESO host lines (fictional host Peter Marcipán): one per wheel event. */
export const KOLESO_VO = ["welcome", "spin", "bankrot", "vowel", "solve", "lost", "tax", "exek", "courier", "extra", "x2", "none", "end"] as const;
export type KolesoVo = (typeof KOLESO_VO)[number];
let voPlaying: { stop: () => void } | null = null;
/** KURIÉR má dve hlášky: „Kuriér vás nezastihol!“ a „Do toho mi volá kuriér“. Striedajú sa. */
export const KOLESO_COURIER_VO_KEYS = ["koleso_vo_courier", "koleso_vo_courier_vola"] as const;
let courierVoLast = -1;
/**
 * Ktorá z dvoch hlášok KURIÉRA zaznie: striedajú sa, prvá v session je náhodná.
 * Iba zvuk: používa Math.random, nikdy herný rng behu, a nemení výsledok kolesa.
 * Keď vybraná hláška nie je načítaná (alebo je vymazaná), zahrá sa tá druhá.
 */
export function pickKolesoCourierVo(rand: () => number = Math.random): string {
  const next = courierVoLast < 0 ? (rand() < 0.5 ? 0 : 1) : 1 - courierVoLast;
  courierVoLast = next;
  const want = KOLESO_COURIER_VO_KEYS[next];
  const other = KOLESO_COURIER_VO_KEYS[1 - next];
  const ready = (k: string) => Boolean(bufs[k]) || custom.has(k);
  return ready(want) || !ready(other) ? want : other;
}

/** Host line; a new line cuts the previous one. Silent when the slot is empty (the banner says it anyway). */
export function playKolesoVo(line: KolesoVo): void {
  wake();
  const fam = line === "courier" ? familyPick("koleso_vo_courier") : null;
  if (fam) { withPin(fam, () => withCue(fam.bus, () => { voPlaying?.stop(); voPlaying = playBuf(fam.bus, { gain: 0.95 }); })); return; }
  const key = line === "courier" ? pickKolesoCourierVo() : `koleso_vo_${line}`;
  withCue(key, () => {
    voPlaying?.stop();
    voPlaying = playBuf(key, { gain: 0.95 });
  });
}

/** Pointer flap hits a stud. Own upload, else a short wooden click (pitch follows the wheel speed). */
export function playKolesoTick(speed = 1): void {
  wake();
  withCue("koleso_tick", () => {
    if (playOwn("koleso_tick", { gain: 0.55, rate: 0.9 + 0.25 * speed })) return;
    tone("triangle", 1900 + 500 * speed, 0.018, 0.07, 900);
    noise("white", 0.012, 0.05, 2500, 7000);
  });
}

/** A tile on the board turns (Betka Frekvencová). Own upload, else a bright two-partial ding. */
export function playKolesoLetter(i = 0): void {
  wake();
  withCue("koleso_letter", () => {
    if (playOwn("koleso_letter", { gain: 0.7, rate: 1 + (i % 4) * 0.03 })) return;
    const f = 1318 * (1 + (i % 4) * 0.06);
    tone("sine", f, 0.42, 0.11);
    tone("sine", f * 2.01, 0.25, 0.035);
  });
}

/** The letter is not in the tajnička. Own upload, else a low double buzz. */
export function playKolesoMiss(): void {
  wake();
  withCue("koleso_miss", () => {
    if (playOwn("koleso_miss", { gain: 0.8 })) return;
    tone("sawtooth", 98, 0.22, 0.07);
    tone("sawtooth", 92, 0.26, 0.06, undefined, (ctx?.currentTime ?? 0) + 0.26);
  });
}

/** BANKROT: the bank is gone. */
export function playKolesoBankrot(): void {
  wake();
  withCue("koleso_bankrot", () => {
    if (!playBuf("koleso_bankrot", { gain: 0.9 })) playBuf("tableB", { gain: 0.85 });
    if (!recordedNow("koleso_bankrot")) tone("sawtooth", 220, 0.9, 0.06, 55);
  });
}

/** Tajnička vylúštená fanfare. */
export function playKolesoSolve(): void {
  wake();
  withCue("koleso_solve", () => {
    stopSpin();
    if (!playBuf("koleso_solve", { gain: 0.9 })) playBuf("ticketOk", { gain: 0.8 });
    if (!recordedNow("koleso_solve")) playBuf("harp", { gain: 0.5 });
  });
}

/** ZLATÁ SIM: crack lines run around the chip (dry metal creak + ticks). Rides the goldEnvelope bus. */
export function playGoldCrack(): void {
  playEvent("ev_gold_crack", goldCrackSynth);
}

function goldCrackSynth(): void {
  withCue("goldEnvelope", () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 0.07, 0.15, 0.21].forEach((d, i) => noise("white", 0.035, 0.05 - i * 0.008, 2500 + i * 900, 9000, t + d));
    tone("square", 180, 0.12, 0.012, undefined, t + 0.02);
  });
}

/** ZLATÝ BONUS: the SIM chip snaps out (click) and the golden light rises (bright arpeggio + shimmer). Synth only (ASSETS.md: goldEnvelope). */
export function playGoldEnvelope(): void {
  playEvent("goldEnvelope", goldEnvelopeSynth);
}

function goldEnvelopeSynth(): void {
  withCue("goldEnvelope", () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    noise("white", 0.05, 0.07, 3000, 12000, t);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => tone("sine", f, 0.26, 0.045, undefined, t + i * 0.065, (i - 2) * 0.25));
    noise("white", 0.45, 0.025, 5000, 11000, t + 0.05);
  });
}

/** ZLATÝ BONUS: the golden result card (warm fanfare). ASSETS.md: goldWin. */
export function playGoldWin(): void {
  playEvent("goldWin", goldWinSynth);
}

function goldWinSynth(): void {
  withCue("goldWin", () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone("triangle", 523, 0.5, 0.05, undefined, t);
    tone("triangle", 659, 0.5, 0.045, undefined, t + 0.09);
    tone("triangle", 784, 0.6, 0.05, undefined, t + 0.18);
    tone("sine", 1047, 0.8, 0.04, undefined, t + 0.3);
    noise("white", 0.6, 0.02, 6000, 12000, t + 0.3);
  });
}

const SYNTH_PREVIEW: Record<string, () => void> = {
  zbox_miss: () => playZboxMiss(),
  koleso_tick: () => playKolesoTick(),
  koleso_letter: () => playKolesoLetter(),
  koleso_miss: () => playKolesoMiss(),
};

const EVENT_PREVIEW: Record<string, () => void> = {
  ev_retrigger: () => { playBuf("collect", { gain: 0.55 }); playThunder(); },
  ev_fs_announce: playThunder,
  ev_max_win: playBigWin,
  ev_chain: playCoin,
  ev_cistic: playCoin,
  ev_exekucia: playThunder,
  ev_tax_fly: playMult,
  ev_bonus_final: playBigWin,
  ev_strip_tick: () => { if (playOwn("zbox_beep", { gain: 0.25, rate: 1.5 })) return; tone("square", 2400, 0.025, 0.025); },
  ev_strip_land: playZboxBeep,
  ev_pick_hit: playCollect,
  ev_pick_clear: playTicketOk,
  ev_pick_kill: playThunder,
  ev_ticket_fail: playThunder,
  ev_ticket_fx: playCoin,
  ev_versus_heavy: playThunder,
  ev_versus_hit: () => playWin("spark"),
  ev_versus_crit: playThunder,
  ev_pack_rip: () => playSoftHit("riser"),
  ev_pack_open: playZboxOpen,
  ev_pack_charge: () => { playSoftHit("riser"); synthTimeout(() => withEvent("ev_pack_charge", () => playSoftHit("big")), 450); },
  ev_pack_flip: playZboxOpen,
  ev_pack_rare: playCollect,
  ev_pack_card: playCoin,
  ev_pack_convert: playCollect,
  ev_tier_charge: () => playSoftHit("riser"),
  ev_tier_reveal: playThunder,
  ev_tier_bet: playCollect,
  ev_kontra_drop: () => playSoftHit(),
  ev_kontra_rare: playZboxSlam,
  ev_kontra_sweep: playCollect,
  ev_spek_land: () => spekLandSynth(1),
  ev_spek_good: () => spekComboSynth("good"),
  ev_spek_clash: () => spekComboSynth("clash"),
  ev_spek_bad: () => spekComboSynth("bad"),
  ev_zvr_hint: () => playWin("spark"),
  ev_zvr_exact: () => playWin("spark"),
  ev_zvr_partial: () => playWin("spark"),
  ev_zvr_mod: () => playWin("full"),
  ev_zvr_final: () => playWin("full"),
  ev_zvr_crack: playBigWin,
  ev_gold_crack: goldCrackSynth,
  goldEnvelope: goldEnvelopeSynth,
  goldWin: goldWinSynth,
  ev_xmas_open: playZboxOpen,
  ev_xmas_door: playCollect,
  ev_xmas_prize: playCoin,
  ev_zbox_can: () => { playThunder(); synthTimeout(() => withEvent("ev_zbox_can", playMult), 160); },
  ev_zbox_kontra: playMult,
  ev_zbox_mod: playMult,
  ev_zbox_mult: playMult,
  ev_koleso_pick: () => playZboxBeep(1.2),
  ev_koleso_gain: playMult,
  ev_koleso_tax: playTaxLoss,
  ev_koleso_exek: playZboxSlam,
  ev_nocna: () => playSoftHit("big"),
};
/** PREPLATOK NA DANI: čvirikanie vtákov (Freesound 686635, CC0, pozri public/sfx/CREDITS.txt). Načíta sa až počas Daňového Bonusu. */
export function preloadBirds(): Promise<void> {
  if (!ctx) return Promise.resolve();
  const fx = fxMap[fxId("birdsChirp", DEFAULT_SET)];
  const layers = fx && !rawPlay ? fx.effects.flatMap((e) => e.layers.map((l) => l.src)) : [];
  if (layers.length) {
    // Nahradený efekt: pred prehraním načítaj všetky jeho vrstvy, aby zazneli spolu v správnom čase.
    const unique = [...new Set(layers)];
    return Promise.all(unique.map((k) => defaultSynth(k) ? Promise.resolve() : ensurePreviewSrc(k).then(() => undefined).catch(() => undefined))).then(() => undefined);
  }
  if (bufs.birdsChirp) return Promise.resolve();
  // Cez bežné načítanie slotu: ak ovládač nahral vlastný súbor, hrá ten; inak pribalený birds-chirp.mp3.
  return loadOne("birdsChirp");
}

export function playPreplatok(): void {
  withCue("taxBuff", () => {
    playBuf("collect", { gain: 0.5 });
  });
  void preloadBirds().then(() => withCue("birdsChirp", () => playBuf("birdsChirp", { gain: 0.9 })));
}

/* ---------- Ovládač: správa zvukov v slote a setov ---------- */

/** Kým server nemá migráciu setov, ovládač ponúkne náhľad len v pamäti tohto zariadenia. */
let localPreview = PREVIEW_BUILD;
export function isSoundPreview(): boolean { return localPreview; }

async function pullAdminSounds(): Promise<void> {
  const rows = remotePlan();
  for (const row of rows) {
    if (custom.has(row.key)) continue;
    try { await pullCue(row); } catch { /* skúsi sa znova pri prehratí */ }
    emitSfx();
  }
}

/** Dĺžka súboru bez dekódovania. */
function measure(bytes: ArrayBuffer, type: string): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: type || "audio/mpeg" }));
    const el = new Audio();
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      const d = el.duration;
      el.onloadedmetadata = el.onerror = null;
      el.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) && d > 0 ? Math.round(d * 100) / 100 : null);
    };
    el.preload = "metadata";
    el.onloadedmetadata = el.onerror = end;
    window.setTimeout(end, 8000);
    el.src = url;
  });
}

const fileLabel = (f: File) => f.name.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 80);

function forgetLocal(key: string): void {
  gainDraft.files.delete(key);
  void forgetCue(key);
  shippedSame.delete(key);
  custom.delete(key);
  remoteKeys.delete(key);
  decodeFailed.delete(key);
  delete decoding[key];
  if (previewUrl[key]) URL.revokeObjectURL(previewUrl[key]);
  delete previewUrl[key];
  delete stored[key];
  delete bufs[key];
  delete pending[key];
}

const SETUP_ERRORS: [string, string][] = [
  ["denied", ADMIN_DENIED],
  ["nobed", "Set potrebuje základnú skladbu, až potom sa dá zapnúť."],
  ["last", "Aspoň jeden set musí ostať zapnutý."],
  ["limit", "Dosiahol si najvyšší počet."],
  ["size", "Súbor je väčší ako 50 MB alebo je úložisko plné."],
];

async function setupRpc(name: string, body: Record<string, unknown>): Promise<string | null> {
  const res = await adminRpc(name, body);
  const text = await res.text().catch(() => "");
  if (!res.ok) return SETUP_ERRORS.find(([k]) => text.includes(k))?.[1] ?? "Zmenu sa nepodarilo uložiť.";
  let next: SoundSetup | null = null;
  try { next = parseSetup(JSON.parse(text)); } catch { /* nižšie */ }
  if (!next) return "Zmenu sa nepodarilo uložiť.";
  writeCache(SETUP_CACHE_KEY, next);
  dropCache(SFX_LIST_CACHE_KEY);
  applySetup(next);
  return null;
}

function localEdit(fn: (s: SoundSetup) => string | void): string | null {
  const next = structuredClone(setup);
  const err = fn(next);
  if (err) return err;
  for (const s of next.sets) if (s.id !== DEFAULT_SET && s.active && !variantsOf(next, "bed", s.id).length) s.active = false;
  if (!next.sets.some((s) => s.active)) next.sets[0].active = true;
  applySetup(next);
  return null;
}

async function readSoundFile(slot: string, file: File): Promise<{ bytes: ArrayBuffer; type: string; probe: AudioBuffer | null; dur: number | null } | string> {
  if (file.size > CUE_MAX) return "Súbor je väčší ako 50 MB.";
  const named = /\.(mp3|wav|ogg|opus|m4a|aac|webm|flac)$/i.test(file.name);
  if (file.type && !file.type.startsWith("audio/") && !named) return "To nie je zvuk.";
  unlockAudio();
  const bytes = await file.arrayBuffer();
  const type = mimeFromFile(file, bytes);
  let probe: AudioBuffer | null = null;
  if (ctx && !MUSIC_KEYS.has(slot)) {
    try { probe = await ctx.decodeAudioData(bytes.slice(0)); } catch { probe = null; }
  }
  if (!probe && !(await probeAudio(bytes, type))) return "Súbor sa nedá prehrať.";
  const dur = probe ? Math.round(probe.duration * 100) / 100 : await measure(bytes, type);
  return { bytes, type, probe, dur };
}

function keepLocal(key: string, f: { bytes: ArrayBuffer; type: string; probe: AudioBuffer | null }): void {
  forgetLocal(key);
  acceptCue(key, f.bytes, f.type);
  remoteKeys.add(key);
  if (f.probe) bufs[key] = f.probe;
}

async function localPut(key: string, slot: string, set: number, file: File, primary = false): Promise<string | null> {
  const f = await readSoundFile(slot, file);
  if (typeof f === "string") return f;
  keepLocal(key, f);
  localEdit((s) => {
    if (primary) { s.slots[key] = { off: false, label: fileLabel(file), dur: f.dur, gain: 1 }; return; }
    const old = s.variants.find((v) => v.key === key);
    if (old) { old.label = fileLabel(file); old.dur = f.dur; old.gain = 1; }
    else s.variants.push({ key, slot, set, label: fileLabel(file), dur: f.dur, gain: 1 });
  });
  emitSfx();
  return null;
}

async function putVariant(key: string, slot: string, set: number, file: File): Promise<string | null> {
  if (localPreview) return localPut(key, slot, set, file);
  const f = await readSoundFile(slot, file);
  if (typeof f === "string") return f;
  const b64 = await fileToB64(new Blob([f.bytes], { type: f.type }));
  const err = await setupRpc("sfx_variant_put", { p_key: key, p_slot: slot, p_set: set, p_label: fileLabel(file), p_dur: f.dur, p_mime: f.type, p_b64: b64 });
  if (!err) keepLocal(key, f);
  emitSfx();
  return err;
}

/** Nahradí konkrétny zvuk v slote. */
export async function replaceSound(src: string, file: File): Promise<string | null> {
  const v = variantByKey.get(src);
  if (v) return putVariant(src, v.slot, v.set, file);
  const err = await replaceCue(src, file);
  if (err || localPreview || setupState !== "ok") return err;
  const row = stored[src];
  const dur = bufs[src] ? Math.round(bufs[src].duration * 100) / 100 : row ? await measure(row.bytes, row.type) : null;
  const e2 = await setupRpc("sfx_slot_put", { p_key: src, p_off: false, p_label: fileLabel(file), p_dur: dur, p_drop: false });
  emitSfx();
  return e2;
}

/** Pridá ďalší zvuk do slotu. */
export async function addSound(slot: string, set: number, file: File): Promise<string | null> {
  const head = slotHead(slot);
  if (set === DEFAULT_SET) {
    const free = slotMembers(head).find((k) => setup.slots[k]?.off || !hasPrimarySound(k));
    if (free) return replaceSound(free, file);
  }
  return putVariant(newVariantKey(), head, set, file);
}

/** Odstráni zvuk zo slotu. Pôvodný zvuk sa dá obnoviť. */
export async function removeSound(src: string): Promise<string | null> {
  let err: string | null;
  if (variantByKey.has(src)) {
    err = localPreview ? localEdit((s) => { s.variants = s.variants.filter((v) => v.key !== src); }) : await setupRpc("sfx_variant_drop", { p_key: src });
    if (!err) forgetLocal(src);
  } else if (localPreview) {
    err = localEdit((s) => { s.slots[src] = { off: true, label: "", dur: null, gain: 1 }; });
  } else {
    // Nahrávky zhodné s pribaleným súborom ostávajú, aby obnova vrátila presne dnešný stav.
    const drop = custom.has(src) || remoteKeys.has(src);
    err = await setupRpc("sfx_slot_put", { p_key: src, p_off: true, p_label: "", p_dur: null, p_drop: drop });
    if (!err && drop) { forgetLocal(src); await loadOne(src); }
  }
  emitSfx();
  return err;
}

/** Vráti slotu pôvodné zvuky. */
export async function restoreSounds(slot: string): Promise<string | null> {
  for (const k of slotMembers(slot)) {
    const off = Boolean(setup.slots[k]?.off);
    const own = custom.has(k) || remoteKeys.has(k);
    if (!off && !own) continue;
    gainDraft.files.delete(k);
    if (localPreview) { localEdit((s) => { delete s.slots[k]; }); continue; }
    const err = await setupRpc("sfx_slot_put", { p_key: k, p_off: false, p_label: "", p_dur: null, p_drop: own });
    if (err) { emitSfx(); return err; }
    if (own) { forgetLocal(k); await loadOne(k); }
  }
  emitSfx();
  return null;
}
export function canRestoreSounds(slot: string): boolean {
  return slotMembers(slot).some((k) => setup.slots[k]?.off || (!localPreview && (custom.has(k) || remoteKeys.has(k))));
}

export async function createSoundSet(): Promise<string | null> {
  const err = localPreview ? localEdit((s) => {
    if (s.sets.length >= 12) return "Dosiahol si najvyšší počet.";
    const id = Math.max(...s.sets.map((x) => x.id)) + 1;
    s.sets.push({ id, name: "Set " + id, active: false, gain: 1 });
  }) : await setupRpc("sfx_set_create", { p_name: "" });
  emitSfx();
  return err;
}
export async function updateSoundSet(id: number, name: string, active: boolean): Promise<string | null> {
  const err = localPreview ? localEdit((s) => {
    if (active && id !== DEFAULT_SET && !variantsOf(s, "bed", id).length) return SETUP_ERRORS[1][1];
    if (!active && !s.sets.some((x) => x.active && x.id !== id)) return SETUP_ERRORS[2][1];
    const t = s.sets.find((x) => x.id === id);
    if (t) { t.name = name.trim().slice(0, 40) || t.name; t.active = active; }
  }) : await setupRpc("sfx_set_put", { p_id: id, p_name: name, p_active: active });
  emitSfx();
  return err;
}
export async function dropSoundSet(id: number): Promise<string | null> {
  const keys = setup.variants.filter((v) => v.set === id).map((v) => v.key);
  const err = localPreview ? localEdit((s) => { s.sets = s.sets.filter((x) => x.id !== id); s.variants = s.variants.filter((v) => v.set !== id); }) : await setupRpc("sfx_set_drop", { p_id: id });
  if (!err) keys.forEach(forgetLocal);
  emitSfx();
  return err;
}

/** Prehrá presne jeden zvuk zo slotu cez hlasitosť daného slotu. */
export function previewSound(src: string, bus: string, set = 0): boolean {
  trimSet = set;
  try { return previewSoundNow(src, bus, set); } finally { trimSet = 0; }
}
function previewSoundNow(src: string, bus: string, set: number): boolean {
  if (src in FILES) {
    unlockAudio();
    // Prvé ťuknutie v Ovládači počká na načítanie zvuku a potom ho samo prehrá.
    if (adminMode && !MUSIC_KEYS.has(src) && !bufs[src] && !defaultSynth(src)) {
      const synthOnly = (EVENT_KEYS.has(src) && !custom.has(src)) || ((SYNTH_PREVIEW[src] || src === "zHeart") && !isRecordedCue(src));
      if (!synthOnly) {
        stopCuePreview();
        const token = ++previewToken;
        const loop = src === "spin" || src === "anticipate" || src === "anticipation2" || src === "anticipation3";
        const from = src === "anticipation2" || src === "anticipation3" ? antiFallback(src, (k) => isRecordedCue(k) && Boolean(bufs[k])) : src;
        void ensurePreviewSrc(from).then((ok) => {
          if (token !== previewToken) return;
          trimSet = set;
          try {
            if (ok && from === src && !bufs[src]) return;
            if (ok) {
              cuePreview = withCue(src, () => playBufFrom(src, from, { gain: 0.85, loop }));
              if (cuePreview && loop) cuePreviewTimer = window.setTimeout(stopCuePreview, 5000);
            } else previewCue(src);
          } finally { trimSet = 0; }
        });
        return true;
      }
    }
    return previewCue(src);
  }
  unlockAudio();
  stopCuePreview();
  if (!custom.has(src)) { void pullAdminSounds(); return false; }
  if (MUSIC_KEYS.has(bus)) return previewLoopEl(bus, src);
  const loop = bus === "spin" || bus.startsWith("anticipat");
  const token = ++previewToken;
  void decodeCustom(src).then(() => {
    if (token !== previewToken) return;
    trimSet = set;
    const h = withCue(bus, () => playBufFrom(bus, src, { gain: 0.85, loop }));
    trimSet = 0;
    if (!h) return;
    cuePreview = h;
    if (loop) cuePreviewTimer = window.setTimeout(stopCuePreview, 5000);
  });
  return true;
}
/** Editor: už dekódovaný zvuk alebo jeho bajty. */
export function cueBuffer(key: string): AudioBuffer | null { return bufs[key] ?? null; }
export async function cueBytes(key: string): Promise<ArrayBuffer | null> {
  if (!stored[key] && remoteKeys.has(key)) {
    const row = remotePlan().find((r) => r.key === key);
    if (row) try { await pullCue(row); } catch { return null; }
  }
  if (stored[key]) return stored[key].bytes;
  if (remoteKeys.has(key) || !FILES[key]) return null;
  try { return await fetchBuiltin(FILES[key]); } catch { return null; }
}
/** Kľúč, pod ktorý addSound uloží ďalší zvuk ("" = nový variant). */
export function nextSoundKey(slot: string, set: number): string {
  const head = slotHead(slot);
  return set === DEFAULT_SET ? slotMembers(head).find((k) => setup.slots[k]?.off || !hasPrimarySound(k)) ?? "" : "";
}
export function freeSoundSlots(slot: string, set: number): number {
  const head = slotHead(slot);
  const free = set === DEFAULT_SET ? slotMembers(head).filter((k) => setup.slots[k]?.off || !hasPrimarySound(k)).length : 0;
  return free + Math.max(0, 12 - variantsOf(setup, head, set).length);
}
export function builtinCueUrl(key: string): string { return (FILES[key] || "").split("?")[0]; }
export function hasOwnUpload(key: string): boolean { return custom.has(key) || remoteKeys.has(key); }
export function cueBufDuration(key: string): number | null { return bufs[key]?.duration ?? null; }

function gainsMoved(): void { syncTrims(); refreshPreviewEl(); emitVolume(); }
export function setSetGain(id: number, v: number): void {
  const g = clampGain(v, SET_GAIN_MAX);
  if (g === setGain(setup, id)) gainDraft.sets.delete(id); else gainDraft.sets.set(id, g);
  gainsMoved();
}
export function setFileGain(src: string, v: number): void {
  const g = clampGain(v, FILE_GAIN_MAX);
  if (g === fileGain(setup, src)) gainDraft.files.delete(src); else gainDraft.files.set(src, g);
  gainsMoved();
}
/** Zosilnenie narazilo na spoločný strop. */
export function gainCapped(src: string, bus: string, set: number): boolean {
  const want = (set ? getSetGain(set) : 1) * getFileGain(src);
  return trimGain(getCueLevel(bus), set ? getSetGain(set) : 1, getFileGain(src)) < want - 0.005;
}
export function gainsDirty(): boolean {
  for (const k of gainDraft.sets.keys()) if (!setup.sets.some((s) => s.id === k)) gainDraft.sets.delete(k);
  return gainDraft.sets.size + gainDraft.files.size > 0;
}
export function revertGains(): void { gainDraft.sets.clear(); gainDraft.files.clear(); gainsMoved(); }
export async function saveGains(): Promise<string | null> {
  const sets = Object.fromEntries(gainDraft.sets), files = Object.fromEntries(gainDraft.files);
  const err = localPreview ? localEdit((s) => {
    for (const x of s.sets) if (sets[x.id] !== undefined) x.gain = sets[x.id];
    for (const [k, g] of Object.entries(files)) {
      const v = s.variants.find((x) => x.key === k);
      if (v) v.gain = g;
      else if (k in FILES) s.slots[k] = { ...(s.slots[k] ?? { off: false, label: "", dur: null }), gain: g };
    }
  }) : await setupRpc("sfx_gain_put", { p_gains: { sets, files } });
  if (!err) revertGains();
  return err;
}

/** KONTROLA POV · úder PAAS kontrolóra pokutou do okna vodiča. */
function playKontrolaSlamDefault(): void {
  wake();
  if (playBuf("zbox_slam", { gain: 0.9, rate: 0.92 })) return;
  if (!ctx || !sfx) return;
  const t = ctx.currentTime;
  tone("sine", 118, 0.22, 0.28, 36, t, -0.2);
  noise("brown", 0.16, 0.24, 90, 820, t, -0.2);
  tone("triangle", 220, 0.09, 0.14, 65, t, -0.15);
}
export function playKontrolaSlam(): void {
  playEvent("ev_kontrola_slam", playKontrolaSlamDefault);
}

/** KONTROLA POV · roztrieštenie skla okna vodiča. */
function playKontrolaGlassDefault(): void {
  wake();
  if (!ctx || !sfx) return;
  const t = ctx.currentTime;
  // Initial crisp shatter burst
  noise("white", 0.14, 0.26, 2200, 9500, t, -0.25);
  noise("white", 0.28, 0.16, 3600, 12000, t + 0.03, 0.15);
  // Cascading glass shard tinkles
  const pings = [
    [3420, 0.01, 0.07, -0.35],
    [4890, 0.035, 0.06, 0.25],
    [2780, 0.065, 0.08, -0.15],
    [5640, 0.095, 0.05, 0.3],
    [4120, 0.13, 0.06, -0.2],
    [6250, 0.175, 0.045, 0.1],
    [3180, 0.22, 0.05, -0.05],
  ] as const;
  for (const [freq, dt, dur, pan] of pings) {
    tone("sine", freq, dur, 0.065, freq * 0.86, t + dt, pan);
    tone("triangle", freq * 1.48, dur * 0.65, 0.03, freq * 1.3, t + dt, pan);
  }
}
export function playKontrolaGlass(): void {
  playEvent("ev_kontrola_glass", playKontrolaGlassDefault);
}

Object.assign(EVENT_PREVIEW, {
  ev_kontrola_slam: playKontrolaSlamDefault,
  ev_kontrola_glass: playKontrolaGlassDefault,
});
for (const e of SOUND_EVENTS) {
  if (EVENT_PREVIEW[e.id]) continue;
  const base = e.base;
  const borrowed: Record<string, () => void> = {
    thunder: playThunder, collect: playCollect, can: playMult, zap: playZap, win: () => playWin("spark"),
    winFull: () => playWin("full"), click: playClick, coin: playCoin,
  };
  if (base) EVENT_PREVIEW[e.id] = borrowed[base] ?? (() => { playBuf(base, { gain: 0.85 }); });
}

/* ---------- Efekty a vrstvy (ULT-228) ---------- */
const FX_LOCAL_KEY = "parkizmus-admin-fx-preview-v1";
let fxLocal = false;
export function isFxLocal(): boolean { return fxLocal || fxMissing || localPreview; }

function readFxLocal(): unknown | null {
  try { const t = localStorage.getItem(FX_LOCAL_KEY); return t ? JSON.parse(t) : null; } catch { return null; }
}
function writeFxLocal(effects: FxMap, files: typeof fxFiles): void {
  fxLocal = true;
  const raw = { slots: Object.values(effects), files: Object.entries(files).map(([key, f]) => ({ key, ...f })) };
  try { localStorage.setItem(FX_LOCAL_KEY, JSON.stringify(raw)); } catch { /* plné úložisko */ }
  applyFx(raw);
}

/** Načíta efekty pre Ovládač. Bez migrácie ostáva lokálny náhľad v tomto zariadení. */
export async function loadFxAdmin(): Promise<void> {
  await (fxPromise ?? (fxPromise = fetchFx().catch(() => {})));
  const local = readFxLocal();
  if (local && (fxMissing || localPreview)) { fxLocal = true; applyFx(local); }
}

async function fxRpc(name: string, body: Record<string, unknown>): Promise<{ err: string | null; raw: unknown }> {
  const res = await adminRpc(name, body);
  const text = await res.text().catch(() => "");
  if (res.status === 404) return { err: "missing", raw: null };
  if (!res.ok) return { err: SETUP_ERRORS.find(([k]) => text.includes(k))?.[1] ?? (text.includes("used") ? "Zvuk vrstvy ešte používa efekt." : "Zmenu sa nepodarilo uložiť."), raw: null };
  try { return { err: null, raw: JSON.parse(text) }; } catch { return { err: "Zmenu sa nepodarilo uložiť.", raw: null }; }
}

/** Uloží efekty slotu. doc = null vráti slot k dnešnému správaniu. */
export async function saveFxSlot(slot: string, set: number, doc: { effects: FxEffect[]; music: FxMusic | null } | null): Promise<string | null> {
  const head = slotHead(slot);
  if (!isFxLocal()) {
    const r = await fxRpc("sfx_fx_put", { p_slot: head, p_set: set, p_doc: doc });
    if (!r.err) { applyFx(r.raw); emitSfx(); return null; }
    if (r.err !== "missing") return r.err;
    fxMissing = true;
  }
  const next = { ...fxMap };
  if (doc) next[fxId(head, set)] = { slot: head, set, effects: doc.effects, music: doc.music };
  else delete next[fxId(head, set)];
  writeFxLocal(next, fxFiles);
  return null;
}

/** Uloží zvuk vrstvy (výstup editora) a vráti jeho kľúč. */
export async function putLayerFile(file: File, replaceKey?: string): Promise<{ key: string } | string> {
  const f = await readSoundFile("layer", file);
  if (typeof f === "string") return f;
  const key = replaceKey && isLayerKey(replaceKey) ? replaceKey : newLayerKey();
  const label = fileLabel(file);
  if (!isFxLocal()) {
    const b64 = await fileToB64(new Blob([f.bytes], { type: f.type }));
    const r = await fxRpc("sfx_layer_put", { p_key: key, p_label: label, p_dur: f.dur, p_mime: f.type, p_b64: b64 });
    if (!r.err) {
      keepLocal(key, f);
      if (f.probe) bufs[key] = f.probe;
      applyFx(r.raw);
      return { key };
    }
    if (r.err !== "missing") return r.err;
    fxMissing = true;
  }
  keepLocal(key, f);
  if (f.probe) bufs[key] = f.probe;
  try {
    const b64 = await fileToB64(new Blob([f.bytes], { type: f.type }));
    localStorage.setItem(FX_LOCAL_KEY + ":" + key, JSON.stringify({ b64, type: f.type }));
  } catch { /* príliš veľké pre lokálny náhľad */ }
  writeFxLocal(fxMap, { ...fxFiles, [key]: { label, dur: f.dur, gain: 1 } });
  return { key };
}

/** Obnoví lokálne uložené zvuky vrstiev náhľadu. */
export async function restoreLocalLayers(): Promise<void> {
  if (!isFxLocal()) return;
  for (const key of Object.keys(fxFiles)) {
    if (stored[key]) continue;
    try {
      const t = localStorage.getItem(FX_LOCAL_KEY + ":" + key);
      if (!t) continue;
      const j = JSON.parse(t) as { b64: string; type: string };
      acceptCue(key, b64ToBytes(j.b64), j.type);
    } catch { /* */ }
  }
}

export function layerLabel(key: string): string { return fxFiles[key]?.label ?? ""; }
export function layerDur(key: string): number | null { return fxFiles[key]?.dur ?? (bufs[key] ? Math.round(bufs[key].duration * 100) / 100 : null); }

const previewLoads = new Map<string, Promise<boolean>>();
function ensurePreviewSrc(key: string): Promise<boolean> {
  const id = layerSrc(key);
  if (bufs[id]) return Promise.resolve(true);
  const running = previewLoads.get(key);
  if (running) return running;
  const p = loadPreviewSrc(key).finally(() => { if (previewLoads.get(key) === p) previewLoads.delete(key); });
  previewLoads.set(key, p);
  return p;
}

async function loadPreviewSrc(key: string): Promise<boolean> {
  const src = layerSrc(key);
  if (bufs[src]) return true;
  if (!(src in FILES) && !custom.has(src) && !stored[src] && !remoteKeys.has(src)) {
    // Požičaný zvuk ešte nie je v pamäti: načítaj banku a skús znova.
    try { await loadBank(); } catch { /* */ }
    if (bufs[src]) return true;
  }
  if (src in FILES && !custom.has(src)) {
    try { await loadOne(src); } catch { /* */ }
  }
  if (!stored[src] && remoteKeys.has(src)) {
    const row = (cueRows || []).find((r) => r.key === src);
    if (row) try { await pullCue(row); } catch { return false; }
  }
  if (stored[src]) await decodeCustom(src);
  if (!bufs[src]) await ensureFxBuffer(src);
  return Boolean(bufs[src]);
}

let fxPreview: { stop: () => void }[] = [];
export function stopFxPreview(): void {
  for (const h of fxPreview) h.stop();
  fxPreview = [];
  stopCuePreview();
}

/** Prehrá vrstvy jedného efektu spolu, s ich oneskorením a hlasitosťou. */
export function fxPreviewLength(layers: ({ src: string; offsetMs: number } & LayerTiming)[], loop = false): number {
  if (loop) return 8000;
  let ms = 0;
  for (const l of layers) {
    const b = bufs[layerSrc(l.src)];
    const len = b ? (layerEdited(l) ? layerEnvelope(l, b.duration).duration * 1000 : b.duration * 1000) : layerEdited(l) ? synthLayerSeconds(l) * 1000 : 1200;
    ms = Math.max(ms, l.offsetMs + len);
  }
  return Math.max(300, ms);
}

/** Dĺžka zdroja vrstvy v sekundách, ak je známa. */
export function fxSourceDuration(src: string): number | null {
  const key = layerSrc(src);
  if (bufs[key]) return bufs[key].duration;
  const d = fxFiles[key]?.dur ?? variantByKey.get(key)?.dur ?? (hasOwnUpload(key) ? setup.slots[key]?.dur ?? null : null);
  return d;
}

// ---------- Ovládač: načítanie pred prehraním ----------
const PREVIEW_EXTRA: Record<string, string[]> = {
  ev_versus_fx_reflect: ["electric", "zap"],
  ev_versus_fx_poison: ["collect"],
  ev_retrigger: ["collect"],
  ev_max_win: ["tableB", "bigwin"],
  ev_bonus_final: ["tableB", "bigwin"],
  ev_zvr_crack: ["tableB", "bigwin"],
  ev_zbox_can: ["can", "collect"],
};
const BASE_FALLBACK: Record<string, string[]> = {
  can: ["collect"],
  collect: ["coin"],
  zbox_open: ["collect"],
  zTax: ["tableB"],
};


async function loadAdminPreview(src: string, bus = src, preload = false): Promise<boolean> {
  prepareAudio();
  if (!ctx) return false;
  const load = async (key: string): Promise<boolean> => {
    try { return await ensurePreviewSrc(key); } catch { return false; }
  };
  if ((src in FILES && MUSIC_KEYS.has(src)) || MUSIC_KEYS.has(bus)) {
    if (preload) {
      // Hudbu len priprav v HTTP vyrovnávacej pamäti, nedekóduj celú skladbu.
      const url = cueSrc(src);
      if (url && !url.startsWith("blob:")) { try { await fetch(url, { cache: "force-cache" }); } catch { /* prehratie skúsi znova */ } }
      else if (!stored[src] && remoteKeys.has(src)) {
        const row = (cueRows || []).find((r) => r.key === src);
        if (row) try { await pullCue(row); } catch { /* prehratie skúsi znova */ }
      }
      return true;
    }
    if (!(src in FILES) && !custom.has(src)) {
      try { await listCues(); } catch { /* */ }
      const row = (cueRows || []).find((r) => r.key === src);
      if (row) try { await pullCue(row); } catch { return false; }
    } else if (remoteKeys.has(src)) {
      const row = (cueRows || []).find((r) => r.key === src);
      if (row) try { await pullCue(row); } catch { return false; }
    }
    try { await ensureMusic(); } catch { /* pôvodná hudba ostáva dostupná */ }
    return Boolean(cueSrc(src));
  }

  if (!bufs[src] && !(src in FILES) && !custom.has(src) && !stored[src]) {
    try { await listCues(); } catch { /* */ }
  }

  if (EVENT_KEYS.has(src) && !custom.has(src) && !stored[src] && !remoteKeys.has(src)) {
    const keys = new Set<string>();
    const base = EVENT_BASE.get(src) || "";
    if (base) keys.add(base);
    for (const k of PREVIEW_EXTRA[src] ?? []) keys.add(k);
    for (const k of [...keys]) {
      for (const v of setup.variants) if (v.slot === k) keys.add(v.key);
    }
    await Promise.all([...keys].map(async (k) => {
      if (defaultSynth(k) || MUSIC_KEYS.has(k)) return;
      await load(k);
      if (!bufs[k]) {
        for (const f of BASE_FALLBACK[k] ?? []) {
          if (await load(f)) break;
        }
      }
    }));
    if (!base || defaultSynth(base)) return Boolean(EVENT_PREVIEW[src]);
    if (bufs[base] || bufs[layerSrc(base)] || setup.variants.some((v) => v.slot === base && bufs[v.key])) return true;
    return (BASE_FALLBACK[base] ?? []).some((f) => bufs[f]) || Boolean(EVENT_PREVIEW[src] && defaultSynth(src));
  }

  if ((SYNTH_PREVIEW[src] || src === "zHeart") && !isRecordedCue(src) && !remoteKeys.has(src)) return true;
  if (src === "anticipation2" || src === "anticipation3") {
    const chain = src === "anticipation3" ? ["anticipation3", "anticipation2"] : ["anticipation2"];
    for (const k of chain) {
      if (isRecordedCue(k) || remoteKeys.has(k)) {
        if (await load(k)) return true;
      }
    }
    return load("anticipate");
  }
  if (await load(src)) return true;
  if (preload) return false;
  if (!(src in FILES) && !bufs[src] && !stored[src] && !remoteKeys.has(src)) {
    try { await listCues(true); } catch { /* */ }
  }
  return load(src);
}

/** Pri otvorení slotu načíta jeho zvuky aj vrstvy efektov na pozadí. */
const preloadQueue: { key: string; bus: string; layer: boolean }[] = [];
let preloadWorkers = 0;
function queuePreload(keys: string[], bus: string, layer: boolean): void {
  for (const key of [...new Set(keys.filter(Boolean))]) {
    if (!preloadQueue.some((q) => q.key === key && q.bus === bus && q.layer === layer)) preloadQueue.push({ key, bus, layer });
  }
  const worker = async () => {
    preloadWorkers++;
    try {
      while (preloadQueue.length) {
        const q = preloadQueue.shift()!;
        try {
          if (q.layer) {
            prepareAudio();
            if (!defaultSynth(q.key)) await ensurePreviewSrc(q.key);
          } else await loadAdminPreview(q.key, q.bus, true);
        } catch { /* prehratie skúsi načítať znova */ }
      }
    } finally { preloadWorkers--; }
  };
  while (preloadWorkers < 2 && preloadWorkers < preloadQueue.length) void worker();
}
export function preloadAdminSlot(keys: string[], bus: string): void { queuePreload(keys, bus, false); }
export function preloadAdminLayers(keys: string[]): void { queuePreload(keys, "", true); }

async function resumePreviewAudio(): Promise<void> {
  if (!ctx || ctx.state === "running" || ctx.state === "closed") return;
  let timer = 0;
  try {
    await Promise.race([
      ctx.resume().catch(() => {}),
      new Promise<void>((r) => { timer = window.setTimeout(r, 1500); }),
    ]);
  } catch { /* */ } finally { window.clearTimeout(timer); }
}

export type PreviewResult = "playing" | "cancelled" | "failed";

/** Ovládač: počká na načítanie a potom zvuk prehrá. Zastavenie medzitým ruší čakajúce prehratie. */
export async function previewSoundLoaded(src: string, bus: string, set = 0): Promise<PreviewResult> {
  unlockAudio();
  stopFxPreview();
  const token = previewToken;
  try {
    const ok = await loadAdminPreview(src, bus);
    if (token !== previewToken) return "cancelled";
    if (!ok) return "failed";
    await resumePreviewAudio();
    if (token !== previewToken) return "cancelled";
    trimSet = set;
    let started = false;
    startingPreview = true;
    try {
      if (src in FILES) {
        if (EVENT_KEYS.has(src) && !custom.has(src) && bufs[src]) {
          stopCuePreview();
          cuePreview = withCue(src, () => playBufFrom(src, src, { gain: 0.85 }));
          started = Boolean(cuePreview);
        } else started = previewCue(src);
      } else if (MUSIC_KEYS.has(bus)) {
        started = previewLoopEl(bus, src);
      } else {
        stopCuePreview();
        const loop = bus === "spin" || bus.startsWith("anticipat");
        cuePreview = withCue(bus, () => playBufFrom(bus, src, { gain: 0.85, loop }));
        if (cuePreview && loop) cuePreviewTimer = window.setTimeout(stopCuePreview, 5000);
        started = Boolean(cuePreview);
      }
    } finally { trimSet = 0; startingPreview = false; }
    return started ? "playing" : "failed";
  } catch {
    return "failed";
  }
}

export async function previewFxEffect(slot: string, set: number, layers: ({ src: string; gain: number; offsetMs: number } & LayerTiming)[], musicLoop = false): Promise<boolean> {
  unlockAudio();
  stopFxPreview();
  const token = previewToken;
  const loadLayer = async (key: string): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (defaultSynth(key)) return true;
        if (EVENT_KEYS.has(key)) {
          if (await loadAdminPreview(key)) return await ensurePreviewSrc(key);
        } else if (await ensurePreviewSrc(key)) return true;
      } catch { /* druhé načítanie */ }
      if (token !== previewToken) return false;
    }
    return false;
  };
  const ok = await Promise.all(layers.map((l) => loadLayer(l.src)));
  if (token !== previewToken || !ctx) return false;
  await resumePreviewAudio();
  if (token !== previewToken || !ctx) return false;
  const head = slotHead(slot);
  const t0 = ctx.currentTime + 0.03;
  trimSet = isSetSlot(head) ? set : 0;
  const original = layers;
  layers = layers.map((l) => ({ ...l, src: layerSrc(l.src) }));
  layers.forEach((l, i) => {
    if (!ok[i]) return;
    const key = original[i].src;
    const synth = defaultSynth(key);
    if (synth) {
      zboxMissBusyUntil = 0;
      const h = playSynthLayer(head, key, synth, l.gain * (fxFiles[key]?.gain ?? 1), l.offsetMs, l);
      if (h) fxPreview.push(h);
      return;
    }
    const h = withCue(head, () => playBufFrom(head, l.src, { gain: 0.85 * l.gain * (fxFiles[l.src]?.gain ?? 1), when: t0 + l.offsetMs / 1000, loop: musicLoop, layer: l }));
    if (h) fxPreview.push(h);
  });
  trimSet = 0;
  if (musicLoop) cuePreviewTimer = window.setTimeout(stopFxPreview, 8000);
  return fxPreview.length > 0;
}


export function fxBuiltinUrl(src: string): string { return (FILES[layerSrc(src)] || "").split("?")[0]; }
