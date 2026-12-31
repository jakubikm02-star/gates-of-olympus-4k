/** Sekcia Manažéri: tvorba vlastných manažérov a sloty na dizajn. */
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import { Camera, ChevronLeft, ChevronRight, CircleCheck, Coins, Crop, FileUp, FlaskConical, ImagePlus, Images, Lock, Paintbrush, Pencil, Plus, Power, Shield, Sparkles, Ticket, Trash2, TriangleAlert, UserRound, X, Car, Zap, Package, Gift } from "lucide-react";
import { ART_MAIN, CURRENCIES, LIMITS, REQUIRED_ART, ROLES, TEMPLATES, TIERS, TIER_SLOTS, artSpec, awaitingDesign, blankManager, customImpact, customPayload, customPercent, customVersus, effectText, fmt, missingArt, newCustomId, sanitizeCustom, templateOf, type ArtSlot, type CurrencyId, type CustomManager, type CustomStatus, type TemplateId } from "@/lib/slot/custom-managers";
import { Card, Modal, Toggle, type Notify } from "../ui";
import { Cropper, loadSource, type Source } from "./Cropper";
import { Preview, type Srcs } from "./Preview";
import { openStore, type Store } from "./store";
import { AllCloseLabels, CloseLabel } from "./CloseLabels";
import "./managers-admin.css";

const ICON: Record<TemplateId, typeof Zap> = { odtah: Car, spektrum: Zap, zasah: Shield, tiket: Ticket, pro: Sparkles, kontraband: Package, peniaze: Coins, bonus: Gift };
const msg = (e: unknown) => (e instanceof Error ? e.message : "Niečo sa nepodarilo.");
const worst = (m: CustomManager) => customImpact(m, customPercent(m, 8, 4)).rtp ?? 0;
const top = () => document.querySelector(".pa-main")?.scrollTo(0, 0);

/** Skrytý prepínač pre správcu: dlhé podržanie (1,2 s) nadpisu. Martin robí iba dizajn, mechaniku a texty pripravuje správca. */
function useHold(fn: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => { if (t.current) clearTimeout(t.current); t.current = null; };
  return {
    onPointerDown: () => { stop(); t.current = setTimeout(() => { t.current = null; fn(); }, 1200); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  };
}

function State({ m }: { m: CustomManager }) {
  const [c, t] = awaitingDesign(m) ? ["wait", "Čaká na dizajn"] : m.status === "on" ? ["on", "Zapnutý"] : m.status === "off" ? ["off", "Vypnutý"] : ["draft", "Koncept"];
  return <span className={"cma-state " + c}>{t}</span>;
}

function useSrcs(store: Store, m: CustomManager | null, only?: ArtSlot): Srcs {
  const [got, setGot] = useState<Record<string, string>>({});
  const entries = Object.entries(m?.art ?? {}).filter(([s]) => !only || s === only) as [ArtSlot, string][];
  const sig = entries.map((e) => e.join(":")).join();
  useEffect(() => {
    let on = true;
    for (const [s, k] of entries) if (!got[k]) store.image(m!.id, s, k).then((u) => on && setGot((g) => ({ ...g, [k]: u })), () => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, store]);
  return Object.fromEntries(entries.filter(([, k]) => got[k]).map(([s, k]) => [s, got[k]]));
}

export function Managers({ notify }: { notify: Notify }) {
  const [store, setStore] = useState<Store | null>(null);
  const [list, setList] = useState<CustomManager[]>([]);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<{ m: CustomManager; fresh: boolean } | null>(null);
  const [imp, setImp] = useState(false);
  const [admin, setAdmin] = useState(false);
  const hold = useHold(() => { setAdmin((a) => !a); notify(admin ? "Režim správcu vypnutý." : "Režim správcu: mechanika a texty sa dajú upraviť."); });
  const load = () => { setErr(""); openStore().then((r) => { setStore(r.store); setList(r.list); }, (e) => setErr(msg(e))); };
  useEffect(load, []);
  const go = (o: typeof open) => { setOpen(o); top(); };
  if (err) return <p className="pa-err">{err} <button type="button" className="pa-link" onClick={load}>Skúsiť znova</button></p>;
  if (!store) return <div className="cma-loading"><div className="pa-spin" /></div>;
  const banner = store.local ? <p className="cma-info"><FlaskConical size={16} /><span><b>Skúšobný režim.</b> Server ešte nemá úložisko pre manažérov. Všetko ostáva len v tomto zariadení a do hry sa nedostane.</span></p> : null;
  if (open) return <>{banner}<Editor key={open.m.id} store={store} init={open.m} fresh={open.fresh} admin={admin} setAdmin={setAdmin} setList={setList} notify={notify} close={() => go(null)} /></>;
  const order = (m: CustomManager) => (awaitingDesign(m) ? 0 : m.status === "on" ? 1 : m.status === "draft" ? 2 : 3);
  const waiting = list.filter(awaitingDesign).length;
  return (
    <>
      {banner}
      <section className="cma-hero">
        <div><h2 className="cma-hold" {...hold}>Dielňa manažérov</h2><p>Mechaniku dostaneš pripravenú. Ty dodáš dizajn do slotov, podľa seba upravíš hlášky a manažéra zapneš. Hráči ho dostanú bez novej verzie hry.</p></div>
        <div className="cma-hero-n"><span><b>{waiting}</b>čaká na dizajn</span><span><b>{list.filter((m) => m.status === "on").length}</b>v hre</span></div>
        {admin ? <div className="pa-row-a wrap">
          <span className="pa-pill">Režim správcu</span>
          <button type="button" className="pa-btn gold" disabled={list.length >= LIMITS.total} onClick={() => go({ m: blankManager(), fresh: true })}><Plus size={16} />Nový manažér</button>
          <button type="button" className="pa-btn" onClick={() => setImp(true)}><FileUp size={16} />Vložiť pripraveného</button>
        </div> : null}
      </section>
      {list.length ? <div className="cma-list">{[...list].sort((a, b) => order(a) - order(b)).map((m) => <Row key={m.id} m={m} store={store} open={() => go({ m, fresh: false })} />)}</div>
        : <Card><p className="pa-note">Zatiaľ tu nie je žiadny vlastný manažér. Vstavaní manažéri ostávajú bez zmeny.</p></Card>}
      <AllCloseLabels list={list} />
      {imp ? <Import close={() => setImp(false)} take={(m) => { setImp(false); go({ m, fresh: true }); }} /> : null}
    </>
  );
}

function Row({ m, store, open }: { m: CustomManager; store: Store; open: () => void }) {
  const src = useSrcs(store, m, "card").card;
  const t = templateOf(m.template), I = ICON[t.id];
  return (
    <button type="button" className="cma-row" style={{ "--c": ROLES[t.role].color } as CSSProperties} onClick={open}>
      <span className={"cma-thumb" + (m.art.card ? "" : " empty")}>{src ? <img src={src} alt="" /> : <Paintbrush size={24} strokeWidth={1.5} />}</span>
      <span className="cma-row-b">
        <State m={m} />
        <b>{m.name}</b>
        <small><I size={13} />{t.name} · {fmt(customPercent(m, 0))}–{fmt(customPercent(m, 8))} %</small>
        <span className="cma-dots" aria-label={`Dizajn ${3 - missingArt(m).length} z 3`}>{REQUIRED_ART.map((s) => <i key={s} data-on={m.art[s] ? 1 : 0} />)}<em>{3 - missingArt(m).length}/3 dizajn</em></span>
      </span>
    </button>
  );
}

function Import({ close, take }: { close: () => void; take: (m: CustomManager) => void }) {
  const [txt, setTxt] = useState("");
  const [err, setErr] = useState("");
  const run = () => {
    try {
      const raw = JSON.parse(txt);
      const t = TEMPLATES.find((x) => x.id === raw?.template);
      if (!t) throw new Error("Neznáma šablóna mechaniky.");
      const m = sanitizeCustom({ base: t.base, step: t.step, cap: t.cap, maxUses: t.uses?.def ?? 1, ...raw, id: newCustomId(), status: "draft", prepared: true, art: {} });
      if (!m) throw new Error("Chýba meno manažéra.");
      take(m);
    } catch (e) { setErr(e instanceof SyntaxError ? "Text nie je platné zadanie. Skopíruj ho celé." : msg(e)); }
  };
  return (
    <Modal title="Pripravený manažér" close={close}>
      <p className="pa-note">Vlož zadanie s mechanikou a textami, ktoré si dostal. Manažér vznikne s prázdnymi slotmi na dizajn.</p>
      <textarea className="pa-input mono" rows={8} aria-label="Zadanie" value={txt} onChange={(e) => setTxt(e.target.value)} />
      {err ? <p className="pa-err">{err}</p> : null}
      <div className="pa-row-a end"><button type="button" className="pa-btn gold" disabled={!txt.trim()} onClick={run}>Otvoriť</button></div>
    </Modal>
  );
}

type Tab = "design" | "mech" | "text" | "preview";
const TABS: [Tab, string][] = [["design", "Dizajn"], ["mech", "Mechanika"], ["text", "Texty"], ["preview", "Náhľad"]];
const sig = (m: CustomManager) => JSON.stringify(m.name.trim() ? customPayload(m) : m);

function Editor({ store, init, fresh, admin, setAdmin, setList, notify, close }: { store: Store; init: CustomManager; fresh: boolean; admin: boolean; setAdmin: (f: (a: boolean) => boolean) => void; setList: (l: CustomManager[]) => void; notify: Notify; close: () => void }) {
  const [m, setM] = useState(init);
  const [saved, setSaved] = useState<CustomManager | null>(fresh ? null : init);
  const [pend, setPend] = useState<Partial<Record<ArtSlot, string | null>>>({});
  const [tab, setTab] = useState<Tab>(fresh && !init.prepared && admin ? "text" : "design");
  const locked = !admin;
  const hold = useHold(() => { setAdmin((a) => !a); notify(admin ? "Režim správcu vypnutý." : "Režim správcu: mechanika a texty sa dajú upraviť."); });
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"drop" | "leave" | "on" | null>(null);
  const remote = useSrcs(store, saved);
  const set = (p: Partial<CustomManager>) => setM((o) => ({ ...o, ...p }));
  const src: Srcs = { ...remote };
  const art = { ...saved?.art };
  for (const [s, u] of Object.entries(pend) as [ArtSlot, string | null][]) { if (u) { src[s] = u; art[s] = "new"; } else { delete src[s]; delete art[s]; } }
  const cur: CustomManager = { ...m, art, status: saved?.status ?? "draft" };
  const dirty = !saved || sig(m) !== sig(saved) || Object.keys(pend).length > 0 || JSON.stringify(m.quips) !== JSON.stringify(saved.quips);
  const miss = missingArt(cur);
  const risky = worst(cur) > LIMITS.rtpWarn;

  const run = async (f: () => Promise<void>, ok: string) => {
    if (!m.name.trim()) { if (admin) setTab("text"); notify("Doplň meno manažéra.", false); return; }
    setBusy(true);
    try { await f(); notify(ok); } catch (e) { notify(msg(e), false); } finally { setBusy(false); }
  };
  const sync = (l: CustomManager[]) => { setList(l); const n = l.find((x) => x.id === m.id) ?? null; setSaved(n); return n; };
  const persist = async () => {
    let n: CustomManager | null;
    if (saved && sig(m) === sig(saved)) n = saved;
    else if (saved && locked) {
      if (m.quips.length > LIMITS.quips) { setTab("text"); throw new Error(`Manažér môže mať najviac ${LIMITS.quips} hlášok.`); }
      const quips = m.quips.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean);
      if (quips.some((q) => q.length > LIMITS.quip)) { setTab("text"); throw new Error(`Hláška môže mať najviac ${LIMITS.quip} znakov.`); }
      n = JSON.stringify(quips) === JSON.stringify(saved.quips) ? saved : sync(await store.quips(m.id, quips, saved.quips));
    } else n = sync(await store.put(m));
    for (const [s, u] of Object.entries(pend) as [ArtSlot, string | null][]) {
      n = sync(await store.art(m.id, s, u));
      setPend((p) => { const r = { ...p }; delete r[s]; return r; });
    }
    if (n) setM(n);
  };
  const status = (s: CustomStatus) => run(async () => { await persist(); sync(await store.status(m.id, s)); }, s === "on" ? (store.local ? "Zapnuté v skúšobnom režime." : "Manažér je v hre.") : s === "off" ? "Manažér je vypnutý." : "Uložené ako koncept.");
  const leave = () => (dirty && (saved || m.name || Object.keys(pend).length) ? setAsk("leave") : close());
  const lock = locked ? <div className="cma-lock"><Lock size={16} /><span>Pripravené za teba, iba na čítanie. Ty dodáš dizajn v záložke Dizajn.</span></div> : <div className="cma-lock"><Pencil size={16} /><span>Režim správcu: mechanika a texty sa dajú upraviť.</span></div>;

  return (
    <div className="cma-ed">
      <div className="cma-ed-h">
        <button type="button" className="pa-icon" data-back aria-label="Späť na zoznam" onClick={leave}><ChevronLeft size={22} /></button>
        <div className="grow"><h2 className="cma-hold" {...hold}>{m.name || "Nový manažér"}</h2><State m={cur} /></div>
        {saved ? <button type="button" className="pa-icon" aria-label="Zmazať manažéra" onClick={() => setAsk("drop")}><Trash2 size={18} /></button> : null}
      </div>
      <div className="cma-tabs" role="tablist">{TABS.map(([id, n]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{n}{id === "design" && miss.length ? <em>{miss.length}</em> : null}</button>)}</div>
      <div className="cma-cols">
        <div className={"cma-col" + (tab === "preview" ? " hide-m" : "")}>
          {tab === "design" || tab === "preview" ? <Design m={cur} src={src} notify={notify} put={(s, u) => setPend((p) => { const r = { ...p }; if (!u && !saved?.art[s]) delete r[s]; else r[s] = u; return r; })} /> : null}
          {tab === "design" ? <button type="button" className="cma-quips-link" onClick={() => { setTab("text"); top(); }}><span className="cma-quips-link-i"><Pencil size={17} /></span><span className="grow"><b>Upraviť hlášky</b><small>{m.quips.length}/{LIMITS.quips} hlášok · napíš, čo manažér povie pri zásahu</small></span><ChevronRight size={18} /></button> : null}
          {tab === "mech" ? <>{lock}<Mech m={cur} set={set} locked={locked} /></> : null}
          {tab === "text" ? <>{locked ? <div className="cma-lock"><Pencil size={16} /><span>Hlášky môžeš upraviť, pridať alebo odstrániť. Meno, popis, nadpis oznamu a zadanie pre dizajn sú iba na čítanie.</span></div> : lock}<Texts m={cur} set={set} locked={locked} busy={busy} /></> : null}
        </div>
        <div className={"cma-col side" + (tab === "preview" ? "" : " hide-m")}><Card title="Náhľad v hre"><Preview m={cur} src={src} /></Card></div>
      </div>
      <div className={"cma-bar" + (dirty && saved ? " pa-save" : "")}>
        <span className="grow">{miss.length ? `Na zapnutie chýba: ${miss.map((s) => artSpec(s).name.toLowerCase()).join(", ")}` : dirty ? "Neuložené zmeny" : cur.status === "on" ? "Hráči ho môžu získať z balíčkov" : "Pripravený na zapnutie"}</span>
        {dirty ? <button type="button" className="pa-btn" disabled={busy} onClick={() => void run(persist, "Uložené.")}>{busy ? "Ukladám…" : "Uložiť"}</button> : null}
        {cur.status === "on" ? <button type="button" className="pa-btn" disabled={busy} onClick={() => void status("off")}><Power size={15} />Vypnúť</button>
          : <button type="button" className="pa-btn gold" disabled={busy || miss.length > 0} onClick={() => (risky ? setAsk("on") : void status("on"))}><Power size={15} />Zapnúť</button>}
      </div>
      {ask === "drop" ? <Modal title="Zmazať manažéra?" close={() => setAsk(null)}><p>„{saved?.name}“ aj celý jeho dizajn sa natrvalo zmažú. Hráči o neho prídu. Ak ho chceš len stiahnuť z hry, vypni ho.</p>
        <div className="pa-row-a end"><button type="button" className="pa-btn" onClick={() => setAsk(null)}>Ponechať</button><button type="button" className="pa-btn danger armed" onClick={() => { setAsk(null); void run(async () => { setList(await store.drop(m.id)); close(); }, "Manažér je zmazaný."); }}>Zmazať natrvalo</button></div></Modal> : null}
      {ask === "leave" ? <Modal title="Zahodiť zmeny?" close={() => setAsk(null)}><p>Neuložené úpravy sa stratia.</p>
        <div className="pa-row-a end"><button type="button" className="pa-btn" onClick={() => setAsk(null)}>Zostať</button><button type="button" className="pa-btn danger" onClick={close}>Zahodiť</button></div></Modal> : null}
      {ask === "on" ? <Modal title="Vysoký dopad na RTP" close={() => setAsk(null)}><p>Na najvyššom tieri s ULTRA pridá tento manažér odhadom +{fmt(worst(cur), 2)} p. b. RTP. Odporúčaná hranica je {fmt(LIMITS.rtpWarn)} p. b.</p>
        <div className="pa-row-a end"><button type="button" className="pa-btn" onClick={() => { setAsk(null); setTab("mech"); }}>Upraviť</button><button type="button" className="pa-btn gold" onClick={() => { setAsk(null); void status("on"); }}>Aj tak zapnúť</button></div></Modal> : null}
    </div>
  );
}

/* ───────── Dizajn ───────── */
function Design({ m, src, put, notify }: { m: CustomManager; src: Srcs; put: (s: ArtSlot, u: string | null) => void; notify: Notify }) {
  const [pick, setPick] = useState<ArtSlot | null>(null);
  const [crop, setCrop] = useState<{ slot: ArtSlot; s: Source } | null>(null);
  const gal = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const target = useRef<ArtSlot>("card");
  const name = (s: ArtSlot) => (TIER_SLOTS.includes(s) ? "Scéna · " + TIERS[TIER_SLOTS.indexOf(s)]!.name : artSpec(s).name);
  const start = async (slot: ArtSlot, f: File | string) => { setPick(null); try { setCrop({ slot, s: await loadSource(f) }); } catch (e) { notify(msg(e), false); } };
  const choose = (r: typeof gal) => { target.current = pick!; r.current?.click(); };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void start(target.current, f); };
  const from = pick ? (["card", "portrait"] as ArtSlot[]).find((s) => s !== pick && src[s]) : undefined;
  const done = 3 - missingArt(m).length;
  const scenes = TIER_SLOTS.filter((s) => m.art[s]).length;
  return (
    <>
      {m.brief ? <div className="cma-brief"><Paintbrush size={18} /><div><b>Zadanie pre dizajn</b><p>{m.brief}</p></div></div> : null}
      <Card title="Sloty na dizajn" sub="PNG alebo WebP, prijme aj JPG. Editor obrázok oreže a uloží v presnom rozmere." action={<span className={"pa-pill " + (done === 3 ? "ok" : "")}>{done}/3</span>}>
        <div className="cma-slots">{ART_MAIN.map((s) => (
          <div key={s.slot} className="cma-slot" data-slot={s.slot}>
            <button type="button" className={"cma-drop" + (m.art[s.slot] ? " full cma-checker" : "") + (s.slot === "face" ? " round" : "")} style={{ aspectRatio: `${s.w}/${s.h}` }} aria-label={s.name} onClick={() => setPick(s.slot)}>
              {src[s.slot] ? <img src={src[s.slot]} alt="" /> : <><ImagePlus size={24} strokeWidth={1.5} /><small>{s.ratio}</small></>}
              {m.art[s.slot] ? <i className="cma-ok"><CircleCheck size={16} /></i> : null}
            </button>
            <div className="cma-slot-b">
              <b>{s.name}</b>
              <span className="cma-dim mono">{s.w} × {s.h} px · {s.ratio}</span>
              <small className="use">{s.use}</small>
              <small>Min. {s.min} × {Math.round((s.min * s.h) / s.w)} px · {s.alpha === "yes" ? "odporúčané priehľadné pozadie" : "pozadie ľubovoľné"}</small>
              <small>{s.hint}</small>
            </div>
          </div>))}</div>
      </Card>
      <Card title="Scény pre tiery" sub="Nepovinné. 512 × 512 px (1:1), PNG alebo WebP. Scéna v danom tieri nahradí kartu aj portrét. Prázdny tier použije hlavné obrázky." action={<span className="pa-pill">{scenes}/9</span>}>
        <div className="cma-scenes">{TIER_SLOTS.map((s, i) => (
          <button key={s} type="button" className={"cma-drop" + (m.art[s] ? " full cma-checker" : "")} style={{ "--c": TIERS[i]!.color } as CSSProperties} aria-label={name(s)} onClick={() => setPick(s)}>
            {src[s] ? <img src={src[s]} alt="" /> : <Plus size={18} />}<span>{TIERS[i]!.name}</span>
          </button>))}</div>
      </Card>
      <input ref={gal} hidden type="file" accept="image/png,image/webp,image/jpeg" data-pick="gallery" onChange={onFile} />
      <input ref={cam} hidden type="file" accept="image/*" capture="environment" onChange={onFile} />
      {pick ? <Modal title={name(pick)} close={() => setPick(null)}>
        <p className="pa-note">{artSpec(pick).w} × {artSpec(pick).h} px · {artSpec(pick).ratio}. {artSpec(pick).hint}</p>
        <div className="cma-menu">
          <button type="button" onClick={() => choose(gal)}><Images size={20} />Vybrať z galérie</button>
          <button type="button" onClick={() => choose(cam)}><Camera size={20} />Odfotiť</button>
          {from ? <button type="button" onClick={() => void start(pick, src[from]!)}><Crop size={20} />Orezať z {from === "card" ? "obrázka karty" : "portrétu"}</button> : null}
          {m.art[pick] ? <button type="button" className="bad" disabled={m.status === "on" && REQUIRED_ART.includes(pick)} onClick={() => { put(pick, null); setPick(null); }}><X size={20} />{m.status === "on" && REQUIRED_ART.includes(pick) ? "Odstrániť sa dá po vypnutí" : "Odstrániť obrázok"}</button> : null}
        </div>
      </Modal> : null}
      {crop ? <Cropper spec={artSpec(crop.slot)} src={crop.s} title={name(crop.slot)} close={() => setCrop(null)} done={(u) => { put(crop.slot, u); setCrop(null); }} /> : null}
    </>
  );
}

/* ───────── Mechanika ───────── */
function Num({ label, v, set, max, step = 0.25, unit = "%", hint }: { label: string; v: number; set: (n: number) => void; max: number; step?: number; unit?: string; hint?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  const fix = (n: number) => Math.round(Math.min(max, Math.max(0, n)) * 100) / 100;
  return (
    <div className="cma-num">
      <div><b>{label}</b>{hint ? <small>{hint}</small> : null}</div>
      <div className="cma-step">
        <button type="button" aria-label={label + " menej"} onClick={() => set(fix(v - step))}>−</button>
        <label><input inputMode="decimal" aria-label={label} value={txt ?? String(v).replace(".", ",")} onChange={(e) => { setTxt(e.target.value); const n = Number(e.target.value.replace(",", ".")); if (e.target.value && Number.isFinite(n)) set(fix(n)); }} onBlur={() => setTxt(null)} /><i>{unit}</i></label>
        <button type="button" aria-label={label + " viac"} onClick={() => set(fix(v + step))}>+</button>
      </div>
    </div>
  );
}
function Seg({ label, v, max, set }: { label: string; v: number; max: number; set: (n: number) => void }) {
  return <div className="cma-num"><div><b>{label}</b></div><div className="cma-seg">{Array.from({ length: max }, (_, i) => <button key={i} type="button" aria-pressed={v === i + 1} aria-label={`${label}: ${i + 1}`} onClick={() => set(i + 1)}>{i + 1}×</button>)}</div></div>;
}

function Mech({ m, set, locked }: { m: CustomManager; set: (p: Partial<CustomManager>) => void; locked: boolean }) {
  const t = templateOf(m.template);
  const rows = TIERS.map((x, i) => { const a = customPercent(m, i), b = customPercent(m, i, 4); return { ...x, a, b, ia: customImpact(m, a), ib: customImpact(m, b), vs: customVersus(m, i) }; });
  const last = rows[8]!;
  const hasRtp = last.ia.rtp !== null, hasK = last.ia.kontra !== null;
  const val = (i: typeof last.ia) => (hasRtp ? i.rtp! : i.kontra ?? 0);
  const cell = (i: typeof last.ia) => <td className={hasRtp && i.rtp! > LIMITS.rtpWarn ? "hot" : ""}>+{fmt(val(i), 2)}</td>;
  return (
    <>
      <fieldset disabled={locked}>
        <Card title="Šablóna mechaniky" sub="Efekty, ktoré hra už pozná.">
          <div className="cma-tpls">{(locked ? [t] : TEMPLATES).map((x) => { const I = ICON[x.id]; return (
            <button key={x.id} type="button" aria-pressed={x.id === t.id} style={{ "--c": ROLES[x.role].color } as CSSProperties} onClick={() => x.id !== t.id && set({ template: x.id, base: x.base, step: x.step, cap: x.cap, maxUses: x.uses?.def ?? 1 })}>
              <I size={18} /><b>{x.name}</b><small>ako {x.like}</small>
            </button>); })}</div>
          <p className="pa-note cma-about">{t.about}</p>
        </Card>
        <Card title="Parametre" sub={`Férový limit je ${LIMITS.chance} %. Každý stupeň PRO pridá štvrtinu, ULTRA je dvojnásobok.`}>
          <Num label={t.kind === "chance" ? "Šanca na KREDITE" : "Bonus na KREDITE"} v={m.base} max={LIMITS.chance} set={(base) => set({ base })} />
          <Num label="Prírastok za tier" v={m.step} max={LIMITS.chance} unit="p. b." set={(step) => set({ step })} />
          <Num label="Strop s ULTRA" hint="Viac manažér nikdy nedá" v={m.cap} max={LIMITS.chance} step={1} set={(cap) => set({ cap })} />
          {m.cap < m.base ? <p className="cma-warn"><TriangleAlert size={16} /><span>Strop je nižší ako hodnota na KREDITE.</span></p> : null}
          {t.uses ? <Seg label={`Najviac zásahov za ${t.uses.per}`} v={m.maxUses} max={t.uses.max} set={(maxUses) => set({ maxUses })} /> : null}
          {t.id === "odtah" ? <>
            <div className="pa-lbl cma-lbl">Mena za odvrátený ODŤAH</div>
            <div className="cma-cur">{(Object.keys(CURRENCIES) as CurrencyId[]).map((c) => <button key={c} type="button" aria-pressed={m.currency === c} onClick={() => set({ currency: c })}><img src={CURRENCIES[c].src} alt="" />{CURRENCIES[c].name}</button>)}</div>
            <Seg label="Počet kusov" v={m.amount} max={LIMITS.amount} set={(amount) => set({ amount })} />
          </> : null}
        </Card>
        <Card title="Versus">
          <div className="cma-num"><div><b>Efekt vo Versus</b><small>Hlavná mechanika vo Versus nebeží. Tu môžeš pridať bonus k HP a poškodeniu.</small></div><Toggle on={m.versus} label="Efekt vo Versus" set={(versus) => set(versus && !m.vsHp && !m.vsDmg ? { versus, vsHp: 2, vsDmg: 1 } : { versus })} /></div>
          {m.versus ? <>
            <Num label="HP na KREDITE" hint={`+25 % hodnoty za tier, strop ${LIMITS.versus} %`} v={m.vsHp} max={LIMITS.versus} set={(vsHp) => set({ vsHp })} />
            <Num label="Poškodenie na KREDITE" v={m.vsDmg} max={LIMITS.versus} set={(vsDmg) => set({ vsDmg })} />
          </> : null}
        </Card>
      </fieldset>
      <Card title="Hodnoty v 9 tieroch" sub={effectText(m, rows[0]!.a)}>
        {hasRtp && last.ib.rtp! > LIMITS.rtpWarn ? <p className="cma-warn" role="alert"><TriangleAlert size={16} /><span>RTP stúpne o viac ako {fmt(LIMITS.rtpWarn)} p. b. Na 4-FTTB s ULTRA je to +{fmt(last.ib.rtp!, 2)} p. b.</span></p> : null}
        <div className="cma-table"><table>
          <thead><tr><th>Tier</th><th>BASE</th><th>ULTRA</th>{hasRtp || hasK ? <><th>{hasRtp ? "RTP" : "Body"}</th><th>ULTRA</th></> : null}{m.versus ? <th>HP/Dmg</th> : null}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name}><th><i style={{ background: r.color }} />{r.name}</th><td>{fmt(r.a)} %</td><td>{fmt(r.b)} %</td>{hasRtp || hasK ? <>{cell(r.ia)}{cell(r.ib)}</> : null}{m.versus ? <td>{fmt(r.vs.hp)}/{fmt(r.vs.dmg)}</td> : null}</tr>)}</tbody>
        </table></div>
        <p className="pa-note cma-about">{hasRtp ? "RTP v percentuálnych bodoch, kým je manažér aktívny. " : hasK ? "Hodnota kontrabandu v bodoch na 100 točení. " : ""}{last.ia.note}{t.id === "odtah" ? " (4-FTTB BASE)." : "."}</p>
      </Card>
    </>
  );
}

/* ───────── Texty ───────── */
function Field({ label, n, max, children }: { label: string; n: number; max: number; children: ReactNode }) {
  return <label className="pa-field"><span className="cma-fl">{label}<i>{n}/{max}</i></span>{children}</label>;
}
function Texts({ m, set, locked, busy }: { m: CustomManager; set: (p: Partial<CustomManager>) => void; locked: boolean; busy: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const add = () => {
    if (m.quips.length >= LIMITS.quips) return;
    set({ quips: [...m.quips, ""] });
    requestAnimationFrame(() => {
      const all = list.current?.querySelectorAll<HTMLTextAreaElement>("textarea");
      all?.[all.length - 1]?.focus();
    });
  };
  const quips = (
    <fieldset disabled={busy} className="cma-quips-set">
      <Card title="Hlášky" sub={m.status === "on" ? "Pri zásahu sa v ozname ukáže náhodná. Po uložení sa zmena prejaví aj v hre." : "Pri zásahu sa v ozname ukáže náhodná. Uprav ich podľa seba a ulož."} action={<span className="pa-pill">{m.quips.length}/{LIMITS.quips}</span>}>
        <div className="cma-quips" ref={list}>
          {m.quips.map((q, i) => <div key={i} className="cma-quip">
            <div className="cma-quip-h"><span>Hláška {i + 1}</span><i data-max={q.length >= LIMITS.quip ? 1 : 0}>{q.length}/{LIMITS.quip}</i>
              <button type="button" className="cma-quip-del" aria-label={`Odstrániť hlášku ${i + 1}`} title="Odstrániť hlášku" onClick={() => set({ quips: m.quips.filter((_, j) => j !== i) })}><Trash2 size={15} /></button></div>
            <AutoQuip label={`Hláška ${i + 1}`} value={q} set={(v) => set({ quips: m.quips.map((x, j) => (j === i ? v : x)) })} />
          </div>)}
          {!m.quips.length ? <p className="pa-note">Bez hlášok.</p> : null}
          <button type="button" className="pa-btn ghost cma-quip-add" disabled={m.quips.length >= LIMITS.quips} onClick={add}><Plus size={15} />Pridať hlášku <small>{m.quips.length}/{LIMITS.quips}</small></button>
          {m.quips.length >= LIMITS.quips ? <p className="pa-note cma-quips-note">Dosiahol si maximum {LIMITS.quips} hlášok. Existujúce môžeš prepísať, alebo niektorú odstrániť a pridať novú.</p> : null}
          {m.quips.some((q) => !q.trim()) ? <p className="pa-note cma-quips-note">Prázdne hlášky sa pri uložení odstránia.</p> : null}
        </div>
      </Card>
    </fieldset>
  );
  const character = (
    <fieldset disabled={locked}>
      <Card title="Postava">
        <div className="cma-form">
          <Field label="Meno" n={m.name.length} max={LIMITS.name}><input className="pa-input" maxLength={LIMITS.name} value={m.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Popis v zbierke" n={m.desc.length} max={LIMITS.desc}><textarea className="pa-input" rows={3} maxLength={LIMITS.desc} placeholder={templateOf(m.template).about} value={m.desc} onChange={(e) => set({ desc: e.target.value })} /></Field>
          <Field label="Nadpis oznamu" n={m.headline.length} max={LIMITS.headline}><input className="pa-input" maxLength={LIMITS.headline} placeholder={`${m.name || "Manažér"} ${templateOf(m.template).headline}`} value={m.headline} onChange={(e) => set({ headline: e.target.value })} /></Field>
          <Field label="Zadanie pre dizajn (hráči nevidia)" n={m.brief.length} max={LIMITS.brief}><textarea className="pa-input" rows={2} maxLength={LIMITS.brief} value={m.brief} onChange={(e) => set({ brief: e.target.value })} /></Field>
        </div>
      </Card>
    </fieldset>
  );
  return <>{locked ? <>{quips}<CloseLabel m={m} />{character}</> : <>{character}{quips}<CloseLabel m={m} /></>}</>;
}

function AutoQuip({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { el.style.height = "auto"; el.style.height = el.scrollHeight + 2 + "px"; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return <textarea ref={ref} className="pa-input cma-quip-input" rows={1} aria-label={label} placeholder="Napíš hlášku…" maxLength={LIMITS.quip} enterKeyHint="done" value={value}
    onChange={(e) => set(e.target.value.replace(/[\r\n]+/g, " ").slice(0, LIMITS.quip))}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
