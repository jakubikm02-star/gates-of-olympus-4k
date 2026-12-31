import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, Download, ExternalLink, Gamepad2, Gauge, Layers, Megaphone, MessageSquareText, History, Ticket, Upload } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { emptyConfig, sanitizeConfig, type GameConfig } from "@/lib/slot/game-config";
import { loadGameConfig, saveGameConfig } from "@/lib/slot/game-config-api";
import { loadContractTitles, saveContractTitles } from "@/lib/slot/job-titles";
import { contractCatalog } from "@/lib/slot/spend";
import { TICKET_KEYS, defaultTicketLabel, loadTicketNames, renameTicket, ticketLabel } from "@/lib/slot/ticket-names";
import assets from "virtual:park-public-assets";
import { ADMIN_DENIED, PREVIEW_BUILD } from "@/lib/slot/admin-rpc";
import { hasKey, rpc, setOnDenied, type Me } from "./api";
import { FLAGS, Game, Lines, ListEdit, News, Symbols } from "./Config";
import { Master, Sounds, changedCue, pct, useAudioTick } from "./Sounds";
import { Card, type Notify } from "./ui";
import { UserRoundCog } from "lucide-react";
import { Managers } from "./managers/Managers";
import { CloseLabelsProvider } from "./managers/CloseLabels";
import { native } from "./native";
import { refreshManifest, startLiveSync, useLiveDeck, type LiveDeck } from "./live-deck";
import { RefreshCw } from "lucide-react";
import "./admin.css";

a.setShippedSfx(assets.md5, assets.sizes);

const same = (x: unknown, y: unknown) => JSON.stringify(sanitizeConfig(x)) === JSON.stringify(sanitizeConfig(y));

const NAV = [
  { id: "home", name: "Prehľad", icon: Gauge },
  { id: "sounds", name: "Zvuky", icon: AudioLines },
  { id: "game", name: "Hra", icon: Gamepad2 },
  { id: "managers", name: "Manažéri", icon: UserRoundCog },
  { id: "symbols", name: "Symboly", icon: Layers },
  { id: "tickets", name: "Tikety", icon: Ticket },
  { id: "lines", name: "Hlášky", icon: MessageSquareText },
  { id: "news", name: "Oznamy", icon: Megaphone },
  { id: "account", name: "Záloha", icon: History },
] as const;
type Page = (typeof NAV)[number]["id"];

function Brand() {
  return <div className="pa-brand"><img src="/intro-emblem-3d.webp" alt="" /><div><b>PARKIZMUS</b><span>Admin ovládač</span></div></div>;
}

export function AdminApp() {
  const [me, setMe] = useState<Me>({ changed_at: null, audit: [] });
  const [denied, setDenied] = useState(!hasKey);
  const refresh = useCallback(async () => { setMe(await rpc<Me>("me")); }, []);
  useEffect(() => {
    setOnDenied(() => setDenied(true));
    if (hasKey) refresh().catch(() => {});
  }, [refresh]);
  return <div className="pa-root">{denied ? (
    <div className="pa-login"><div className="pa-card"><Brand /><h1>Prístup odmietnutý</h1><p className="pa-err" role="alert">{ADMIN_DENIED}</p>
      <button type="button" className="pa-btn gold big" onClick={() => location.reload()}>Skúsiť znova</button></div></div>
  ) : <Console me={me} refresh={refresh} />}</div>;
}

function Console({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  useAudioTick();
  const fromHash = () => (NAV.find((n) => "#" + n.id === location.hash)?.id ?? "home") as Page;
  const [page, setPage] = useState<Page>(fromHash);
  const [cfg, setCfg] = useState<GameConfig>(emptyConfig);
  const [saved, setSaved] = useState<GameConfig>(emptyConfig);
  const [rev, setRev] = useState(0);
  const [state, setState] = useState<"load" | "ok" | "down">("load");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null);
  const main = useRef<HTMLElement>(null);
  const notify: Notify = useCallback((t, ok = true) => setToast({ t, ok }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4200); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const f = () => { setPage(fromHash()); main.current?.scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => {
    void Promise.all([loadGameConfig(true), a.reloadAdminAudio()]).then(([r, fresh]) => {
      setCfg(r.config); setSaved(r.config); setRev(r.rev);
      setState(r.state === "ok" && fresh ? "ok" : "down");
    });
  }, []);
  const edit = useCallback((fn: (c: GameConfig) => void) => setCfg((c) => { const n = structuredClone(c); fn(n); return n; }), []);
  const cfgDirty = !same(cfg, saved);
  const dirty = cfgDirty || a.volumesDirty() || a.fadesDirty() || a.gainsDirty();
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [dirty]);
  const save = async () => {
    setBusy(true);
    let err: string | null = null;
    if (PREVIEW_BUILD) {
      err = a.gainsDirty() ? await a.saveGains() : null;
      setBusy(false);
      notify(err ?? "Náhľad: nič sa neuložilo na server.", !err);
      return;
    }
    if (a.volumesDirty()) err = await a.saveVolumes();
    if (!err && a.gainsDirty()) err = await a.saveGains();
    if (!err && a.fadesDirty()) { const r = await a.saveFades(); err = r.error ?? (r.localOnly ? "Strih a fade sa neuložili na server." : null); }
    if (!err && cfgDirty) { const r = await saveGameConfig(cfg, rev); err = r.error; if (!err) { const c = sanitizeConfig(cfg); setRev(r.rev); setSaved(c); setCfg(c); } }
    setBusy(false);
    notify(err ?? "Uložené pre všetkých hráčov.", !err);
  };
  const discard = () => { a.revertGains(); a.revertVolumes(); a.revertFades(); setCfg(saved); };
  const go = (p: Page) => { location.hash = p; };
  const title = NAV.find((n) => n.id === page)!.name;
  const live = useLiveDeck();
  useEffect(() => { startLiveSync(); }, []);
  const cp = { cfg, edit };
  return (
    <div className="pa-shell">
      <aside className="pa-side">
        <Brand />
        <nav aria-label="Sekcie">{NAV.map(({ id, name, icon: I }) => <a key={id} href={"#" + id} aria-current={page === id ? "page" : undefined}><I size={19} /><span>{name}</span></a>)}</nav>
        <a className="pa-side-f" href="https://parkizmus.vercel.app" target="_blank" rel="noreferrer"><ExternalLink size={16} />Otvoriť hru</a>
      </aside>
      <main ref={main} className="pa-main">
        <div className="pa-wrap">
          <header className="pa-top"><div><span className="pa-eyebrow">Parkizmus · ovládač</span><h1>{title}</h1></div>
            <span className={"pa-pill " + state}>{state === "ok" ? "Pripojené" : state === "load" ? "Načítavam" : "Bez spojenia"}</span></header>
          {PREVIEW_BUILD ? <p className="ps-warn">Náhľad Ovládača 1.3. Zmeny platia len tu, do hry sa nič nezapisuje a po zatvorení zmiznú.</p> : null}
          {state === "down" ? <p className="pa-err">Aktuálne nastavenia sa nepodarilo načítať, ukladanie je vypnuté. <button type="button" className="pa-link" onClick={() => location.reload()}>Skúsiť znova</button></p> : null}
          {page === "home" ? <Home cfg={cfg} go={go} live={live} /> : null}
          {page === "sounds" ? <><SyncBar /><Sounds notify={notify} /></> : null}
          {page === "game" ? <><SyncBar /><Game {...cp} /></> : null}
          {page === "managers" ? <CloseLabelsProvider value={cp}><Managers notify={notify} /></CloseLabelsProvider> : null}
          {page === "symbols" ? <><SyncBar /><Symbols {...cp} defaults={live.quips} /></> : null}
          {page === "tickets" ? <Tickets notify={notify} /> : null}
          {page === "lines" ? <Lines {...cp} /> : null}
          {page === "news" ? <News {...cp} /> : null}
          {page === "account" ? <Account me={me} refresh={refresh} notify={notify} cfg={cfg} load={setCfg} /> : null}
          <p className="pa-foot">Hlasitosť, fade, názvy, hlášky a oznamy dostanú hráči hneď pri spustení alebo do 5 minút počas hry. Pravidlá hry a zvukové súbory platia od ďalšieho spustenia.</p>
        </div>
        {dirty ? <div className="pa-save"><span><i />Neuložené zmeny</span><button type="button" className="pa-btn" disabled={busy} onClick={discard}>Zahodiť</button><button type="button" className="pa-btn gold" disabled={busy || state !== "ok"} onClick={() => void save()}>{busy ? "Ukladám…" : "Uložiť pre všetkých"}</button></div> : null}
      </main>
      {toast ? <div role="status" className={"pa-toast" + (toast.ok ? "" : " bad")}>{toast.t}</div> : null}
    </div>
  );
}

function Home({ cfg, go, live }: { cfg: GameConfig; go: (p: Page) => void; live: ReturnType<typeof useLiveDeck> }) {
  const stats: [string, string | number, Page][] = [
    ["Zvukov s ovládaním", live.catalog.length, "sounds"],
    ["Upravených zvukov", live.catalog.filter((c) => changedCue(c.id)).length, "sounds"],
    ["Vypnutých symbolov", cfg.hidden.length, "symbols"],
    ["Aktívnych oznamov", cfg.news.filter((n) => n.on).length, "news"],
  ];
  return (
    <>
      <div className="pa-stats">{stats.map(([l, v, p]) => <button type="button" key={l} className="pa-card" onClick={() => go(p)}><b>{v}</b><span>{l}</span></button>)}</div>
      <Master />
      <div className="pa-grid2">
        <Card title="Stav hry" action={<button type="button" className="pa-btn sm" onClick={() => go("game")}>Upraviť</button>}>
          {FLAGS.map((f) => <div className="pa-line" key={f.id}><b>{f.name}</b><span className={"pa-pill " + (cfg.flags[f.id] === false ? "down" : "ok")}>{cfg.flags[f.id] === false ? "Vypnuté" : "Zapnuté"}</span></div>)}
        </Card>
        <Card title="Rýchle akcie">
          <div className="pa-quick">{NAV.filter((n) => ["sounds", "managers", "symbols", "tickets", "news"].includes(n.id)).map(({ id, name, icon: I }) => <button type="button" key={id} onClick={() => go(id)}><I size={20} />{name}</button>)}</div>
        </Card>
      </div>
    </>
  );
}

const POTS: Record<string, [string, string]> = { ulica: ["Sivý", "#a7b0ba"], okres: ["Modrý", "#4aa3ff"], kraj: ["Fialový", "#b07cff"], stat: ["Zlatý", "#f0c419"] };

function Tickets({ notify }: { notify: Notify }) {
  const [rows, setRows] = useState(contractCatalog);
  const [base, setBase] = useState(contractCatalog);
  const [pots, setPots] = useState(() => Object.fromEntries(TICKET_KEYS.map((k) => [k, ticketLabel(k)])));
  const sync = () => { setRows(contractCatalog()); setBase(contractCatalog()); };
  useEffect(() => { void loadContractTitles(true).then(sync); void loadTicketNames(true).then(() => setPots(Object.fromEntries(TICKET_KEYS.map((k) => [k, ticketLabel(k)])))); }, []);
  const saveRow = async (id: string, t: string[] | null) => {
    const e = await saveContractTitles(id, t);
    notify(e ?? "Názvy kontraktu sú uložené.", !e);
    if (!e) { const fresh = contractCatalog(); setBase(fresh); setRows((r) => r.map((x) => (x.id === id ? fresh.find((f) => f.id === id)! : x))); }
  };
  return (
    <>
      <p className="pa-note">Tu sa každá položka ukladá samostatne a hneď.</p>
      <Card title="Názvy jackpotov" sub="Vlastný názov nahradí názvy podľa tieru. Predvolený názov vráti automatické pomenovanie.">
        <div className="pa-pots">{TICKET_KEYS.map((k) => (
          <form key={k} className="pa-field" onSubmit={(e) => { e.preventDefault(); void renameTicket(k, pots[k] ?? "").then((er) => { notify(er ?? "Názov jackpotu je uložený.", !er); setPots((p) => ({ ...p })); }); }}>
            <span style={{ color: POTS[k]![1] }}>{POTS[k]![0]}</span>
            <div className="pa-row-a"><input className="pa-input grow" maxLength={16} aria-label={POTS[k]![0] + " jackpot"} value={pots[k]} onChange={(e) => setPots({ ...pots, [k]: e.target.value })} />
              {pots[k] !== ticketLabel(k) ? <button className="pa-btn gold sm">Uložiť</button> : pots[k] !== defaultTicketLabel(k) ? <button type="button" className="pa-btn sm" onClick={() => setPots({ ...pots, [k]: defaultTicketLabel(k) })}>Auto</button> : null}</div>
          </form>))}</div>
      </Card>
      <div className="pa-grid2">{rows.map((r) => {
        const b = base.find((x) => x.id === r.id)!;
        const ch = r.titles.join("\n") !== b.titles.join("\n");
        return (
          <Card key={r.id} title={r.line}>
            <ListEdit label={r.line} max={6} len={28} items={r.titles} set={(t) => setRows(rows.map((x) => (x.id === r.id ? { ...x, titles: t } : x)))} />
            <div className="pa-row-a end">
              {b.titles.join("\n") !== b.defaults.join("\n") ? <button type="button" className="pa-btn sm" onClick={() => void saveRow(r.id, null)}>Pôvodné</button> : null}
              <button type="button" className="pa-btn gold sm" disabled={!ch} onClick={() => void saveRow(r.id, r.titles)}>Uložiť</button>
            </div>
          </Card>);
      })}</div>
    </>
  );
}

const ACTIONS: Record<string, string> = { mgr_put: "Uložený manažér", mgr_quips: "Upravené hlášky manažéra", mgr_prepare: "Pripravený manažér", mgr_on: "Zapnutý manažér", mgr_off: "Vypnutý manažér", mgr_draft: "Manažér vrátený do konceptu", mgr_drop: "Zmazaný manažér", mgr_art: "Dizajn manažéra", token: "Nový kľúč aplikácie", revoke: "Kľúč aplikácie zrušený", volume: "Hlasitosť", fade: "Strih a fade", sfx_put: "Nahraný zvuk", sfx_drop: "Odstránený zvuk", sfx_reset: "Zmazané vlastné zvuky", sfx_variant: "Pridaný zvuk", sfx_slot: "Úprava slotu", sfx_set: "Bonusový set", sfx_gain: "Hlasitosť setov a súborov", titles: "Názvy kontraktu", jackpot: "Názov jackpotu", config: "Nastavenia hry" };
const when = (s: string | null) => (s ? new Date(s).toLocaleString("sk-SK", { timeZone: "Europe/Bratislava", dateStyle: "medium", timeStyle: "short" }) : "—");

function Account({ me, refresh, notify, cfg, load }: { me: Me; refresh: () => Promise<void>; notify: Notify; cfg: GameConfig; load: (c: GameConfig) => void }) {
  useEffect(() => { refresh().catch(() => {}); }, [refresh]);
  const download = (name: string, text: string) => { if (native) return native.saveFile(name, name.endsWith(".json") ? "application/json" : "text/plain", text); const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); l.download = name; l.click(); URL.revokeObjectURL(l.href); };
  const exportAll = () => download("parkizmus-nastavenia.json", JSON.stringify({ v: 1, config: sanitizeConfig(cfg), master: a.getVolume(), cues: Object.fromEntries(a.cueKeys().map((k) => [k, { level: a.getCueLevel(k), ...a.getCueFade(k) }])) }, null, 1));
  const importAll = async (f: File) => {
    try {
      const d = JSON.parse(await f.text());
      if (d.v !== 1) throw new Error();
      load(sanitizeConfig(d.config));
      if (typeof d.master === "number") a.setVolume(d.master);
      for (const k of a.cueKeys()) { const c = d.cues?.[k]; if (c) { if (typeof c.level === "number") a.setCueLevel(k, c.level); a.setCueFade(k, { maxS: c.maxS, fadeMs: c.fadeMs }); } }
      notify("Záloha načítaná. Skontroluj ju a ulož.");
    } catch { notify("Toto nie je záloha nastavení.", false); }
  };
  return (
    <div className="pa-grid2">
      <Card title="Záloha nastavení" className="span2" sub={`Hlasitosti (celková ${pct(a.getVolume())} %) a nastavenia hry. Bez zvukových súborov.`}>
        <div className="pa-row-a wrap">
          <button type="button" className="pa-btn" onClick={exportAll}><Download size={15} />Stiahnuť</button>
          <label className="pa-btn"><Upload size={15} />Načítať<input hidden type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importAll(f); }} /></label>
        </div>
      </Card>
      <Card title="História zmien" className="span2" sub={`Kľúč aplikácie nastavený: ${when(me.changed_at)}`}>
        {me.audit.map((r) => <div className="pa-line" key={r.id}><div><b>{ACTIONS[r.action] ?? r.action}</b>{r.detail ? <span>{r.detail}</span> : null}</div><time>{when(r.at)}</time></div>)}
      </Card>
    </div>
  );
}

/** Stav živého syncu s hrou a ručná obnova. */
function SyncBar() {
  const live: LiveDeck = useLiveDeck();
  const when = live.checkedAt ? new Date(live.checkedAt).toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" }) : "";
  const text = live.source === "live" ? "Živo z hry · " + live.symbols.length + " symbolov" + (when ? " · " + when : "")
    : live.source === "cache" ? "Posledná uložená verzia z hry · " + live.symbols.length + " symbolov" + (live.error ? " · bez spojenia" : "")
    : "Pribalená verzia · " + live.symbols.length + " symbolov" + (live.error ? " · bez spojenia" : "");
  return (
    <div className={"pa-sync " + live.source} data-sync={live.source} role="status">
      <i />
      <span>{live.busy ? "Načítavam z hry…" : text}</span>
      <button type="button" className="pa-sync-b" disabled={live.busy} onClick={() => void refreshManifest(true)} aria-label="Obnoviť z hry"><RefreshCw size={15} className={live.busy ? "spin" : ""} />Obnoviť</button>
    </div>
  );
}
