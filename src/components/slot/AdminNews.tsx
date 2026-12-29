import { useEffect, useState } from "react";
import { activeNews, onGameConfig, type NewsItem } from "@/lib/slot/game-config";
import { startLiveSync } from "@/lib/slot/live-sync";

const KEY = "parkizmus-news-seen";
const mark = (n: NewsItem) => `${n.id}:${n.title}:${n.text}`;

/** Oznamy z admin ovládača. Bez aktívneho oznamu nevykreslí nič. */
export function AdminNews() {
  const [list, setList] = useState<NewsItem[]>([]);
  useEffect(() => startLiveSync(), []);
  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bratislava" }).format(new Date());
    return onGameConfig((c) => {
      let seen: string[] = [];
      try { seen = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { /* none */ }
      setList(activeNews(today, c).filter((n) => !seen.includes(mark(n))));
    });
  }, []);
  const n = list[0];
  if (!n) return null;
  const close = () => {
    try {
      const seen = JSON.parse(localStorage.getItem(KEY) || "[]") as string[];
      localStorage.setItem(KEY, JSON.stringify([...seen, mark(n)].slice(-30)));
    } catch { /* private mode */ }
    setList((l) => l.slice(1));
  };
  return (
    <div role="status" data-admin-news style={{ position: "fixed", zIndex: 9000, top: "max(10px, env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", width: "min(420px, calc(100vw - 20px))", display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 12px 12px 16px", borderRadius: 16, background: "linear-gradient(160deg,#1b222b,#0e1217)", boxShadow: "inset 0 0 0 1px rgba(240,196,25,.5), 0 14px 40px rgba(0,0,0,.6)", color: "#eef1f4" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {n.title ? <b style={{ display: "block", color: "#f0c419", fontFamily: "var(--font-display)", letterSpacing: ".04em", fontSize: 16 }}>{n.title}</b> : null}
        {n.text ? <p style={{ margin: "2px 0 0", fontSize: 14, lineHeight: 1.4, overflowWrap: "anywhere" }}>{n.text}</p> : null}
      </div>
      <button type="button" onClick={close} aria-label="Zavrieť oznam" style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(255,255,255,.08)", fontSize: 20, lineHeight: 1 }}>×</button>
    </div>
  );
}
