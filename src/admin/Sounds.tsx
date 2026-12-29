import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Play, Search, SlidersHorizontal, Square, Upload, Volume2, VolumeX } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { FADE_MS_MAX, clampFadeMs, clampMaxS, formatSec, isDefaultFade } from "@/lib/slot/cue-fade";
import { CATALOG, GROUPS, type CatalogCue } from "./catalog";
import { Card, Danger, Reset, Slider, fold, type Notify } from "./ui";

export const pct = (v: number) => Math.round(v * 100);
export const changedCue = (id: string) => pct(a.getCueLevel(id)) !== 100 || !isDefaultFade(a.getCueFade(id));
const byId = new Map(CATALOG.map((c) => [c.id, c]));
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

function Row({ c, playing, play, stop, notify }: { c: CatalogCue; playing: boolean; play: () => void; stop: () => void; notify: Notify }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const v = pct(a.getCueLevel(c.id));
  const f = a.getCueFade(c.id);
  const own = a.isCustomCue(c.id);
  const base = c.base ? byId.get(c.base)?.name : "";
  const canFade = !c.event || own || Boolean(c.base);
  const act = async (p: Promise<string | null>, ok: string) => { setBusy(true); const e = await p; setBusy(false); notify(e ?? ok, !e); };
  const mute = () => { if (v > 0) { lastAudible[c.id] = v; a.setCueLevel(c.id, 0); } else a.setCueLevel(c.id, (lastAudible[c.id] ?? 100) / 100); };
  return (
    <div className={"pa-cue" + (open ? " open" : "") + (playing ? " playing" : "")} data-cue={c.id}>
      <div className="pa-cue-r">
        <button type="button" className="pa-play" aria-label={(playing ? "Zastaviť: " : "Prehrať: ") + c.name} onClick={playing ? stop : play}>{playing ? <Square size={14} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>
        <button type="button" className="pa-cue-n" onClick={() => setOpen(!open)} aria-expanded={open}>
          <b>{c.name}{own ? <em>vlastný</em> : null}{!isDefaultFade(f) ? <em className="c">strih</em> : null}</b>
          <span>{c.event && !own ? (base ? `Hrá: ${base} · ` : "Syntéza · ") : ""}{c.when}</span>
        </button>
        <div className="pa-cue-s">
          <button type="button" className="pa-icon" aria-label={(v ? "Stlmiť: " : "Zapnúť: ") + c.name} onClick={mute}>{v ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
          <Slider value={v} max={200} mark={100} label={c.name} set={(n) => a.setCueLevel(c.id, n / 100)} />
        </div>
        <button type="button" className="pa-icon pa-chev" aria-label={"Podrobnosti: " + c.name} onClick={() => setOpen(!open)}><ChevronDown size={17} /></button>
      </div>
      {open ? (
        <div className="pa-cue-d">
          <p>{c.when}{c.event && !own && base ? ` Kým nenahráš vlastný súbor, hrá „${base}“ a tento posuvník sa násobí s jeho hlasitosťou.` : ""}</p>
          <div className="pa-cue-f">
            {a.cueSrc(c.id) ? <div className="pa-stat"><span>Dĺžka</span><b>{formatSec(a.cueDuration(c.id))}</b></div> : null}
            {canFade && a.cueCanCut(c.id) ? <FadeField label="Max. dĺžka" unit="s" value={f.maxS} set={(t) => a.setCueFade(c.id, { maxS: clampMaxS(t) })} /> : null}
            {canFade ? <FadeField label="Fade out" unit="ms" value={f.fadeMs || null} hint={`0–${FADE_MS_MAX}`} set={(t) => a.setCueFade(c.id, { fadeMs: clampFadeMs(t) })} /> : null}
            <div className="pa-grow" />
            {v !== 100 ? <button type="button" className="pa-btn" onClick={() => a.setCueLevel(c.id, 1)}>100 %</button> : null}
            {own ? <button type="button" className="pa-btn" disabled={busy} onClick={() => { stop(); void act(a.resetCue(c.id), "Pôvodný zvuk je späť."); }}>Pôvodný</button> : null}
            <label className={"pa-btn gold" + (busy ? " off" : "")}><Upload size={15} />{busy ? "Ukladám…" : own ? "Vymeniť súbor" : "Nahrať súbor"}
              <input hidden type="file" disabled={busy} accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac,.opus" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) { stop(); void act(a.replaceCue(c.id, file), "Zvuk je nahraný pre všetkých."); } }} />
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FadeField({ label, unit, value, set, hint = "vyp." }: { label: string; unit: string; value: number | null; set: (t: string) => void; hint?: string }) {
  const show = value === null ? "" : String(value).replace(".", ",");
  const [t, setT] = useState(show);
  useEffect(() => setT(show), [show]);
  return <label className="pa-field"><span>{label}</span><span className="pa-in"><input inputMode="decimal" placeholder={hint} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { set(t); setT(show); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /><i>{unit}</i></span></label>;
}

export function Sounds({ notify }: { notify: Notify }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [filter, setFilter] = useState<"" | "changed" | "new" | "own">("");
  const [playing, setPlaying] = useState("");
  const stop = () => { a.stopCuePreview(); setPlaying(""); };
  useEffect(() => () => a.stopCuePreview(), []);
  useEffect(() => {
    if (!playing) return;
    const d = a.cueDuration(playing);
    const t = setTimeout(() => setPlaying(""), Math.min(5000, Math.max(900, (d ?? 1.2) * 1000)));
    return () => clearTimeout(t);
  }, [playing]);
  const play = (id: string) => {
    if (a.previewCue(id)) setPlaying(id);
    else { setPlaying(""); notify(a.cueSrc(id) ? "Zvuk sa ešte načítava, skús o chvíľu." : "Tento slot je ticho, kým nenahráš súbor.", false); }
  };
  const needle = fold(q.trim());
  const list = CATALOG.filter((c) => (!group || c.group === group)
    && (!needle || fold(`${c.name} ${c.when} ${c.group} ${c.id}`).includes(needle))
    && (filter !== "changed" || changedCue(c.id)) && (filter !== "new" || c.event) && (filter !== "own" || a.isCustomCue(c.id)));
  const counts = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g, CATALOG.filter((c) => c.group === g).length])), []);
  const scale = (g: string, k: number) => CATALOG.filter((c) => c.group === g).forEach((c) => a.setCueLevel(c.id, a.getCueLevel(c.id) * k));
  return (
    <>
      <Master />
      <div className="pa-tools">
        <label className="pa-search"><Search size={17} /><input placeholder={`Hľadať medzi ${CATALOG.length} zvukmi`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Hľadať zvuk" /></label>
        <select className="pa-select" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Skupina">
          <option value="">Všetky skupiny</option>
          {GROUPS.map((g) => <option key={g} value={g}>{g} ({counts[g]})</option>)}
        </select>
        <div className="pa-seg">
          {([["", "Všetky"], ["new", "Nové"], ["changed", "Upravené"], ["own", "Vlastné"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
      </div>
      {GROUPS.map((g) => {
        const rows = list.filter((c) => c.group === g);
        if (!rows.length) return null;
        return (
          <Card key={g} title={g} sub={`${rows.length} ${rows.length === 1 ? "zvuk" : rows.length < 5 ? "zvuky" : "zvukov"}`} className="pa-group"
            action={<div className="pa-row-a"><button type="button" className="pa-btn sm" title="Celá skupina o 10 % tichšie" onClick={() => scale(g, 0.9)}>−10 %</button><button type="button" className="pa-btn sm" title="Celá skupina o 10 % hlasnejšie" onClick={() => scale(g, 1.1)}>+10 %</button><Reset show={rows.some((c) => pct(a.getCueLevel(c.id)) !== 100)} label="Skupina na 100 %" onClick={() => CATALOG.filter((c) => c.group === g).forEach((c) => a.setCueLevel(c.id, 1))} /></div>}>
            {rows.map((c) => <Row key={c.id} c={c} playing={playing === c.id} play={() => play(c.id)} stop={stop} notify={notify} />)}
          </Card>
        );
      })}
      {!list.length ? <div className="pa-empty"><SlidersHorizontal size={26} /><p>Žiadny zvuk nezodpovedá filtru.</p></div> : null}
      <Card title="Hromadné akcie" sub="Nahrávanie podporuje mp3, wav, ogg, m4a, webm aj FLAC do 50 MB. Nahraný súbor platí hneď.">
        <div className="pa-row-a wrap">
          <button type="button" className="pa-btn" onClick={() => a.resetCueLevels()}>Všetky zvuky na 100 %</button>
          <Danger confirm="Naozaj zmazať všetky nahrávky?" run={() => { stop(); void a.resetCues().then((e) => notify(e ?? "Pôvodné zvuky sú späť.", !e)); }}>Zmazať všetky vlastné zvuky</Danger>
        </div>
      </Card>
    </>
  );
}
