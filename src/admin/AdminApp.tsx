import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AudioLines, Copy, Download, ExternalLink, Gamepad2, Gauge, KeyRound, Layers, LogOut, Megaphone, MessageSquareText, ShieldCheck, Ticket, Upload } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { QUIP_DEFAULTS } from "@/lib/slot/deck";
import { emptyConfig, sanitizeConfig, type GameConfig } from "@/lib/slot/game-config";
import { loadGameConfig, saveGameConfig } from "@/lib/slot/game-config-api";
import { loadContractTitles, saveContractTitles } from "@/lib/slot/job-titles";
import { contractCatalog } from "@/lib/slot/spend";
import { TICKET_KEYS, defaultTicketLabel, loadTicketNames, renameTicket, ticketLabel } from "@/lib/slot/ticket-names";
import assets from "virtual:park-public-assets";
import { AUTH_ERRORS, DEMO, keepToken, rpc, setOnExpired, storedToken, type Me } from "./api";
import { CATALOG } from "./catalog";
import { FLAGS, Game, Lines, ListEdit, News, Symbols } from "./Config";
import { Master, Sounds, changedCue, pct, useAudioTick } from "./Sounds";
import { Card, Danger, Modal, type Notify } from "./ui";
import "./admin.css";

a.setShippedSfx(assets.md5, assets.sizes);

type AuthRes = { token?: string; error?: string };
const msg = (e: unknown) => (e instanceof Error ? e.message : "Niečo sa pokazilo.");
const same = (x: unknown, y: unknown) => JSON.stringify(sanitizeConfig(x)) === JSON.stringify(sanitizeConfig(y));

const NAV = [
  { id: "home", name: "Prehľad", icon: Gauge },
  { id: "sounds", name: "Zvuky", icon: AudioLines },
  { id: "game", name: "Hra", icon: Gamepad2 },
  { id: "symbols", name: "Symboly", icon: Layers },
  { id: "tickets", name: "Tikety", icon: Ticket },
  { id: "lines", name: "Hlášky", icon: MessageSquareText },
  { id: "news", name: "Oznamy", icon: Megaphone },
  { id: "account", name: "Prístup", icon: ShieldCheck },
] as const;
type Page = (typeof NAV)[number]["id"];

function Brand() {
  return <div className="pa-brand"><img src="/intro-emblem-3d.webp" alt="" /><div><b>PARKIZMUS</b><span>Admin ovládač</span></div></div>;
}

export function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [boot, setBoot] = useState(true);
  const refresh = useCallback(async () => { setMe(await rpc<Me>("me")); }, []);
  useEffect(() => {
    setOnExpired(() => setMe(null));
    const t = storedToken();
    if (!t) { setBoot(false); return; }
    keepToken(t);
    refresh().catch(() => {}).finally(() => setBoot(false));
  }, [refresh]);
  return <div className="pa-root">{boot ? <div className="pa-center"><i className="pa-spin" /></div> : me ? <Console me={me} refresh={refresh} out={() => setMe(null)} /> : <Login done={refresh} />}</div>;
}

function Login({ done }: { done: () => Promise<void> }) {
  const [mode, setMode] = useState<"in" | "rec">("in");
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState(""), [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (mode === "rec" && pw !== pw2) return setErr("Heslá sa nezhodujú.");
    setBusy(true);
    try {
      const r = mode === "in" ? await rpc<AuthRes>("login", { p_password: pw }, false) : await rpc<AuthRes>("recover", { p_code: code, p_password: pw }, false);
      if (r.token) { keepToken(r.token, remember); await done(); return; }
      if (r.error === "setup") { setMode("rec"); setPw(""); }
      setErr(mode === "rec" && r.error === "bad" ? "Kód je nesprávny, použitý alebo vypršal." : AUTH_ERRORS[r.error ?? ""] ?? "Prihlásenie zlyhalo.");
    } catch (x) { setErr(msg(x)); }
    setBusy(false);
  };
  return (
    <div className="pa-login">
      <form className="pa-card" onSubmit={submit}>
        <Brand />
        <h1>{mode === "in" ? "Prihlásenie" : "Nové heslo"}</h1>
        {mode === "rec" ? <>
          <p className="pa-note">Zadaj jeden zo záložných kódov alebo jednorazový kód od správcu databázy.</p>
          <label className="pa-field"><span>Kód</span><input className="pa-input mono" required autoComplete="one-time-code" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        </> : null}
        <input hidden readOnly autoComplete="username" value="parkizmus-admin" />
        <label className="pa-field"><span>{mode === "in" ? "Heslo" : "Nové heslo (aspoň 10 znakov)"}</span><input className="pa-input" type="password" required minLength={mode === "rec" ? 10 : 1} maxLength={72} autoComplete={mode === "in" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {mode === "rec" ? <label className="pa-field"><span>Heslo znova</span><input className="pa-input" type="password" required autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label> : null}
        <label className="pa-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Zostať prihlásený 14 dní</label>
        {err ? <p className="pa-err" role="alert">{err}</p> : null}
        <button className="pa-btn gold big" disabled={busy}><KeyRound size={17} />{busy ? "Overujem…" : mode === "in" ? "Vstúpiť" : "Nastaviť heslo"}</button>
        <button type="button" className="pa-link" onClick={() => { setMode(mode === "in" ? "rec" : "in"); setErr(""); setPw(""); setPw2(""); }}>{mode === "in" ? "Zabudnuté heslo alebo prvé prihlásenie" : "Späť na prihlásenie"}</button>
        {mode === "rec" ? <details className="pa-help"><summary>Nemám žiadny kód</summary><p>Prihlás sa do Supabase (Google alebo GitHub), otvor SQL Editor projektu Parkizmus a spusti:</p><code>select park_admin.issue_setup_code();</code><p>Dostaneš jednorazový kód platný 24 hodín.</p></details> : null}
      </form>
    </div>
  );
}

function Console({ me, refresh, out }: { me: Me; refresh: () => Promise<void>; out: () => void }) {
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
      setState(DEMO || (r.state === "ok" && fresh) ? "ok" : "down");
    });
  }, []);
  const edit = useCallback((fn: (c: GameConfig) => void) => setCfg((c) => { const n = structuredClone(c); fn(n); return n; }), []);
  const cfgDirty = !same(cfg, saved);
  const dirty = cfgDirty || a.volumesDirty() || a.fadesDirty();
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [dirty]);
  const save = async () => {
    setBusy(true);
    let err: string | null = null;
    if (a.volumesDirty()) err = await a.saveVolumes();
    if (!err && a.fadesDirty()) { const r = await a.saveFades(); err = r.error ?? (r.localOnly ? "Strih a fade sa neuložili na server." : null); }
    if (!err && cfgDirty) { const r = await saveGameConfig(cfg, rev); err = r.error; if (!err) { const c = sanitizeConfig(cfg); setRev(r.rev); setSaved(c); setCfg(c); } }
    setBusy(false);
    notify(err ?? "Uložené pre všetkých hráčov.", !err);
  };
  const discard = () => { a.revertVolumes(); a.revertFades(); setCfg(saved); };
  const go = (p: Page) => { location.hash = p; };
  const title = NAV.find((n) => n.id === page)!.name;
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
            <span className={"pa-pill " + state}>{DEMO ? "Náhľad" : state === "ok" ? "Pripojené" : state === "load" ? "Načítavam" : "Bez spojenia"}</span></header>
          {state === "down" ? <p className="pa-err">Aktuálne nastavenia sa nepodarilo načítať, ukladanie je vypnuté. Obnov stránku.</p> : null}
          {page === "home" ? <Home cfg={cfg} me={me} go={go} /> : null}
          {page === "sounds" ? <Sounds notify={notify} /> : null}
          {page === "game" ? <Game {...cp} /> : null}
          {page === "symbols" ? <Symbols {...cp} defaults={QUIP_DEFAULTS} /> : null}
          {page === "tickets" ? <Tickets notify={notify} /> : null}
          {page === "lines" ? <Lines {...cp} /> : null}
          {page === "news" ? <News {...cp} /> : null}
          {page === "account" ? <Account me={me} refresh={refresh} out={out} notify={notify} cfg={cfg} load={setCfg} /> : null}
          <p className="pa-foot">Hráči dostanú zmeny pri ďalšom spustení: nastavenia hry do 30 minút, zvuky a názvy do 6 hodín.</p>
        </div>
        {dirty ? <div className="pa-save"><span><i />Neuložené zmeny</span><button type="button" className="pa-btn" disabled={busy} onClick={discard}>Zahodiť</button><button type="button" className="pa-btn gold" disabled={busy || state !== "ok"} onClick={() => void save()}>{busy ? "Ukladám…" : "Uložiť pre všetkých"}</button></div> : null}
      </main>
      {toast ? <div role="status" className={"pa-toast" + (toast.ok ? "" : " bad")}>{toast.t}</div> : null}
    </div>
  );
}

function Home({ cfg, me, go }: { cfg: GameConfig; me: Me; go: (p: Page) => void }) {
  const stats: [string, string | number, Page][] = [
    ["Zvukov s ovládaním", CATALOG.length, "sounds"],
    ["Upravených zvukov", CATALOG.filter((c) => changedCue(c.id)).length, "sounds"],
    ["Vypnutých symbolov", cfg.hidden.length, "symbols"],
    ["Aktívnych oznamov", cfg.news.filter((n) => n.on).length, "news"],
  ];
  return (
    <>
      {me.codes < 3 ? <button type="button" className="pa-warn" onClick={() => go("account")}><ShieldCheck size={20} /><span><b>{me.codes ? `Ostávajú len ${me.codes} záložné kódy` : "Nemáš záložné kódy"}</b> Vytvor si ich, aby si sa dostal dnu aj po zabudnutí hesla.</span></button> : null}
      <div className="pa-stats">{stats.map(([l, v, p]) => <button type="button" key={l} className="pa-card" onClick={() => go(p)}><b>{v}</b><span>{l}</span></button>)}</div>
      <Master />
      <div className="pa-grid2">
        <Card title="Stav hry" action={<button type="button" className="pa-btn sm" onClick={() => go("game")}>Upraviť</button>}>
          {FLAGS.map((f) => <div className="pa-line" key={f.id}><b>{f.name}</b><span className={"pa-pill " + (cfg.flags[f.id] === false ? "down" : "ok")}>{cfg.flags[f.id] === false ? "Vypnuté" : "Zapnuté"}</span></div>)}
        </Card>
        <Card title="Rýchle akcie">
          <div className="pa-quick">{NAV.filter((n) => ["sounds", "symbols", "tickets", "news"].includes(n.id)).map(({ id, name, icon: I }) => <button type="button" key={id} onClick={() => go(id)}><I size={20} />{name}</button>)}</div>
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

const ACTIONS: Record<string, string> = { login: "Prihlásenie", recover: "Obnova prístupu", setup_code: "Vydaný jednorazový kód", password: "Zmena hesla", codes: "Nové záložné kódy", volume: "Hlasitosť", fade: "Strih a fade", sfx_put: "Nahraný zvuk", sfx_drop: "Odstránený zvuk", sfx_reset: "Zmazané vlastné zvuky", titles: "Názvy kontraktu", jackpot: "Názov jackpotu", config: "Nastavenia hry" };
const when = (s: string | null) => (s ? new Date(s).toLocaleString("sk-SK", { timeZone: "Europe/Bratislava", dateStyle: "medium", timeStyle: "short" }) : "—");

function Account({ me, refresh, out, notify, cfg, load }: { me: Me; refresh: () => Promise<void>; out: () => void; notify: Notify; cfg: GameConfig; load: (c: GameConfig) => void }) {
  const [o, setO] = useState(""), [n, setN] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => { refresh().catch(() => {}); }, [refresh]);
  const run = (p: Promise<unknown>) => p.catch((e) => notify(msg(e), false));
  const download = (name: string, text: string) => { const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); l.download = name; l.click(); URL.revokeObjectURL(l.href); };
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
      <Card title="Záložné kódy" sub={`Nepoužité: ${me.codes}. Každý kód raz nastaví nové heslo.`}>
        <Danger confirm="Staré kódy prestanú platiť. Pokračovať?" run={() => void run(rpc<string[]>("new_codes").then((c) => { setCodes(c); return refresh(); }))}>Vytvoriť nové kódy</Danger>
      </Card>
      <Card title="Zariadenia" sub={`Prihlásené zariadenia: ${me.sessions}`}>
        <div className="pa-row-a wrap">
          <button type="button" className="pa-btn" onClick={() => void run(rpc("logout", { p_all: false }).finally(() => { keepToken(""); out(); }))}><LogOut size={15} />Odhlásiť</button>
          <Danger confirm="Naozaj odhlásiť všade?" run={() => void run(rpc("logout", { p_all: true }).then(() => { keepToken(""); out(); }))}>Odhlásiť všade</Danger>
        </div>
      </Card>
      <Card title="Zmena hesla" sub={`Naposledy zmenené: ${when(me.changed_at)}`}>
        <form className="pa-form" onSubmit={(e) => { e.preventDefault(); void run(rpc<AuthRes>("change_password", { p_old: o, p_new: n }).then((r) => { if (!r.token) return notify(AUTH_ERRORS[r.error ?? ""] ?? "Zmena zlyhala.", false); keepToken(r.token); setO(""); setN(""); notify("Heslo je zmenené."); return refresh(); })); }}>
          <input className="pa-input" type="password" required placeholder="Súčasné heslo" aria-label="Súčasné heslo" autoComplete="current-password" value={o} onChange={(e) => setO(e.target.value)} />
          <input className="pa-input" type="password" required minLength={10} maxLength={72} placeholder="Nové heslo (aspoň 10 znakov)" aria-label="Nové heslo" autoComplete="new-password" value={n} onChange={(e) => setN(e.target.value)} />
          <button className="pa-btn gold">Zmeniť heslo</button>
        </form>
      </Card>
      <Card title="Záloha nastavení" sub={`Hlasitosti (celková ${pct(a.getVolume())} %) a nastavenia hry. Bez zvukových súborov.`}>
        <div className="pa-row-a wrap">
          <button type="button" className="pa-btn" onClick={exportAll}><Download size={15} />Stiahnuť</button>
          <label className="pa-btn"><Upload size={15} />Načítať<input hidden type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importAll(f); }} /></label>
        </div>
      </Card>
      <Card title="História zmien" className="span2">
        {me.audit.map((r) => <div className="pa-line" key={r.id}><div><b>{ACTIONS[r.action] ?? r.action}</b>{r.detail ? <span>{r.detail}</span> : null}</div><time>{when(r.at)}</time></div>)}
      </Card>
      {codes ? <Modal title="Ulož si záložné kódy" close={() => setCodes(null)}>
        <p className="pa-note">Zobrazia sa iba teraz. Ulož si ich do správcu hesiel.</p>
        <div className="pa-codes">{codes.map((c) => <code key={c}>{c}</code>)}</div>
        <div className="pa-row-a wrap"><button type="button" className="pa-btn" onClick={() => void run(navigator.clipboard.writeText(codes.join("\n")).then(() => notify("Skopírované.")))}><Copy size={15} />Kopírovať</button><button type="button" className="pa-btn gold" onClick={() => download("parkizmus-zalozne-kody.txt", codes.join("\n"))}><Download size={15} />Stiahnuť</button></div>
      </Modal> : null}
    </div>
  );
}
