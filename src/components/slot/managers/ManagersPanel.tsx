/**
 * MANAŽÉRI: obrazovka zbierky (ULT-150). Samostatný komponent, nikam v hre zatiaľ nie je zapojený.
 * 15 manažérov × 9 tierov, rola, vlastnené/zamknuté, text trvalého bonusu.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Lock, ArrowDownWideNarrow, ArrowUpWideNarrow, Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { albumManagers, readAlbumPrefs, saveAlbumPrefs, type AlbumPrefs, type AlbumSort } from "./album";
import { managerVersionPower, type ManagerCharacterId } from "@/lib/slot/managers";
import { useBackStep } from "@/lib/slot/back-step";
import {
  ACTIVE_MAX,
  ACTIVE_RULES_SOURCE,
  activeCharacters,
  formatRemaining,
  remainingMs,
  requestSwap,
  settleSwap,
  stateFromOwnedKeys,
  type ActiveState,
} from "./active";
import {
  LOCAL_MANAGERS,
  MANAGER_ROLES,
  MANAGER_TIERS,
  managerArtPath,
  managerKey,
  type ManagerDef,
  type ManagerRole,
  type ManagerRoleId,
  type ManagerTier,
} from "./catalog";
import "../managers.css";
import "../managers-compact.css";
import "../managers-detail.css";
import { OwnedCountBadge, OwnedCountDetail } from "../OwnedCounts";
import { duplicatesText, piecesText, sumCounts, versionCounts } from "@/lib/slot/owned-counts";
import {
  RANK_NAMES,
  applyManagerDismantle,
  applyManagerUpgrade,
  canUpgradeManager,
  formatManagerOffer,
  managerBonusText,
  managerRankOf,
  pendingDuplicates,
  previewManagersState,
  type ManagerContrabandOffer,
  rulesReady,
  simulateManagerTrigger,
  versionId as rulesVersionId,
  type ManagersState,
} from "./rulesBridge";
import { loadManagers, saveManagers, settleManagerSwap } from "@/lib/slot/managers";
import { useSyncExternalStore } from "react";
import { customArt, customOf, customRegistryVersion, onCustomRegistry } from "@/lib/slot/custom-managers";

/* ── Pravidlá: ak src/lib/slot/managers.ts existuje a exportuje katalóg, použije sa ── */
const rulesModules = import.meta.glob<Record<string, unknown>>("../../../lib/slot/managers.ts", { eager: true });

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null;

function pickArray(mod: Raw, keys: string[]): unknown[] | null {
  for (const k of keys) {
    const v = mod[k];
    if (Array.isArray(v) && v.length) return v;
  }
  return null;
}

function normRole(v: unknown): ManagerRoleId | null {
  if (typeof v !== "string") return null;
  const s = v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
  if (s.startsWith("peniaz") || s === "money" || s === "cash") return "peniaze";
  if (s.startsWith("kontra")) return "kontraband";
  if (s.startsWith("pro") || s.includes("zber")) return "pro";
  if (s.startsWith("tiket")) return "tikety";
  if (s.startsWith("bonus")) return "bonusy";
  if (s.startsWith("versus") || s === "duel") return "versus";
  if (s.startsWith("zasah")) return "zasah";
  return null;
}

const ROLE_BONUS_TEXT: Record<ManagerRoleId, string> = {
  peniaze: "k peňažným výhram",
  kontraband: "ku kontrabandu",
  pro: "k zberu PRO výhier na symboly, ktoré postupujú na PRO",
  tikety: "k tiketom",
  bonusy: "k bonusovým hrám",
  versus: "vo Versus",
  zasah: "v ZÁSAHU",
};

function adaptRules(): { list: ManagerDef[]; source: "rules" | "local" } {
  const mod = Object.values(rulesModules)[0];
  const chars = mod?.MANAGER_CHARACTERS;
  const bonusFn = mod?.managerVersionBonus;
  if (!mod || !Array.isArray(chars) || chars.length < LOCAL_MANAGERS.length) return { list: [...LOCAL_MANAGERS], source: "local" };
  const byId = new Map(LOCAL_MANAGERS.map((m) => [m.id, m]));
  const out: ManagerDef[] = [];
  for (const item of chars) {
    if (!isObj(item) || typeof item.id !== "string") continue;
    const base = byId.get(item.id);
    const role = normRole(item.role) ?? base?.role;
    if (!role) continue;
    const textFn = mod?.managerBonusText;
    const bonus = (t: number): string => {
      if (typeof textFn === "function") {
        const v = (textFn as (id: string, tierIndex: number, rank?: number) => unknown)(String(item.id), t - 1, 0);
        if (typeof v === "string" && v) return v;
      }
      if (typeof bonusFn === "function") {
        const v = (bonusFn as (tierIndex: number) => unknown)(t - 1);
        if (typeof v === "number" && Number.isFinite(v)) {
          const pctText = (Math.round(v * 1000) / 10).toLocaleString("sk-SK");
          return `+${pctText} % ${ROLE_BONUS_TEXT[role]}`;
        }
      }
      return base ? base.bonus(t) : "";
    };
    out.push({
      id: item.id,
      name: typeof item.name === "string" ? item.name : (base?.name ?? item.id),
      role,
      fallbackArt: typeof item.sourceArt === "string" ? item.sourceArt : (base?.fallbackArt ?? ""),
      trait: base?.trait ?? (typeof item.trait === "string" ? item.trait : ""),
      bonus,
    });
  }
  if (out.length < LOCAL_MANAGERS.length) return { list: [...LOCAL_MANAGERS], source: "local" };
  return { list: out, source: "rules" };
}

export interface ManagerSimulateEvent {
  hit: boolean;
  character: string;
  role: string;
  tier: number;
}

export interface ManagersPanelProps {
  /** Kľúče vlastnených verzií "<id>-t<n>" alebo id z pravidiel "mgr-<id>-t<n>". Bez zadania sa ukáže ukážkový stav náhľadu. */
  owned?: Iterable<string>;
  onClose?: () => void;
  /** Predvybraný manažér. */
  initialId?: string;
  /** Aktívne postavy, najviac 2. Bez zadania platí ukážka náhľadu. */
  initialActive?: string[];
  /** Simulácia zásahu v náhľade: hit = manažér zabral, role = oblasť hry, ktorú ovplyvnil. */
  onSimulate?: (ev: ManagerSimulateEvent) => void;
  /** Rozbehnutá výmena pre náhľad. */
  initialPending?: { from: string; to: string; startedAt: number } | null;
  /** Živá zbierka: číta a ukladá parkizmus.managers.v1, bez ukážkového vlastníctva. */
  live?: boolean;
  /** Rozobratie duplikátu v živej hre: ponuka kontrabandu ide do Zostavy. */
  onOffer?: (offer: ManagerContrabandOffer) => void;
}

/** Ukážkový stav pre náhľad: rôzne počty vlastnených tierov, aby boli vidieť oba stavy. */
export const PREVIEW_OWNED: readonly string[] = [
  "inkasak-t1", "inkasak-t2", "inkasak-t3", "inkasak-t4",
  "neplatic-t1", "neplatic-t2",
  "myto-t1",
  "zlodej-t1", "zlodej-t2", "zlodej-t3", "zlodej-t4", "zlodej-t5", "zlodej-t6",
  "ozran-t1", "ozran-t2", "ozran-t3",
  "krovinorez-t1", "krovinorez-t2", "krovinorez-t3", "krovinorez-t4", "krovinorez-t5",
  "pokutomat-t1", "pokutomat-t2", "pokutomat-t3", "pokutomat-t4", "pokutomat-t5", "pokutomat-t6", "pokutomat-t7", "pokutomat-t8", "pokutomat-t9",
  "kurier-t1",
  "uradnicka-t1", "uradnicka-t2", "uradnicka-t3", "uradnicka-t4",
  "demon-t1", "demon-t2",
  "prednosta-t1", "prednosta-t2", "prednosta-t3", "prednosta-t4", "prednosta-t5", "prednosta-t6", "prednosta-t7",
  "motorka-t1", "motorka-t2", "motorka-t3",
  "anjel-t1", "anjel-t2", "anjel-t3", "anjel-t4", "anjel-t5", "anjel-t6", "anjel-t7", "anjel-t8",
];

function ManagerImage({ m, tier, className, locked, where = "card", onRatio }: { m: ManagerDef; tier: number; className?: string; locked?: boolean; where?: "card" | "portrait" | "face"; onRatio?: (ratio: number) => void }) {
  const primary = customArt(m.id, tier - 1, where) || managerArtPath(m.id, tier);
  const [src, setSrc] = useState(primary);
  useEffect(() => setSrc(primary), [primary]);
  return (
    <img
      className={className}
      src={src}
      alt={`${m.name}, ${MANAGER_TIERS[tier - 1]?.name ?? ""}`}
      draggable={false}
      ref={(el) => {
        if (el && onRatio && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) onRatio(el.naturalWidth / el.naturalHeight);
      }}
      onLoad={(e) => {
        const el = e.currentTarget;
        if (onRatio && el.naturalWidth > 0 && el.naturalHeight > 0) onRatio(el.naturalWidth / el.naturalHeight);
      }}
      data-fallback={src !== primary ? "1" : undefined}
      data-locked={locked ? "1" : undefined}
      onError={() => {
        if (src !== m.fallbackArt && m.fallbackArt) setSrc(m.fallbackArt);
      }}
    />
  );
}

function ManagerHeroArt({ m, tier, locked }: { m: ManagerDef; tier: number; locked: boolean }) {
  const [ratio, setRatio] = useState(1);
  return (
    <div
      className="mgr-hero-art"
      data-locked={locked ? "1" : "0"}
      data-wide={ratio > 1.15 ? "1" : "0"}
      style={{ "--art-ratio": ratio, "--art-factor": Math.sqrt(ratio) } as CSSProperties}
    >
      <ManagerImage m={m} tier={tier} locked={locked} where="portrait" onRatio={setRatio} />
    </div>
  );
}

const ALBUM_CATEGORIES = MANAGER_ROLES.map((r) => r.id);
const SORT_LABELS: Record<AlbumSort, string> = {
  default: "Predvolené poradie",
  strong: "Od najsilnejších",
  weak: "Od najslabších",
};
const SORT_SHORT: Record<AlbumSort, string> = {
  default: "Zoradiť",
  strong: "Najsilnejší",
  weak: "Najslabší",
};

const roleOf = (id: ManagerRoleId): ManagerRole => MANAGER_ROLES.find((r) => r.id === id) ?? MANAGER_ROLES[0]!;
const tierOf = (n: number): ManagerTier => MANAGER_TIERS[n - 1] ?? MANAGER_TIERS[0]!;

/** Ukážka náhľadu: dvaja aktívni a výmena, ktorá čaká. */
const PREVIEW_ACTIVE = ["inkasak", "pokutomat"];

export function ManagersPanel({ owned, onClose, initialId, initialActive, initialPending, onSimulate, live = false, onOffer }: ManagersPanelProps) {
  const customRev = useSyncExternalStore(onCustomRegistry, customRegistryVersion, () => 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { list, source } = useMemo(adaptRules, [customRev]);
  const [prefs, setPrefs] = useState<AlbumPrefs<ManagerRoleId>>(() => readAlbumPrefs(ALBUM_CATEGORIES));
  const filter = prefs.category;
  type Popup = "category" | "sort" | "info";
  const [popup, setPopup] = useState<Popup | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const popupId = (k: Popup) => uid + "-" + k;

  const updatePrefs = (patch: Partial<AlbumPrefs<ManagerRoleId>>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveAlbumPrefs(next);
    if (gridRef.current) gridRef.current.scrollTop = 0;
  };
  const focusTrigger = useCallback((k: Popup) => {
    rootRef.current?.querySelectorAll<HTMLElement>("[data-mgr-trigger]").forEach((t) => {
      if (t.dataset.mgrTrigger === k) t.focus();
    });
  }, []);
  const togglePopup = (k: Popup) => setPopup((p) => (p === k ? null : k));
  const closePopup = () => {
    if (popup) focusTrigger(popup);
    setPopup(null);
  };

  useEffect(() => {
    if (!popup) return;
    const outside = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-mgr-popup], [data-mgr-trigger]")) return;
      setPopup(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      focusTrigger(popup);
      setPopup(null);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [popup, focusTrigger]);
  useBackStep(popup !== null, () => setPopup(null));
  const [selectedId, setSelectedId] = useState<string>(initialId ?? list[0]!.id);
  const [tierPick, setTierPick] = useState<Record<string, number>>({});
  /** Na mobile sa detail otvára cez zoznam. */
  const [detailOpen, setDetailOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const [swapNote, setSwapNote] = useState("");
  const [duty, setDuty] = useState<ActiveState>(() => {
    if (live) {
      const st = settleManagerSwap(loadManagers(), Date.now());
      const keys = Object.keys(st.owned).filter((k) => (st.owned[k] ?? 0) > 0);
      return stateFromOwnedKeys(keys, st.active, st.pendingSwap);
    }
    const pending =
      initialPending === undefined
        ? { from: "inkasak", to: "krovinorez", startedAt: Date.now() - 18 * 60 * 1000 }
        : initialPending;
    return stateFromOwnedKeys(owned ?? PREVIEW_OWNED, initialActive ?? PREVIEW_ACTIVE, pending);
  });
  const [bag, setBag] = useState<ManagersState | null>(() => {
    if (live) return settleManagerSwap(loadManagers(), Date.now());
    if (!rulesReady) return null;
    const pending =
      initialPending === undefined
        ? { from: "inkasak", to: "krovinorez", startedAt: Date.now() - 18 * 60 * 1000 }
        : initialPending;
    return previewManagersState(owned ?? PREVIEW_OWNED, initialActive ?? PREVIEW_ACTIVE, pending as ManagersState["pendingSwap"]);
  });
  const [dupNote, setDupNote] = useState("");
  useEffect(() => {
    if (!live || !customRev) return;
    const st = settleManagerSwap(loadManagers(), Date.now());
    setBag(st);
    setDuty(stateFromOwnedKeys(Object.keys(st.owned).filter((k) => (st.owned[k] ?? 0) > 0), st.active, st.pendingSwap));
  }, [live, customRev]);

  const ownedSet = useMemo(() => {
    const set = new Set<string>();
    const keys = live ? Object.keys(bag?.owned ?? {}).filter((k) => (bag?.owned[k] ?? 0) > 0) : [...(owned ?? PREVIEW_OWNED)];
    for (const k of keys) set.add(k.startsWith("mgr-") ? k.slice(4) : k);
    return set;
  }, [owned, live, bag]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setDuty((d) => settleSwap(d, now));
  }, [now]);

  const ownedTiers = (id: string) => MANAGER_TIERS.filter((t) => ownedSet.has(managerKey(id, t.n))).map((t) => t.n);
  const managerCountAt = (id: string, t: number) => {
    if (!ownedSet.has(managerKey(id, t))) return versionCounts(undefined, rulesVersionId(id, t));
    const c = versionCounts(bag?.owned, rulesVersionId(id, t));
    return c.owned ? c : versionCounts({ [rulesVersionId(id, t)]: 1 }, rulesVersionId(id, t));
  };
  const managerTotal = (id: string) => sumCounts(MANAGER_TIERS.map((t) => managerCountAt(id, t.n)));
  const bestTier = (id: string) => {
    const o = ownedTiers(id);
    return o.length ? Math.max(...o) : 0;
  };

  const strengthOf = (m: ManagerDef) => {
    const best = bestTier(m.id);
    const rank = best && bag ? managerRankOf(bag, rulesVersionId(m.id, best)) : 0;
    let effect = 0;
    if (rulesReady) {
      const power = managerVersionPower(m.id as ManagerCharacterId, (best || 1) - 1, rank);
      effect = power.percent + (power.damage ?? 0);
    }
    return { owned: best > 0, tier: best, rank, effect };
  };
  const visible = albumManagers(list, prefs, strengthOf);
  const countBase = prefs.owner === "mine" ? list.filter((m) => bestTier(m.id) > 0) : list;
  const activeRole = filter === "all" ? null : roleOf(filter);
  // Systémové späť: na mobile je detail samostatná obrazovka nad zoznamom, výber výmeny je krok v detaile.
  const [stackedDetail, setStackedDetail] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 759px) and (orientation: portrait), (max-width: 560px)");
    const upd = () => setStackedDetail(mq.matches);
    upd();
    mq.addEventListener?.("change", upd);
    return () => mq.removeEventListener?.("change", upd);
  }, []);
  useBackStep(detailOpen && stackedDetail, () => setDetailOpen(false));

  const selected = list.find((m) => m.id === selectedId) ?? list[0]!;
  const selBest = bestTier(selected.id);
  const selTier = tierPick[selected.id] ?? (selBest || 1);
  const selOwned = ownedSet.has(managerKey(selected.id, selTier));
  const role = roleOf(selected.role);
  const tier = tierOf(selTier);
  const totalOwned = list.reduce((a, m) => a + ownedTiers(m.id).length, 0);
  const totalAll = list.length * MANAGER_TIERS.length;
  const hired = list.filter((m) => bestTier(m.id) > 0).length;

  const activeIds = activeCharacters(duty, now);
  const pending = duty.pendingSwap;
  const waitMs = remainingMs(duty, now);
  const nameOf = (id: string) => list.find((m) => m.id === id)?.name ?? id;
  const selectedActive = activeIds.includes(selected.id);
  const selectedPendingTo = pending?.to === selected.id;
  const selectedOwnedAny = bestTier(selected.id) > 0;
  useBackStep(Boolean(swapFrom) && !pending && !selectedActive, () => setSwapFrom(null));

  const deploy = (from?: string) => {
    const result = requestSwap(duty, selected.id, Date.now(), from);
    if (!result.ok) {
      const why: Record<string, string> = {
        "not-owned": "Túto postavu ešte nevlastníš.",
        "already-active": "Tento manažér už je aktívny.",
        "swap-pending": "Výmena už beží. Počkaj, kým sa dokončí.",
        "not-active": "Vyber, ktorého aktívneho manažéra nahradiť.",
        full: "Aktívni môžu byť najviac dvaja.",
      };
      setSwapNote(why[result.reason] ?? "Výmenu sa nepodarilo spustiť.");
      return;
    }
    setDuty(result.state);
    if (live) {
      setBag((b) => {
        if (!b) return b;
        const next = { ...b, active: result.state.active as ManagersState["active"], pendingSwap: result.state.pendingSwap as ManagersState["pendingSwap"] };
        saveManagers(next);
        return next;
      });
    }
    setSwapFrom(null);
    setSwapNote(
      result.delayed
        ? `Výmena začala. ${nameOf(selected.id)} nastúpi o 60 minút, dovtedy ostáva pôvodný manažér.`
        : `${nameOf(selected.id)} je aktívny.`,
    );
  };

  const onDeploy = () => {
    if (!selectedOwnedAny || selectedActive || selectedPendingTo) return;
    if (pending) {
      setSwapNote("Výmena už beží. Počkaj, kým sa dokončí.");
      return;
    }
    if (activeIds.length >= ACTIVE_MAX) {
      setSwapFrom(activeIds[0] ?? null);
      setSwapNote("Vyber, ktorého aktívneho manažéra nahradiť.");
      return;
    }
    deploy();
  };

  const selVersion = rulesVersionId(selected.id, selTier);
  const selRank = bag ? managerRankOf(bag, selVersion) : 0;
  const bonusLine = rulesReady ? managerBonusText(selected.id, selTier - 1, selRank) : selected.bonus(selTier);
  const dups = bag && selOwned ? pendingDuplicates(bag, selVersion) : [];
  const upgradeCheck = bag ? canUpgradeManager(bag, selVersion) : null;

  const onUpgrade = (key: string) => {
    if (!bag) return;
    const res = applyManagerUpgrade(bag, selVersion, key);
    if (!res.ok) {
      setDupNote(res.reason);
      return;
    }
    setBag(res.state);
    if (live) saveManagers(res.state);
    setDupNote(`Vylepšené na ${RANK_NAMES[res.rank] ?? res.rank}. Percento tejto verzie stúplo.`);
  };
  const onDismantle = (key: string) => {
    if (!bag) return;
    const res = applyManagerDismantle(bag, selVersion, key);
    if (!res.ok) {
      setDupNote(res.reason);
      return;
    }
    setBag(res.state);
    if (live) {
      saveManagers(res.state);
      onOffer?.(res.offer);
    }
    setDupNote(`Duplikát rozobratý. Ponuka: ${formatManagerOffer(res.offer)}. Do živého kontrabandu sa v náhľade nezapisuje.`);
  };
  const onTrigger = () => {
    if (!bag) return;
    const roleKey = selected.role === "pro" ? "pro_zber" : selected.role;
    const result = simulateManagerTrigger(bag, selected.id, roleKey, selTier - 1);
    // Žiadne okno: zásah len ohlási náhľadu, ktorý ukáže krátky záblesk na hernej obrazovke.
    onSimulate?.({ hit: result.hit, character: selected.id, role: roleKey, tier: selTier });
  };

  const style = {
    "--role": role.color,
    "--tier": tier.color,
    "--tier-ink": tier.ink,
  } as CSSProperties;

  return (
    <section ref={rootRef} className="mgr-root mgr-compact" style={style} data-detail={detailOpen ? "1" : "0"} data-source={source} data-active-source={ACTIVE_RULES_SOURCE} aria-label="Manažéri">
      <header className="mgr-head">
        <div className="mgr-head-title">
          <h2 title="Trvalá podpora automatu">MANAŽÉRI</h2>
        </div>
        <div className="mgr-head-stats">
          <div className="mgr-stat">
            <b>{hired}<i>/{list.length}</i></b>
            <span>najatých</span>
          </div>
          <div className="mgr-stat">
            <b>{totalOwned}<i>/{totalAll}</i></b>
            <span>verzií</span>
          </div>
          <div className="mgr-progress" aria-hidden="true">
            <span style={{ width: `${(totalOwned / totalAll) * 100}%` }} />
          </div>
        </div>
        {onClose ? (
          <button type="button" className="mgr-close" onClick={onClose} aria-label="Zavrieť">
            ×
          </button>
        ) : null}
      </header>

      <div className="mgr-duty" data-pending={pending ? "1" : "0"} aria-label="Aktívni manažéri">
        <div className="mgr-duty-label">
          <span>AKTÍVNI</span>
          <div className="mgr-duty-count">
            <b>{activeIds.length}<i>/{ACTIVE_MAX}</i></b>
            <button
              type="button"
              className="mgr-info"
              data-mgr-trigger="info"
              aria-label="Pravidlá aktívnych manažérov"
              aria-expanded={popup === "info"}
              aria-controls={popup === "info" ? popupId("info") : undefined}
              onClick={() => togglePopup("info")}
            >
              i
            </button>
          </div>
        </div>
        {popup === "info" ? (
          <div className="mgr-pop mgr-pop-info" id={popupId("info")} role="dialog" aria-label="Pravidlá aktívnych manažérov" data-mgr-popup="info">
            <strong>Aktívni manažéri</strong>
            <p>Naraz najviac {ACTIVE_MAX}. Výmena trvá 60 minút, keď máš viac manažérov.</p>
          </div>
        ) : null}
        <div className="mgr-duty-slots">
          {Array.from({ length: ACTIVE_MAX }, (_, i) => {
            const id = activeIds[i];
            const m = id ? list.find((x) => x.id === id) : undefined;
            const leaving = pending && id === pending.from;
            const t = m ? bestTier(m.id) || 1 : 1;
            const rank = m && bag ? managerRankOf(bag, rulesVersionId(m.id, t)) : 0;
            const openManager = () => {
              if (!m) return;
              setSelectedId(m.id);
              setTierPick((prev) => {
                const next = { ...prev };
                delete next[m.id];
                return next;
              });
              setPopup(null);
              setDetailOpen(true);
            };
            return (
              <div
                key={i}
                className="mgr-duty-slot"
                data-empty={m ? "0" : "1"}
                data-leaving={leaving ? "1" : "0"}
                style={m ? ({ "--slot-tier": tierOf(t).color, "--slot-role": roleOf(m.role).color } as CSSProperties) : undefined}
                role={m ? "button" : undefined}
                tabIndex={m ? 0 : undefined}
                aria-label={m ? "Aktívny manažér: " + m.name + ", " + tierOf(t).name : undefined}
                onClick={m ? openManager : undefined}
                onKeyDown={m ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openManager();
                  }
                } : undefined}
              >
                {m ? (
                  <>
                    <span className="mgr-duty-art">
                      <ManagerImage m={m} tier={t} where="face" />
                    </span>
                    <span className="mgr-duty-text">
                      <span className="mgr-duty-name">{m.name}</span>
                      <span className="mgr-duty-meta">
                        {leaving ? <span className="mgr-duty-tag">OSTÁVA</span> : <i className="mgr-duty-live" aria-hidden="true" />}
                        <span>{tierOf(t).name}{rank > 0 ? " · " + RANK_NAMES[rank] : ""}</span>
                      </span>
                    </span>
                    <span className="oc-duty" data-total={managerTotal(m.id).total} title={"Spolu vo všetkých tieroch: " + piecesText(managerTotal(m.id).total) + ", " + duplicatesText(managerTotal(m.id).duplicates)} aria-label={"Spolu vo všetkých tieroch: " + piecesText(managerTotal(m.id).total) + ", " + duplicatesText(managerTotal(m.id).duplicates)}>
                      ×{managerTotal(m.id).total}
                    </span>
                  </>
                ) : (
                  <span className="mgr-duty-name">Voľné miesto</span>
                )}
              </div>
            );
          })}
        </div>
        {pending ? (
          <div className="mgr-duty-wait" role="status">
            <span>Výmena {nameOf(pending.from)} → {nameOf(pending.to)}</span>
            <b>ostáva {formatRemaining(waitMs)}</b>
          </div>
        ) : null}
      </div>

      <div className="mgr-tools">
        <div className="mgr-tool mgr-tool-category">
          <button
            type="button"
            className="mgr-tool-btn"
            data-mgr-trigger="category"
            data-on={filter !== "all" ? "1" : "0"}
            style={activeRole ? ({ "--chip": activeRole.color } as CSSProperties) : undefined}
            aria-label={"Filter kategórie: " + (activeRole ? activeRole.label : "Všetci")}
            aria-expanded={popup === "category"}
            aria-controls={popup === "category" ? popupId("category") : undefined}
            onClick={() => togglePopup("category")}
          >
            {activeRole ? <i className="mgr-dot" /> : <SlidersHorizontal size={14} aria-hidden="true" />}
            <span className="mgr-tool-label">{activeRole ? activeRole.label : <>Filter<span className="mgr-tool-extra">: Všetci</span></>}</span>
            <ChevronDown size={13} aria-hidden="true" className="mgr-chevron" />
          </button>
          {popup === "category" ? (
            <nav className="mgr-pop mgr-pop-category" id={popupId("category")} aria-label="Filter podľa časti automatu" data-mgr-popup="category">
              <div className="mgr-pop-title">
                <span>KATEGÓRIE</span>
                <span>{prefs.owner === "mine" ? "Moji manažéri" : "Všetci manažéri"}</span>
              </div>
              <div className="mgr-category-grid">
                {[{ id: "all" as const, label: "VŠETCI", color: "#e9c46a" }, ...MANAGER_ROLES].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="mgr-category"
                    style={{ "--chip": r.color } as CSSProperties}
                    data-on={filter === r.id ? "1" : "0"}
                    aria-pressed={filter === r.id}
                    onClick={() => {
                      updatePrefs({ category: r.id });
                      closePopup();
                    }}
                  >
                    <i className="mgr-dot" />
                    <span>{r.label}</span>
                    <em>{r.id === "all" ? countBase.length : countBase.filter((m) => m.role === r.id).length}</em>
                  </button>
                ))}
              </div>
            </nav>
          ) : null}
        </div>

        <div className="mgr-owner" role="group" aria-label="Zobraziť manažérov">
          <button type="button" aria-pressed={prefs.owner === "all"} data-on={prefs.owner === "all" ? "1" : "0"} onClick={() => updatePrefs({ owner: "all" })}>
            Všetko
          </button>
          <button type="button" aria-pressed={prefs.owner === "mine"} data-on={prefs.owner === "mine" ? "1" : "0"} onClick={() => updatePrefs({ owner: "mine" })}>
            Moje <em>{hired}</em>
          </button>
        </div>

        <div className="mgr-tool mgr-tool-sort">
          <button
            type="button"
            className="mgr-tool-btn"
            data-mgr-trigger="sort"
            data-on={prefs.sort !== "default" ? "1" : "0"}
            aria-label={"Zoradiť: " + SORT_LABELS[prefs.sort]}
            aria-expanded={popup === "sort"}
            aria-controls={popup === "sort" ? popupId("sort") : undefined}
            onClick={() => togglePopup("sort")}
          >
            {prefs.sort === "weak" ? <ArrowUpWideNarrow size={14} aria-hidden="true" /> : <ArrowDownWideNarrow size={14} aria-hidden="true" />}
            <span className="mgr-tool-label mgr-sort-short">{SORT_SHORT[prefs.sort]}</span>
            <span className="mgr-tool-label mgr-sort-long">{prefs.sort === "default" ? "Zoradiť" : SORT_LABELS[prefs.sort]}</span>
            <ChevronDown size={13} aria-hidden="true" className="mgr-chevron" />
          </button>
          {popup === "sort" ? (
            <div className="mgr-pop mgr-pop-sort" id={popupId("sort")} role="group" aria-label="Zoradenie manažérov" data-mgr-popup="sort">
              <div className="mgr-pop-title"><span>ZORADIŤ</span></div>
              {(Object.keys(SORT_LABELS) as AlbumSort[]).map((k) => (
                <button
                  type="button"
                  key={k}
                  className="mgr-sort-option"
                  data-on={prefs.sort === k ? "1" : "0"}
                  aria-pressed={prefs.sort === k}
                  onClick={() => {
                    updatePrefs({ sort: k });
                    closePopup();
                  }}
                >
                  <span>{SORT_LABELS[k]}</span>
                  {prefs.sort === k ? <Check size={15} aria-hidden="true" /> : null}
                </button>
              ))}
              <p className="mgr-sort-note">Sila: tier, potom stupeň vylepšenia (BASE až ULTRA) a výška bonusu. Zamknutí sú na konci.</p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mgr-body">
        <div className="mgr-grid" role="list" ref={gridRef}>
          {visible.map((m) => {
            const best = bestTier(m.id);
            const count = ownedTiers(m.id).length;
            const r = roleOf(m.role);
            const showTier = best || 1;
            return (
              <button
                type="button"
                role="listitem"
                key={m.id}
                className="mgr-card"
                data-selected={m.id === selected.id ? "1" : "0"}
                data-locked={best ? "0" : "1"}
                style={{ "--role": r.color, "--tier": tierOf(showTier).color, "--tier-ink": tierOf(showTier).ink } as CSSProperties}
                onClick={() => {
                  setSelectedId(m.id);
                  setDetailOpen(true);
                }}
              >
                <span className="mgr-card-tier">{best ? tierOf(best).name : "ZAMKNUTÝ"}</span>
                {activeIds.includes(m.id) ? <span className="mgr-card-active">AKTÍVNY</span> : null}
                {pending?.to === m.id ? <span className="mgr-card-active" data-wait="1">ČAKÁ</span> : null}
                <span className="mgr-card-art">
                  <ManagerImage m={m} tier={showTier} locked={!best} />
                </span>
                <span className="mgr-card-info">
                  <span className="mgr-card-role">
                    <i className="mgr-dot" />
                    {r.label}
                    {(() => {
                      const rank = best && bag ? managerRankOf(bag, rulesVersionId(m.id, best)) : 0;
                      return rank > 0 ? <span className="mgr-card-rank">{RANK_NAMES[rank]}</span> : null;
                    })()}
                  </span>
                  <span className="mgr-card-name">{m.name}</span>
                  <OwnedCountBadge c={managerTotal(m.id)} className="oc-manager" extra="Spolu vo všetkých tieroch." />
                  <span className="mgr-pips" aria-label={`Vlastnené verzie: ${count} z 9`}>
                    {MANAGER_TIERS.map((t) => (
                      <i key={t.n} data-on={ownedSet.has(managerKey(m.id, t.n)) ? "1" : "0"} style={{ "--pip": t.color } as CSSProperties} />
                    ))}
                  </span>
                </span>
              </button>
            );
          })}
          {visible.length === 0 ? (
            <div className="mgr-empty" role="status">
              <strong>{prefs.owner === "mine" ? "Tu zatiaľ nemáš žiadneho manažéra." : "V tejto kategórii nie sú žiadni manažéri."}</strong>
              <span>Zmeň filter alebo zobraz celý album.</span>
              <button type="button" className="mgr-deploy-btn" onClick={() => updatePrefs({ category: "all", owner: "all" })}>
                ZOBRAZIŤ VŠETKO
              </button>
            </div>
          ) : null}
        </div>

        <aside className="mgr-detail" aria-label={`Detail: ${selected.name}`}>
          <button type="button" className="mgr-back" onClick={() => setDetailOpen(false)}>
            ‹ SPÄŤ NA ZBIERKU
          </button>
          <div className="mgr-hero">
            <ManagerHeroArt m={selected} tier={selTier} locked={!selOwned} />
            <div className="mgr-hero-text">
              <span className="mgr-role-badge">
                <i className="mgr-dot" />
                {role.label}
              </span>
              <h3>{selected.name}</h3>
              <span className="mgr-hero-tier">
                TIER {selTier} · {tier.name}
              </span>
              {!selOwned ? (
                <span className="mgr-hero-locked">
                  <Lock size={11} aria-hidden="true" /> ZAMKNUTÉ
                </span>
              ) : null}
              <p className="mgr-trait">{selected.trait}</p>
            </div>
          </div>

          <OwnedCountDetail
            c={managerCountAt(selected.id, selTier)}
            label={"TVOJE KUSY · TIER " + selTier + " · " + tier.name}
            summary={"Všetky tiery spolu: " + piecesText(managerTotal(selected.id).total) + " · " + duplicatesText(managerTotal(selected.id).duplicates)}
          />

          <div className="mgr-bonus" data-locked={selOwned ? "0" : "1"}>
            <span className="mgr-bonus-label">TRVALÝ BONUS · {selected.role === "pro" ? role.label : role.part.toUpperCase()}</span>
            <strong>{bonusLine}</strong>
            <span className="mgr-bonus-state">
              {selOwned
                ? selected.role === "bonusy" && !customOf(selected.id)
                  ? "Pasívne: platí, keď ho vlastníš, aj keď nie je medzi 2 aktívnymi."
                  : selectedActive
                    ? selTier === selBest
                      ? "Aktívny: platí najvyššia vlastnená verzia."
                      : `Vlastnené, nahradené vyššou verziou ${tierOf(selBest).name}.`
                    : selectedPendingTo
                      ? "Vlastnené. Nastúpi až po dokončení výmeny."
                      : "Vlastnené, ale nie je aktívny. Naraz môžu byť aktívni najviac dvaja."
                : "Zatiaľ nevlastníš. Manažér padá na valcoch ako symbol."}
            </span>
          <div className="mgr-deploy">
            {selectedActive ? null : selectedPendingTo ? (
              <span className="mgr-deploy-state">Čaká na výmenu · ostáva {formatRemaining(waitMs)}</span>
            ) : selectedOwnedAny ? (
              <button type="button" className="mgr-deploy-btn" onClick={onDeploy}>
                {activeIds.length >= ACTIVE_MAX ? "VYMENIŤ ZA AKTÍVNEHO" : "NASADIŤ"}
              </button>
            ) : (
              <span className="mgr-deploy-state">Zamknutý manažér sa nedá nasadiť.</span>
            )}
            {swapFrom && !pending && !selectedActive ? (
              <div className="mgr-swap-pick" role="group" aria-label="Koho nahradiť">
                {activeIds.map((id) => (
                  <button key={id} type="button" className="mgr-swap-btn" data-on={swapFrom === id ? "1" : "0"} onClick={() => deploy(id)}>
                    Nahradiť {nameOf(id)}
                  </button>
                ))}
              </div>
            ) : null}
            {swapNote ? <span className="mgr-deploy-note">{swapNote}</span> : null}
          </div>

          </div>


          <div className="mgr-dups" aria-label="Duplikáty tejto verzie">
            <div className="mgr-dups-head">
              <span>DUPLIKÁTY TEJTO VERZIE</span>
              <b>{RANK_NAMES[selRank] ?? "BASE"}</b>
            </div>
            <p className="mgr-dups-lead">
              Duplikát tej istej verzie sa dá použiť na vylepšenie, bez levelovania a bez 100 výhier. Stupne PRO, PRO PLUS, PRO MAX a ULTRA sú návrh. Nechcený duplikát sa dá rozobrať na uloženú RNG ponuku kontrabandu.
            </p>
            {dups.length === 0 ? (
              <span className="mgr-dups-empty">{selOwned ? "Táto verzia nemá nevyužitý duplikát." : "Zamknutá verzia duplikát nemá."}</span>
            ) : (
              <ul className="mgr-dup-list">
                {dups.map((d, i) => (
                  <li key={d.key} className="mgr-dup">
                    <span className="mgr-dup-title">Duplikát {i + 1}</span>
                    <span className="mgr-dup-offer">Ponuka kontrabandu: {formatManagerOffer(d.offer)}</span>
                    <span className="mgr-dup-actions">
                      <button type="button" className="mgr-dup-up" disabled={!upgradeCheck?.ok} onClick={() => onUpgrade(d.key)}>
                        VYLEPŠIŤ{upgradeCheck?.nextRank ? ` NA ${RANK_NAMES[upgradeCheck.nextRank]}` : ""}
                      </button>
                      <button type="button" className="mgr-dup-cut" onClick={() => onDismantle(d.key)}>
                        ROZOBRAŤ
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {upgradeCheck && !upgradeCheck.ok && dups.length > 0 ? <span className="mgr-dups-empty">{upgradeCheck.reason}</span> : null}
            {dupNote ? <span className="mgr-dup-note">{dupNote}</span> : null}
            {live ? null : (
              <button type="button" className="mgr-trigger-btn" onClick={onTrigger}>
                SIMULOVAŤ ZÁSAH MANAŽÉRA
              </button>
            )}
          </div>

          <div className="mgr-tiers" role="list" aria-label="Verzie podľa tieru">
            {MANAGER_TIERS.map((t) => {
              const has = ownedSet.has(managerKey(selected.id, t.n));
              return (
                <button
                  type="button"
                  role="listitem"
                  key={t.n}
                  className="mgr-tier"
                  data-on={t.n === selTier ? "1" : "0"}
                  data-locked={has ? "0" : "1"}
                  style={{ "--tier": t.color, "--tier-ink": t.ink } as CSSProperties}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setTierPick((p) => ({ ...p, [selected.id]: t.n }))}
                  aria-pressed={t.n === selTier}
                >
                  <span className="mgr-tier-thumb">
                    <ManagerImage m={selected} tier={t.n} locked={!has} />
                  </span>
                  <span className="mgr-tier-n">{t.n}</span>
                  <span className="mgr-tier-name">{t.name}</span>
                  <span className={"mgr-tier-state" + (has ? " oc-tier" : "")} data-total={managerCountAt(selected.id, t.n).total} title={"Máš " + piecesText(managerCountAt(selected.id, t.n).total)}>
                    {has ? "×" + managerCountAt(selected.id, t.n).total + " ks" : "ZAMKNUTÉ"}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

    </section>
  );
}

export default ManagersPanel;
