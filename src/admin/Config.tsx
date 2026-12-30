import { useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { BONUS_MODES } from "@/lib/slot/bonus-mode";
import { imgFallback, useLiveDeck } from "./live-deck";
import { DROP_IDS, LIMITS, type FlagId, type GameConfig, type LineId, type NewsItem } from "@/lib/slot/game-config";
import { VEDUCKO_DONE, VEDUCKO_FAIL, VEDUCKO_GIFT, VEDUCKO_IDLE, VEDUCKO_SWAP } from "@/lib/slot/veducko";
import { VIANOCE_TO } from "@/lib/slot/vianoce";
import { Card, Reset, Slider, Toggle, fold } from "./ui";

export interface CfgProps { cfg: GameConfig; edit: (fn: (c: GameConfig) => void) => void }
const p100 = (v: number) => Math.round(v * 100);

export const FLAGS: { id: FlagId; name: string; sub: string }[] = [
  { id: "versus", name: "Versus", sub: "Vypnuté = tlačidlo Versus ukáže údržbu." },
  { id: "zlaty", name: "Zlatý bonus", sub: "Denná Zlatá SIM pre cashback bonus." },
  { id: "spektrum", name: "Chémia plechoviek", sub: "Farebné plechovky a ich reakcie." },
  { id: "vianoce", name: "Vianočné darčeky", sub: "Sezónna udalosť od 24. 12. 2026." },
];
const DROP_NAMES: Record<string, string> = { ticket: "Splnený tiket", kontrola: "Kontrola", koleso: "Koleso nešťastia", zbox: "Ž-BOX", zasah: "Zásah" };

export function Game({ cfg, edit }: CfgProps) {
  const { parts: DECK_PARTS, dropDefaults: DROP_DEFAULTS, dropRules: DROP_RULES, token: TOKEN } = useLiveDeck();
  const w = (id: string) => cfg.modes[id] ?? 1;
  const total = BONUS_MODES.reduce((s, m) => s + w(m.id), 0);
  return (
    <div className="pa-grid2">
      <Card title="Režimy a udalosti" sub="Vypínače pre všetkých hráčov.">
        {FLAGS.map((f) => (
          <div className="pa-line" key={f.id}>
            <div><b>{f.name}</b><span>{f.sub}</span></div>
            <Toggle on={cfg.flags[f.id] ?? true} label={f.name} set={(v) => edit((c) => { if (v) delete c.flags[f.id]; else c.flags[f.id] = false; })} />
          </div>
        ))}
        <div className="pa-line">
          <div><b>Koniec Vianoc</b><span>Posledný deň udalosti vrátane. Vianočné darčeky, žreby a advent končia najneskôr 29. 12. 2026 o polnoci.</span></div>
          <div className="pa-row-a"><Reset show={Boolean(cfg.vianoceTo)} onClick={() => edit((c) => { c.vianoceTo = ""; })} />
            <input className="pa-input" type="date" min="2026-12-25" max="2026-12-29" aria-label="Koniec Vianoc" value={cfg.vianoceTo || VIANOCE_TO} onChange={(e) => edit((c) => { c.vianoceTo = e.target.value === VIANOCE_TO ? "" : e.target.value; })} /></div>
        </div>
      </Card>
      <Card title="Cashback bonus" sub="Ako často sa ktorý režim vylosuje. 0 = vypnutý." action={<Reset show={Object.keys(cfg.modes).length > 0} onClick={() => edit((c) => { c.modes = {}; })} />}>
        {BONUS_MODES.map((m) => (
          <div className="pa-block" key={m.id}>
            <div className="pa-block-h"><b>{m.label} <small>{m.sub}</small></b><output>{total ? Math.round((w(m.id) / total) * 100) : 0} %</output></div>
            <Slider value={w(m.id)} max={LIMITS.weightMax} step={0.5} unit="×" label={"Váha " + m.label} set={(v) => { if (total - w(m.id) + v <= 0) return; edit((c) => { if (v === 1) delete c.modes[m.id]; else c.modes[m.id] = v; }); }} />
          </div>
        ))}
      </Card>
      <Card title="Dropy kontrabandu a predpisov" sub="Šanca pri každom drope. Bonusy manažérov sa pripočítavajú." className="span2" action={<Reset show={Object.keys(cfg.drops).length > 0} onClick={() => edit((c) => { c.drops = {}; })} />}>
        <div className="pa-drops">
          {DROP_IDS.map((id) => {
            const d = DROP_DEFAULTS[id] ?? { extraChance: 0, tokenChance: 0 };
            const part = DROP_RULES[id]?.part ?? null;
            const o = cfg.drops[id] ?? {};
            const set = (k: "extra" | "token", v: number, def: number) => edit((c) => {
              const n = { ...c.drops[id] };
              if (v === p100(def)) delete n[k]; else n[k] = v / 100;
              if (Object.keys(n).length) c.drops[id] = n; else delete c.drops[id];
            });
            return (
              <div className="pa-drop" key={id}>
                <div className="pa-drop-h"><img src={part ? DECK_PARTS[part]?.src : TOKEN.src} alt="" onError={imgFallback} /><div><b>{DROP_NAMES[id]}</b><span>{part ? DECK_PARTS[part]?.name : "Náhodný kontraband"}</span></div><Reset show={Boolean(cfg.drops[id])} onClick={() => edit((c) => { delete c.drops[id]; })} /></div>
                <label className="pa-lbl">Druhý kus navyše</label>
                <Slider value={p100(o.extra ?? d.extraChance)} label={DROP_NAMES[id] + " druhý kus"} set={(v) => set("extra", v, d.extraChance)} />
                <label className="pa-lbl">Predpis</label>
                <Slider value={p100(o.token ?? d.tokenChance)} label={DROP_NAMES[id] + " predpis"} set={(v) => set("token", v, d.tokenChance)} />
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

export function Symbols({ cfg, edit, defaults }: CfgProps & { defaults: Readonly<Record<string, string>> }) {
  const { symbols: DECK_SYMBOLS, tiers: DECK_TIERS } = useLiveDeck();
  const [q, setQ] = useState("");
  const [tier, setTier] = useState(-1);
  const tiers = DECK_TIERS.filter((t) => DECK_SYMBOLS.some((s) => s.tierIndex === t.index));
  const hidden = new Set(cfg.hidden);
  const list = DECK_SYMBOLS.filter((s) => (tier < 0 || s.tierIndex === tier) && (!q || fold(s.name).includes(fold(q)))).sort((x, y) => x.tierIndex - y.tierIndex || x.slot - y.slot);
  return (
    <>
      <p className="pa-note">Vypnutý symbol prestane padať z balíčkov. Kto ho už má, o nič nepríde. Slot, tier ani ID sa nemenia a v každom tieri musí ostať aspoň jeden.</p>
      <div className="pa-tools">
        <label className="pa-search"><Search size={17} /><input placeholder="Hľadať symbol" aria-label="Hľadať symbol" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <select className="pa-select" aria-label="Tier" value={tier} onChange={(e) => setTier(Number(e.target.value))}>
          <option value={-1}>Všetky tiery</option>
          {tiers.map((t) => <option key={t.index} value={t.index}>{t.name}</option>)}
        </select>
      </div>
      <div className="pa-syms">
        {list.map((s) => {
          const t = DECK_TIERS[s.tierIndex] ?? { name: "Tier " + (s.tierIndex + 1), color: "#8d939b" };
          const on = !hidden.has(s.id);
          const last = on && !DECK_SYMBOLS.some((o) => o.id !== s.id && o.tierIndex === s.tierIndex && !hidden.has(o.id));
          return (
            <div className={"pa-sym" + (on ? "" : " off")} key={s.id} style={{ ["--t" as string]: t.color }}>
              <div className="pa-sym-h">
                <img src={s.src} alt="" loading="lazy" onError={imgFallback} />
                <div><b>{s.name}</b><span>{t.name} · S{s.slot}</span></div>
                <div title={last ? "Posledný symbol v tieri" : undefined} style={last ? { opacity: 0.45 } : undefined}>
                  <Toggle on={on} label={s.name + " padá z balíčkov"} set={(v) => { if (last) return; edit((c) => { c.hidden = v ? c.hidden.filter((x) => x !== s.id) : [...c.hidden, s.id]; }); }} />
                </div>
              </div>
              <div className="pa-row-a">
                <input className="pa-input grow" maxLength={LIMITS.quipLen} aria-label={"Hláška: " + s.name} placeholder={defaults[s.id] || "Hláška symbolu"} value={cfg.quips[s.id] ?? defaults[s.id] ?? ""}
                  onChange={(e) => edit((c) => { const v = e.target.value; if (!v.trim() || v === defaults[s.id]) delete c.quips[s.id]; else c.quips[s.id] = v; })} />
                <Reset show={Boolean(cfg.quips[s.id])} onClick={() => edit((c) => { delete c.quips[s.id]; })} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function ListEdit({ items, set, max, len, label }: { items: string[]; set: (v: string[]) => void; max: number; len: number; label: string }) {
  return (
    <div className="pa-list">
      {items.map((it, i) => (
        <div className="pa-row-a" key={i}>
          <input className="pa-input grow" value={it} maxLength={len} aria-label={`${label} ${i + 1}`} onChange={(e) => set(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" className="pa-icon" disabled={items.length < 2} aria-label="Odstrániť" onClick={() => set(items.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>
      ))}
      <button type="button" className="pa-btn ghost" disabled={items.length >= max} onClick={() => set([...items, ""])}><Plus size={15} />Pridať <small>{items.length}/{max}</small></button>
    </div>
  );
}

const POOLS: [LineId, string, readonly string[]][] = [["swap", "Výmena tiketu", VEDUCKO_SWAP], ["gift", "Tiket navyše", VEDUCKO_GIFT], ["done", "Splnený tiket", VEDUCKO_DONE], ["fail", "Nesplnený tiket", VEDUCKO_FAIL], ["idle", "Úvodná správa", VEDUCKO_IDLE]];

export function Lines({ cfg, edit }: CfgProps) {
  const [tab, setTab] = useState<LineId>("swap");
  const [, name, def] = POOLS.find((p) => p[0] === tab)!;
  return (
    <Card title="Správy od Vedúcka" sub="{nick} sa nahradí menom hráča." action={<Reset show={Boolean(cfg.lines[tab])} onClick={() => edit((c) => { delete c.lines[tab]; })} />}>
      <div className="pa-chips">{POOLS.map(([id, n, d]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{n} <small>{(cfg.lines[id] ?? d).length}</small></button>)}</div>
      <ListEdit label={name} max={LIMITS.lines} len={LIMITS.lineLen} items={cfg.lines[tab] ?? [...def]} set={(v) => edit((c) => { c.lines[tab] = v; })} />
    </Card>
  );
}

export function News({ cfg, edit }: CfgProps) {
  const add = () => edit((c) => { c.news.unshift({ id: "n" + Date.now().toString(36), title: "", text: "", from: "", to: "", on: true }); });
  const upd = (id: string, p: Partial<NewsItem>) => edit((c) => { c.news = c.news.map((n) => (n.id === id ? { ...n, ...p } : n)); });
  return (
    <>
      <div className="pa-tools"><p className="pa-note grow">Oznam sa hráčovi ukáže hore na obrazovke. Keď ho zavrie, znova sa ukáže až po úprave textu.</p>
        <button type="button" className="pa-btn gold" disabled={cfg.news.length >= LIMITS.news} onClick={add}><Plus size={16} />Nový oznam</button></div>
      {!cfg.news.length ? <div className="pa-empty"><p>Zatiaľ žiadne oznamy.</p></div> : null}
      <div className="pa-grid2">
        {cfg.news.map((n) => (
          <Card key={n.id} className="pa-news">
            <div className="pa-row-a"><input className="pa-input grow" placeholder="Nadpis" aria-label="Nadpis" maxLength={LIMITS.newsTitle} value={n.title} onChange={(e) => upd(n.id, { title: e.target.value })} />
              <Toggle on={n.on} label="Oznam zapnutý" set={(v) => upd(n.id, { on: v })} />
              <button type="button" className="pa-icon" aria-label="Zmazať oznam" onClick={() => edit((c) => { c.news = c.news.filter((x) => x.id !== n.id); })}><Trash2 size={16} /></button></div>
            <textarea className="pa-input" rows={3} placeholder="Text oznamu" aria-label="Text oznamu" maxLength={LIMITS.newsText} value={n.text} onChange={(e) => upd(n.id, { text: e.target.value })} />
            <div className="pa-row-a wrap">
              <label className="pa-field"><span>Od</span><input className="pa-input" type="date" value={n.from} onChange={(e) => upd(n.id, { from: e.target.value })} /></label>
              <label className="pa-field"><span>Do</span><input className="pa-input" type="date" value={n.to} onChange={(e) => upd(n.id, { to: e.target.value })} /></label>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
