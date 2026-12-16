import { useEffect, useState, useSyncExternalStore } from "react";
import { Lock, RotateCw, Smartphone, RectangleHorizontal } from "lucide-react";
import {
  ORIENT_HINT,
  ORIENT_HINT_IOS,
  applyOrient,
  fullscreenSupported,
  fullscreenThenLock,
  isFullscreen,
  isIOS,
  isTouchDevice,
  lockSupported,
  orientStatus,
  readOrientPref,
  subscribeOrient,
  writeOrientPref,
  type OrientPref,
} from "@/lib/slot/orientation-lock";
import "./orientation-lock.css";

const OPTIONS: { id: OrientPref; label: string; icon: typeof Lock }[] = [
  { id: "auto", label: "Automaticky", icon: RotateCw },
  { id: "portrait", label: "Na výšku", icon: Smartphone },
  { id: "landscape", label: "Na šírku", icon: RectangleHorizontal },
];

/** Nastavenia → Hra: zámok otočenia obrazovky (len mobil / dotyk). */
export function OrientationLockSetting() {
  const [show, setShow] = useState(false);
  const [pref, setPref] = useState<OrientPref>("auto");
  const [ios, setIos] = useState(false);
  const [canFs, setCanFs] = useState(false);
  const [fs, setFs] = useState(false);
  const status = useSyncExternalStore(subscribeOrient, orientStatus, () => "idle" as const);

  useEffect(() => {
    setShow(isTouchDevice());
    setPref(readOrientPref());
    setIos(isIOS());
    setCanFs(fullscreenSupported());
    setFs(isFullscreen());
    const onFs = () => setFs(isFullscreen());
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  if (!show) return null;

  const unsupported = ios || !lockSupported() || status === "unsupported";
  const failed = pref !== "auto" && (unsupported || status === "blocked");

  const pick = (next: OrientPref) => {
    setPref(next);
    writeOrientPref(next);
    void applyOrient(next);
  };

  return (
    <section className="olock" aria-labelledby="olock-title" data-testid="orient-lock">
      <div className="olock-head">
        <span className="olock-ico" aria-hidden="true">
          <Lock size={15} strokeWidth={2.4} />
        </span>
        <div>
          <h3 id="olock-title">Otočenie obrazovky</h3>
          <p>Zamkne hru na výšku alebo na šírku.</p>
        </div>
      </div>
      <div className="olock-seg" role="radiogroup" aria-labelledby="olock-title">
        {OPTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={pref === id}
            data-orient={id}
            className={pref === id ? "on" : ""}
            onClick={() => pick(id)}
          >
            <Icon size={16} strokeWidth={2.3} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      {failed ? (
        <p className="olock-hint" role="status" data-testid="orient-hint">
          {ios ? ORIENT_HINT_IOS : `${ORIENT_HINT}. Voľba je uložená a použije sa, keď to bude možné.`}
        </p>
      ) : pref !== "auto" && status === "ok" ? (
        <p className="olock-ok" role="status">
          Otočenie je zamknuté.
        </p>
      ) : null}
      {failed && !ios && canFs && !fs ? (
        <button type="button" className="olock-fs" onClick={() => void fullscreenThenLock()}>
          Prepnúť na celú obrazovku a zamknúť
        </button>
      ) : null}
    </section>
  );
}
