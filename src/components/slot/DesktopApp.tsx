import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, Maximize, MonitorDown, RefreshCw, ShieldAlert, X } from "lucide-react";
import {
  DESKTOP_DOWNLOAD_URL,
  canOfferDesktop,
  isDesktopAppUa,
  markPromoDismissed,
  readPromoDismissed,
  shouldShowDesktopPromo,
  type PromoEnv,
} from "@/lib/slot/desktop-app";
import { isStandalone } from "@/lib/slot/a2hs-client";
import { packSave, saveForExport } from "@/lib/slot/save-port";
import "./desktop-app.css";

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readEnv(): PromoEnv {
  let fine = false;
  try {
    fine = window.matchMedia("(pointer: fine)").matches;
  } catch {
    /* old browser */
  }
  return {
    ua: navigator.userAgent,
    touch: navigator.maxTouchPoints || 0,
    finePointer: fine,
    width: window.innerWidth,
    height: window.innerHeight,
    standalone: isStandalone(),
  };
}

function startDownload() {
  // GitHub answers with an attachment, so the game page stays open.
  const a = document.createElement("a");
  a.href = DESKTOP_DOWNLOAD_URL;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** "STIAHNUŤ PRE PC" row in Nastavenia → Hra. Hidden on phones, non-Windows and inside the app. */
export function DesktopDownload({ onDownloaded }: { onDownloaded?: () => void }) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const sync = () => setShow(canOfferDesktop(readEnv()));
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  if (!show) return null;
  return (
    <>
      <a
        className="dl-pc-btn"
        href={DESKTOP_DOWNLOAD_URL}
        rel="noopener"
        onClick={() => {
          markPromoDismissed(store(), "download", Date.now());
          setOpen(true);
          onDownloaded?.();
        }}
      >
        <span className="dl-pc-ico" aria-hidden="true">
          <MonitorDown size={18} strokeWidth={2.2} />
        </span>
        <span className="dl-pc-txt">
          <b>STIAHNUŤ PRE PC</b>
          <small>Windows · vlastné okno bez prehliadača</small>
        </span>
        <Download className="dl-pc-arrow" size={17} strokeWidth={2.4} aria-hidden="true" />
      </a>
      {open ? <PromoSheet stage="done" onClose={() => setOpen(false)} onDownload={startDownload} /> : null}
    </>
  );
}

function CopySave() {
  const [state, setState] = useState<"idle" | "ok" | "none">("idle");
  const copy = useCallback(async () => {
    const save = saveForExport("");
    if (!save) {
      setState("none");
      return;
    }
    const text = packSave(save);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand?.("copy");
      t.remove();
    }
    setState("ok");
  }, []);
  return (
    <button type="button" className="dl-pc-ghost" onClick={() => void copy()}>
      {state === "ok" ? <Check size={15} strokeWidth={2.6} /> : <Copy size={15} strokeWidth={2.2} />}
      {state === "ok" ? "KÓD SKOPÍROVANÝ" : state === "none" ? "ŽIADNE ULOŽENIE NA EXPORT" : "KOPÍROVAŤ ULOŽENIE"}
    </button>
  );
}

function PromoSheet({
  stage,
  onClose,
  onDownload,
}: {
  stage: "offer" | "done";
  onClose: () => void;
  onDownload: () => void;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return createPortal(
    <div className="dl-pc-back" role="presentation" onClick={onClose}>
      <section className="dl-pc-sheet" role="dialog" aria-modal="true" aria-labelledby="dl-pc-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dl-pc-x" onClick={onClose} aria-label="Zavrieť">
          <X size={18} strokeWidth={2.4} />
        </button>
        <header className="dl-pc-head">
          <div className="dl-pc-app">
            <img src="/icon-192.png" alt="" width={64} height={64} />
            <span aria-hidden="true">
              <MonitorDown size={14} strokeWidth={2.4} />
            </span>
          </div>
          <div>
            <span className="dl-pc-chip">{stage === "offer" ? "NOVINKA" : "SŤAHOVANIE ZAČALO"}</span>
            <h2 id="dl-pc-title">Parkizmus pre PC</h2>
            <p>
              {stage === "offer"
                ? "Hraj vo vlastnom okne na Windows, bez prehliadača a bez kariet."
                : "Spusti stiahnutý Parkizmus-Setup.exe. Inštalácia trvá pár sekúnd a ikonka pribudne na plochu."}
            </p>
          </div>
        </header>

        {stage === "offer" ? (
          <ul className="dl-pc-feats">
            <li>
              <Maximize size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>
                <b>Celá obrazovka</b> na F11, žiadna lišta prehliadača
              </span>
            </li>
            <li>
              <RefreshCw size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>
                <b>Aktualizuje sa sama</b> – vždy najnovšia verzia hry
              </span>
            </li>
            <li>
              <MonitorDown size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>
                <b>Ikonka na ploche</b>, spustíš ju ako každú hru
              </span>
            </li>
          </ul>
        ) : (
          <ol className="dl-pc-steps">
            <li>
              <span className="dl-pc-n">1</span>
              <span>
                Otvor <b>Parkizmus-Setup.exe</b> zo stiahnutých súborov.
              </span>
            </li>
            <li>
              <span className="dl-pc-n">2</span>
              <span>
                Ak Windows ukáže modré okno SmartScreen, klikni <b>Viac informácií → Spustiť aj tak</b>.
              </span>
            </li>
            <li>
              <span className="dl-pc-n">3</span>
              <span>
                Postup prenesieš cez <b>Nastavenia → Uloženie</b>: tu stlač EXPORT (alebo tlačidlo nižšie) a v aplikácii IMPORT.
              </span>
            </li>
          </ol>
        )}

        <p className="dl-pc-warn">
          <ShieldAlert size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>
            Aplikácia zatiaľ nie je podpísaná, preto Windows môže zobraziť upozornenie SmartScreen. Stačí <b>Viac informácií → Spustiť aj tak</b>.
          </span>
        </p>

        <footer className="dl-pc-actions">
          {stage === "offer" ? (
            <>
              <button type="button" className="dl-pc-later" onClick={onClose}>
                NESKÔR
              </button>
              <button type="button" className="dl-pc-go" onClick={onDownload} autoFocus>
                <Download size={17} strokeWidth={2.4} aria-hidden="true" />
                STIAHNUŤ
              </button>
            </>
          ) : (
            <>
              <CopySave />
              <button type="button" className="dl-pc-go" onClick={onClose} autoFocus>
                HOTOVO
              </button>
            </>
          )}
        </footer>
        {stage === "done" ? (
          <button type="button" className="dl-pc-again" onClick={onDownload}>
            Sťahovanie nezačalo? Stiahnuť znova
          </button>
        ) : (
          <small className="dl-pc-meta">Windows 10 / 11 · 64-bit · zadarmo</small>
        )}
      </section>
    </div>,
    document.body,
  );
}

/** One-time NOVINKA dialog for Windows PC players in a browser. Never inside the app. */
export function DesktopPromo({ active }: { active: boolean }) {
  const [stage, setStage] = useState<"hidden" | "offer" | "done">("hidden");
  useEffect(() => {
    if (!active || stage !== "hidden") return;
    if (readPromoDismissed(store())) return;
    const t = window.setTimeout(() => {
      if (shouldShowDesktopPromo(readEnv(), readPromoDismissed(store()))) setStage("offer");
    }, 1800);
    return () => window.clearTimeout(t);
  }, [active, stage]);

  const close = useCallback(() => {
    if (stage === "offer") markPromoDismissed(store(), "later", Date.now());
    setStage("hidden");
  }, [stage]);
  const download = useCallback(() => {
    markPromoDismissed(store(), "download", Date.now());
    startDownload();
    setStage("done");
  }, []);

  if (stage === "hidden") return null;
  return <PromoSheet stage={stage} onClose={close} onDownload={download} />;
}
