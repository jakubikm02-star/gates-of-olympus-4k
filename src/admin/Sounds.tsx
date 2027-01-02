import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { PREVIEW_BUILD } from "@/lib/slot/admin-rpc";
import type { EditorJob, Target } from "./editor/AudioEditor";
import { ArrowLeft, Disc3, LoaderCircle, Play, Plus, RefreshCw, RotateCcw, Search, SlidersHorizontal, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { FADE_MS_MAX, clampFadeMs, clampMaxS, formatSec, isDefaultFade } from "@/lib/slot/cue-fade";
import { DEFAULT_SET, FILE_GAIN_MAX, SET_GAIN_MAX, MAX_SETS, MAX_VARIANTS, isSetSlot, playableSets, variantsOf, type SoundSet } from "@/lib/slot/sound-sets";
import { liveDeck, useLiveDeck } from "./live-deck";
import { BUILTIN_DUR } from "./durations";
import { SYNTH_DUR, cueById, type Slot } from "./slots";
import { Card, Danger, Slider, Toggle, fold, type Notify } from "./ui";
import { isVideoFile, SOUND_ACCEPT } from "./editor/video";
import "./sounds.css";
import { EffectsPanel } from "./Effects";


const AudioEditor = lazy(() => import("./editor/AudioEditor"));

export const pct = (v: number) => Math.round(v * 100);
export const changedCue = (id: string) => pct(a.getCueLevel(id)) !== 100 || !isDefaultFade(a.getCueFade(id));
const lastAudible: Record<string, number> = {};

export function useAudioTick() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    const x = a.subscribeVolume(f), y = a.subscribeSfx(f);
    return () => { x(); y(); };
  }, []);
}

export function Master() {
  const v = pct(a.getVolume());
  return (
    <Card className="pa-master">
      <div className="pa-master-l">
        <span className="pa-badge-i"><Volume2 size={22} /></span>
        <div><h2>Celková hlasitosť</h2><p>{v > 100 ? "Nad 100 % stráži skreslenie limiter." : "Platí pre celú hru a všetkých hráčov."}</p></div>
        <output>{v}<small>%</small></output>
      </div>
      <Slider value={v} max={200} mark={100} label="Celková hlasitosť" set={(n) => { a.unlockAudio(); a.setVolume(n / 100); }} onDone={() => a.playCoin()} />
    </Card>
  );
}

function FadeField({ label, unit, value, set, hint = "vyp." }: { label: string; unit: string; value: number | null; set: (t: string) => void; hint?: string }) {
  const show = value === null ? "" : String(value).replace(".", ",");
  const [t, setT] = useState(show);
  useEffect(() => setT(show), [show]);
  return <label className="pa-field"><span>{label}</span><span className="pa-in"><input inputMode="decimal" placeholder={hint} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { set(t); setT(show); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /><i>{unit}</i></span></label>;
}


const ACCEPT = SOUND_ACCEPT;

interface Item { src: string; bus: string; label: string; note: string; dur: number | null; fallback: boolean }

function fileDur(key: string): number | null {
  if (!a.hasOwnUpload(key)) {
    const d = BUILTIN_DUR[a.builtinCueUrl(key).slice(5)];
    if (d) return d;
  }
  return a.getSoundSetup().slots[key]?.dur ?? a.cueDuration(key);
}
const cut = (d: number | null, bus: string) => {
  const m = a.getCueFade(bus).maxS;
  return d !== null && m !== null && m < d ? m : d;
};

function itemsOf(slot: Slot, set: number): Item[] {
  const setup = a.getSoundSetup();
  const out: Item[] = [];
  if (set === DEFAULT_SET) {
    slot.members.forEach((k, i) => {
      const st = setup.slots[k];
      if (st?.off) return;
      const c = cueById.get(k) ?? { id: k, name: k, group: slot.group, when: "" };
      if (a.hasPrimarySound(k)) {
        const own = a.hasOwnUpload(k);
        out.push({ src: k, bus: k, label: (own && st?.label) || (own ? "Vlastná nahrávka" : slot.members.length > 1 ? `Pôvodný zvuk ${i + 1}` : "Pôvodný zvuk"), note: own ? "Nahraný súbor" : "Zabudovaný v hre", dur: cut(fileDur(k), k), fallback: false });
      } else if (!variantsOf(setup, slot.id).length) {
        const base = c.base ? cueById.get(c.base) : undefined;
        const d = SYNTH_DUR[k] ?? (base ? fileDur(base.id) : null);
        out.push({ src: k, bus: k, label: "Predvolený zvuk", note: base && !SYNTH_DUR[k] ? `Požičaný: ${base.name}` : "Syntetický zvuk hry", dur: cut(d, k), fallback: true });
      }
    });
  }
  for (const v of variantsOf(setup, slot.id, set)) out.push({ src: v.key, bus: slot.id, label: v.label || "Vlastná nahrávka", note: "Nahraný súbor", dur: cut(v.dur ?? a.cueDuration(v.key), slot.id), fallback: false });
  return out;
}

function span(items: Item[]): string {
  const d = items.map((i) => i.dur).filter((x): x is number => x !== null && x > 0);
  if (!d.length) return "—";
  const lo = formatSec(Math.min(...d)), hi = formatSec(Math.max(...d));
  if (lo === hi) return lo;
  const unit = lo.split(" ")[1];
  return unit && unit === hi.split(" ")[1] ? `${lo.split(" ")[0]}–${hi}` : `${lo}–${hi}`;
}

function SlotRow({ slot, set, open }: { slot: Slot; set: number; open: () => void }) {
  return (
    <button type="button" className="ps-row" data-cue={slot.id} onClick={open}>
      <span className="ps-name">{slot.name}</span>
      <span className="ps-dur">{span(itemsOf(slot, set))}</span>
    </button>
  );
}

const hasNativeAudio = () => typeof window !== "undefined" && Boolean((window as unknown as { ParkAudio?: unknown }).ParkAudio);

/** Cieľová hlasitosť: zvuky tohto slotu, inak pôvodný či požičaný zvuk, inak podobné sloty v hre. */
async function loudTarget(slot: Slot, set: number, replace: string | null, measure: (b: ArrayBuffer, short: boolean) => Promise<number | null>): Promise<Target | null> {
  const [{ targetLufs }, { BUILTIN_LUFS }] = await Promise.all([import("./editor/edl"), import("./editor/loudness-table")]);
  const short = !slot.cue.loop;
  const table = (k: string) => BUILTIN_LUFS[a.builtinCueUrl(k).slice(5)]?.[short ? 1 : 0] ?? null;
  const dest = a.getCueLevel(replace && slot.members.includes(replace) ? replace : a.nextSoundKey(slot.id, set) || slot.id);
  const one = async (i: Item) => {
    let lufs: number | null = a.hasOwnUpload(i.src) ? null : table(i.src);
    if (lufs === null) { try { const b = await a.cueBytes(i.src); if (b) lufs = await measure(b, short); } catch { lufs = null; } }
    return lufs === null ? null : { lufs, cue: a.getCueLevel(i.bus), file: a.getFileGain(i.src) };
  };
  const from = async (list: Item[], label: string) => {
    const refs = (await Promise.all(list.filter((i) => !i.fallback).slice(0, 4).map(one))).filter((r) => r !== null);
    const t = targetLufs(refs, dest);
    return t === null ? null : { lufs: t, from: label };
  };
  const here = itemsOf(slot, set);
  const own = (replace ? await from(here.filter((i) => i.src === replace), "zvuk, ktorý nahrádzaš") : null)
    ?? (await from(here, "zvuky v tomto slote"))
    ?? (set !== DEFAULT_SET ? await from(itemsOf(slot, DEFAULT_SET), "rovnaký slot v Sete 1") : null);
  if (own) return own;
  const ref = (k: string, bus = k) => { const l = table(k); return l === null ? [] : [{ lufs: l, cue: a.getCueLevel(bus), file: 1 }]; };
  const base = slot.cue.base;
  if (base) { const t = targetLufs(ref(base), dest); if (t !== null) return { lufs: t, from: "požičaný zvuk " + (cueById.get(base)?.name ?? "") }; }
  const orig = targetLufs(slot.members.flatMap((k) => ref(k)), dest);
  if (orig !== null) return { lufs: orig, from: "pôvodný zvuk slotu" };
  const others = (same: boolean) => liveDeck().slots.filter((s) => s.id !== slot.id && Boolean(s.cue.loop) === Boolean(slot.cue.loop) && (!same || s.group === slot.group)).flatMap((s) => s.members.flatMap((k) => ref(k))).filter((r) => r.cue > 0);
  const near = others(true);
  const t = targetLufs(near.length >= 3 ? near : others(false), dest);
  return t === null ? null : { lufs: t, from: near.length >= 3 ? "podobné zvuky v skupine " + slot.group : "ostatné zvuky v hre" };
}

function FileBtn({ children, label, busy, pick, native, cls = "pa-btn" }: { children: ReactNode; label: string; busy: boolean; pick: (f: File[]) => void; native?: () => void; cls?: string }) {
  if (native && hasNativeAudio()) return <button type="button" className={cls} title={label} aria-label={label} disabled={busy} onClick={native}>{children}</button>;
  return (
    <label className={cls + (busy ? " off" : "")} title={label}>
      {children}
      <input hidden type="file" aria-label={label} accept={ACCEPT} disabled={busy}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) pick(f); }} />
    </label>
  );
}

function Remove({ label, busy, run }: { label: string; busy: boolean; run: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button type="button" disabled={busy} className={"pa-btn sm danger ps-del" + (armed ? " armed" : "")} aria-label={armed ? "Potvrdiť odstránenie" : label}
    onClick={() => { if (armed) { setArmed(false); run(); } else setArmed(true); }}><Trash2 size={14} />{armed ? "Naozaj?" : "Odstrániť"}</button>;
}

function Level({ id, label }: { id: string; label: string }) {
  const v = pct(a.getCueLevel(id));
  const mute = () => { if (v > 0) { lastAudible[id] = v; a.setCueLevel(id, 0); } else a.setCueLevel(id, (lastAudible[id] ?? 100) / 100); };
  return (
    <div className="ps-level">
      <button type="button" className="pa-icon" aria-label={(v ? "Stlmiť: " : "Zapnúť: ") + label} onClick={mute}>{v ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
      <Slider value={v} max={200} mark={100} label={"Hlasitosť: " + label} set={(n) => a.setCueLevel(id, n / 100)} />
    </div>
  );
}

function Gain({ title, label, value, max, set }: { title: string; label: string; value: number; max: number; set: (v: number) => void }) {
  return (
    <div className="ps-gain">
      <span className="pa-lbl">{title}</span>
      <Slider value={pct(value)} max={pct(max)} mark={100} label={label} set={(n) => set(n / 100)} />
    </div>
  );
}

function useAct(notify: Notify) {
  const [busy, setBusy] = useState(false);
  const act = async (jobs: (() => Promise<string | null>)[], ok: string) => {
    setBusy(true);
    let e: string | null = null;
    try { for (const j of jobs) { e = await j(); if (e) break; } } catch { e = "Zmenu sa nepodarilo uložiť."; }
    setBusy(false);
    notify(e ?? (a.isSoundPreview() ? "Zmenené len v náhľade." : ok), !e);
    return !e;
  };
  return { busy, act };
}

function Back({ children, go }: { children: ReactNode; go: () => void }) {
  return <button type="button" className="ps-back" data-back onClick={go}><ArrowLeft size={17} />{children}</button>;
}

function Detail({ slot, set, back, backLabel, notify }: { slot: Slot; set: number; back: () => void; backLabel: string; notify: Notify }) {
  const { busy, act } = useAct(notify);
  const [playing, setPlaying] = useState("");
  const [loading, setLoading] = useState("");
  const timer = useRef(0);
  const sequence = useRef(0);
  const reset = () => { sequence.current++; clearTimeout(timer.current); setPlaying(""); setLoading(""); };
  const stop = () => { a.stopFxPreview(); reset(); };
  useEffect(() => a.subscribePreviewStop(() => { sequence.current++; clearTimeout(timer.current); setPlaying(""); setLoading(""); }), []);
  useEffect(() => () => { a.stopFxPreview(); clearTimeout(timer.current); }, []);
  const play = async (i: Item) => {
    stop();
    const pending = a.previewSoundLoaded(i.src, i.bus, gs);
    const seq = ++sequence.current;
    setPlaying(i.src);
    setLoading(i.src);
    const result = await pending;
    if (seq !== sequence.current) return;
    setLoading("");
    if (result !== "playing") {
      setPlaying("");
      if (result === "failed") notify("Zvuk sa nepodarilo načítať ani po opakovanom pokuse.", false);
      return;
    }
    timer.current = window.setTimeout(() => setPlaying(""), Math.max(700, (slot.cue.loop ? 5 : Math.min(i.dur ?? 1.2, 60)) * 1000));
  };
  const items = itemsOf(slot, set);
  const preloadKey = items.map((i) => i.src).join("|");
  useEffect(() => {
    const t = window.setTimeout(() => a.preloadAdminSlot(preloadKey ? preloadKey.split("|") : [], slot.id), 0);
    return () => window.clearTimeout(t);
  }, [preloadKey, slot.id, set]);
  const gs = isSetSlot(slot.id) ? set : 0;
  const ready = a.soundSetupState() === "ok" || a.isSoundPreview();
  const onlyFallback = items.length === 1 && items[0].fallback;
  const full = variantsOf(a.getSoundSetup(), slot.id, set).length >= MAX_VARIANTS;
  const f = a.getCueFade(slot.id);
  const canFade = !slot.cue.event || Boolean(slot.cue.base) || items.some((i) => !i.fallback);
  const perItem = slot.members.length > 1;
  const run = (jobs: (() => Promise<string | null>)[], ok: string) => { stop(); void act(jobs, ok); };
  const [job, setJob] = useState<EditorJob | null>(null);
  const editSound = async (replace: Item | null, file?: File) => {
    stop();
    try {
      const m = await import("./editor/backend");
      const be = file ? m.webBackend(file) : await m.pickNative();
      if (!be) return;
      let ref = replace ? [replace] : items;
      if (!ref.some((i) => i.dur) && set !== DEFAULT_SET) ref = itemsOf(slot, DEFAULT_SET);
      let ds = ref.map((i) => i.dur).filter((x): x is number => x !== null && x > 0);
      if (!ds.length) ds = slot.members.map((k) => BUILTIN_DUR[a.builtinCueUrl(k).slice(5)]).filter(Boolean);
      const lo = ds.length ? Math.min(...ds) : null, hi = ds.length ? Math.max(...ds) : null;
      const music = slot.id === "bed" || slot.id === "zasah";
      setJob({
        be, slot: slot.name, when: slot.when.replace(/^Čo robí: (.)/, (_, c: string) => c.toUpperCase()), replace: replace?.label ?? null,
        lo, hi, expect: lo === null ? "dĺžka voľná" : "čaká " + (formatSec(lo) === formatSec(hi) ? formatSec(lo) : formatSec(lo) + " – " + formatSec(hi)),
        loop: Boolean(slot.cue.loop), music, maxS: a.cueCanCut(slot.id) ? f.maxS : null,
        room: (replace ? 1 : 0) + (ready ? a.freeSoundSlots(slot.id, set) : 0), preview: a.isSoundPreview(),
        target: () => loudTarget(slot, set, replace?.src ?? null, (b, s) => be.measure(b, s)),
        save: (out, i) => isVideoFile(out) ? Promise.resolve("Video sa nedá uložiť ako zvuk.") : (replace && i === 0 ? a.replaceSound(replace.src, out) : a.addSound(slot.id, set, out)),
        done: (t) => { setJob(null); if (t) notify(t); },
      });
    } catch { notify("Súbor sa nepodarilo otvoriť.", false); }
  };
  const empty = set !== DEFAULT_SET
    ? (slot.id === "bed" ? "Nahraj základnú skladbu. Bez nej sa set nedá zapnúť." : "Prázdny slot. Hra použije nižší stupeň napätia z tohto setu, a ak žiadny nie je, napätie zo Setu 1.")
    : "Slot je prázdny a v hre mlčí.";
  return (
    <div className="ps-detail" data-detail={slot.id}>
      <Back go={back}>{backLabel}</Back>
      <div className="ps-title"><h2>{slot.name}</h2><p>{slot.when.replace(/^Čo robí: (.)/, (_, c: string) => c.toUpperCase())}</p></div>
      <div className="ps-cols">
        <Card title={items.length > 1 ? `Zvuky (${items.length})` : "Zvuk"} sub={items.length > 1 ? "Hra pri každom prehratí vyberie jeden náhodne." : onlyFallback ? "Keď pridáš vlastný zvuk, nahradí tento predvolený." : undefined}>
          <div className="ps-items">
            {items.map((i) => (
              <div key={i.src} className={"ps-item" + (playing === i.src ? " playing" : "")} data-src={i.src}>
                <div className="ps-item-h">
                  <button type="button" className="pa-play" aria-label={(playing === i.src ? "Zastaviť: " : "Prehrať: ") + i.label} aria-busy={loading === i.src} onClick={() => (playing === i.src ? stop() : void play(i))}>
                    {loading === i.src ? <LoaderCircle size={18} className="pa-spin" /> : playing === i.src ? <Square size={14} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                  </button>
                  <div className="ps-item-n"><b title={i.label}>{i.label}</b><span>{i.note}</span></div>
                  <span className="ps-dur">{formatSec(i.dur)}</span>
                </div>
                {ready && !i.fallback ? <Gain title="Hlasitosť súboru" label={"Hlasitosť súboru: " + i.label} value={a.getFileGain(i.src)} max={FILE_GAIN_MAX} set={(v) => a.setFileGain(i.src, v)} /> : null}
                {a.gainCapped(i.src, i.bus, gs) ? <p className="ps-cap-note">Zosilnenie je na strope. Spolu s hlasitosťou slotu môže byť najviac 200 %.</p> : null}
                <div className="ps-item-a">
                  <FileBtn cls="pa-btn sm" label={"Nahradiť: " + i.label} busy={busy} pick={([file]) => void editSound(i, file)} native={() => void editSound(i)}><RefreshCw size={14} />Nahradiť</FileBtn>
                  <Remove label={"Odstrániť: " + i.label} busy={busy || !ready} run={() => run([() => a.removeSound(i.src)], "Zvuk je odstránený.")} />
                </div>
              </div>
            ))}
            {!items.length ? <p className="ps-none">{empty}</p> : null}
          </div>
          <div className="ps-add">
            <FileBtn cls="pa-btn gold" label="Pridať zvuk" busy={busy || !ready || full}
              pick={([file]) => void editSound(null, file)} native={() => void editSound(null)}>
              <Plus size={17} />{busy ? "Ukladám…" : items.length ? "Pridať ďalší zvuk" : "Pridať zvuk"}
            </FileBtn>
            {set === DEFAULT_SET && ready && a.canRestoreSounds(slot.id) ? <button type="button" className="pa-btn" disabled={busy} onClick={() => run([() => a.restoreSounds(slot.id)], "Pôvodný zvuk je späť.")}><RotateCcw size={15} />Obnoviť pôvodný</button> : null}
          </div>
          <p className="ps-hint">Zvuk (mp3, wav, ogg, m4a, webm, FLAC) alebo video (mp4, webm, mov, mkv). Z videa sa použije a uloží iba zvuk. Pred uložením sa otvorí editor, kde zvuk upravíš alebo ho nahráš bez úprav. Uložený súbor môže mať do 50 MB.</p>
          {job ? <Suspense fallback={null}><AudioEditor job={job} /></Suspense> : null}
        </Card>
        <EffectsPanel slot={slot} set={set} notify={notify} musicSlot={Boolean(slot.cue.loop) || slot.id === "bed" || slot.id === "zasah"} pool={items.map((i) => ({ src: i.src, label: i.label }))} />
        <Card title="Hlasitosť a strih" sub={gs ? `Spoločné pre tento slot vo všetkých setoch. Násobí sa s hlasitosťou setu (${pct(a.getSetGain(gs))} %) a súboru.` : perItem ? "Strih platí pre všetky zvuky slotu. Pridané zvuky majú základ prvého." : "Násobí sa s hlasitosťou súboru."}>
          <div className="ps-mix">
            {perItem ? slot.members.map((k, n) => <div key={k} className="ps-gain"><span className="pa-lbl">Základ {n + 1}{n === 0 ? " a pridané zvuky" : ""}</span><Level id={k} label={slot.name + " " + (n + 1)} /></div>) : <div className="ps-gain"><span className="pa-lbl">Hlasitosť slotu</span><Level id={slot.id} label={slot.name} /></div>}
            {canFade ? <div className="pa-row-a wrap">
              {a.cueCanCut(slot.id) ? <FadeField label="Max. dĺžka" unit="s" value={f.maxS} set={(t) => slot.members.forEach((k) => a.setCueFade(k, { maxS: clampMaxS(t) }))} /> : null}
              <FadeField label="Fade out" unit="ms" value={f.fadeMs || null} hint={`0–${FADE_MS_MAX}`} set={(t) => slot.members.forEach((k) => a.setCueFade(k, { fadeMs: clampFadeMs(t) }))} />
            </div> : null}
          </div>
        </Card>
      </div>
    </div>
  );
}

function SetName({ s, save }: { s: SoundSet; save: (n: string) => void }) {
  const [t, setT] = useState(s.name);
  useEffect(() => setT(s.name), [s.name]);
  return <input className="pa-input ps-setname" aria-label="Názov setu" maxLength={40} value={t} onChange={(e) => setT(e.target.value)}
    onBlur={() => { const n = t.trim(); if (n && n !== s.name) save(n); else setT(s.name); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

function Sets({ open, notify }: { open: (slot: Slot, set: number) => void; notify: Notify }) {
  const setup = a.getSoundSetup();
  const { busy, act } = useAct(notify);
  const [sel, setSel] = useState(DEFAULT_SET);
  const ready = a.soundSetupState() === "ok" || a.isSoundPreview();
  const cur = setup.sets.find((s) => s.id === sel) ?? setup.sets[0];
  const live = playableSets(setup).length;
  const create = async () => {
    const before = new Set(setup.sets.map((s) => s.id));
    if (await act([a.createSoundSet], "Nový set je vytvorený.")) {
      const n = a.getSoundSetup().sets.find((s) => !before.has(s.id));
      if (n) setSel(n.id);
    }
  };
  return (
    <>
      <p className="ps-lead"><Disc3 size={18} /><span>{live > 1 ? `Zapnuté sety: ${live}. Po každom bonuse hra náhodne vyberie jeden, ktorý hrá pred ďalším bonusom aj počas neho.` : "Hrá jeden set. Keď zapneš viac setov, hra po každom bonuse náhodne vyberie ďalší."}</span></p>
      <div className="ps-sets" role="tablist" aria-label="Bonusové sety">
        {setup.sets.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={s.id === cur.id} className={"ps-set" + (s.active ? " on" : "")} onClick={() => setSel(s.id)}>
            <i />{s.name}
          </button>
        ))}
        <button type="button" className="ps-set new" disabled={busy || !ready || setup.sets.length >= MAX_SETS} onClick={() => void create()}><Plus size={15} />Nový set</button>
      </div>
      <Card className="ps-setcard">
        <div className="ps-sethead">
          <div className="grow">
            {cur.id === DEFAULT_SET ? <><h2>{cur.name}</h2><p className="pa-note">Pôvodné zvuky bonusu</p></> : <SetName s={cur} save={(n) => void act([() => a.updateSoundSet(cur.id, n, cur.active)], "Názov je uložený.")} />}
          </div>
          <label className="ps-switch"><span>{cur.active ? "Zapnutý" : "Vypnutý"}</span>
            <Toggle on={cur.active} label={"Zapnúť " + cur.name} set={(v) => { if (!busy && ready) void act([() => a.updateSoundSet(cur.id, cur.name, v)], v ? "Set je zapnutý." : "Set je vypnutý."); }} />
          </label>
        </div>
        {ready ? <div className="ps-setgain"><Gain title="Hlasitosť setu" label={"Hlasitosť setu: " + cur.name} value={a.getSetGain(cur.id)} max={SET_GAIN_MAX} set={(v) => a.setSetGain(cur.id, v)} /><p className="ps-hint">Platí pre skladbu aj napätie tohto setu.</p></div> : null}
        <h3 className="ps-cap">Počas bonusu</h3>
        <SlotRow slot={liveDeck().bonus[0]} set={cur.id} open={() => open(liveDeck().bonus[0]!, cur.id)} />
        <h3 className="ps-cap">Napätie pred bonusom</h3>
        {liveDeck().bonus.slice(1).map((s) => <SlotRow key={s.id} slot={s} set={cur.id} open={() => open(s, cur.id)} />)}
        {cur.id !== DEFAULT_SET ? <div className="pa-row-a end"><Danger confirm="Naozaj zmazať set aj jeho zvuky?" disabled={busy} run={() => void act([() => a.dropSoundSet(cur.id)], "Set je zmazaný.")}>Zmazať set</Danger></div> : null}
      </Card>
    </>
  );
}

export function Sounds({ notify }: { notify: Notify }) {
  const live = useLiveDeck();
  const [tab, setTab] = useState<"slots" | "sets">("slots");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<{ slot: Slot; set: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const main = () => root.current?.closest(".pa-main");
  const show = (slot: Slot, set: number) => { scroll.current = main()?.scrollTop ?? 0; setOpen({ slot, set }); };
  useEffect(() => { main()?.scrollTo(0, open ? 0 : scroll.current); }, [open]);
  const needle = fold(q.trim());
  const list = live.slots.filter((s) => !needle || fold(`${s.name} ${s.cue.name} ${s.when} ${s.group}`).includes(needle));
  const state = a.soundSetupState();
  const setName = open ? a.getSoundSetup().sets.find((s) => s.id === open.set)?.name : "";
  return (
    <div className="ps-root" ref={root}>
      {a.isSoundPreview() && !PREVIEW_BUILD ? <p className="ps-warn">Náhľad: server ešte nemá podporu pre viac zvukov a sety. Zmeny zvukov platia len tu a po zatvorení zmiznú.</p>
        : state === "down" ? <p className="pa-err">Nastavenie zvukov a setov sa nepodarilo načítať.</p> : null}
      {open ? <Detail slot={open.slot} set={open.set} notify={notify} back={() => setOpen(null)} backLabel={tab === "sets" ? setName || "Sety" : "Všetky sloty"} /> : null}
      <div className="ps-root" hidden={Boolean(open)}>
        <div className="ps-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "slots"} onClick={() => setTab("slots")}>Sloty</button>
          <button type="button" role="tab" aria-selected={tab === "sets"} onClick={() => setTab("sets")}>Bonusové sety</button>
        </div>
        {tab === "sets" ? <Sets open={show} notify={notify} /> : (
          <>
            <label className="pa-search ps-search"><Search size={17} /><input placeholder="Hľadať slot" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Hľadať slot" /></label>
            <div className="ps-groups">
              {live.groups.map((g) => {
                const rows = list.filter((s) => s.group === g);
                return rows.length ? <section key={g} className="pa-card ps-group"><h3 className="ps-cap">{g}</h3>{rows.map((s) => <SlotRow key={s.id} slot={s} set={DEFAULT_SET} open={() => show(s, DEFAULT_SET)} />)}</section> : null;
              })}
            </div>
            {!list.length ? <div className="pa-empty"><SlidersHorizontal size={26} /><p>Žiadny taký slot.</p></div> : null}
          </>
        )}
      </div>
    </div>
  );
}
