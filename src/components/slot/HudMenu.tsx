import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Info, Menu, Settings as SettingsIcon, Trophy, Volume2, VolumeX } from "lucide-react";
import { AddToHome } from "./AddToHome";
import "./hud-menu.css";

interface HudMenuProps {
  muted: boolean;
  onToggleMute: () => void;
  onInfo: () => void;
  onSettings: () => void;
  onBoard: () => void;
  onStats: () => void;
  boardAlert?: boolean;
}

/**
 * One round button (same ring as the old utility icons) that folds the utility buttons
 * (install, rules, settings, leaderboard, stats, sound) into a small popover.
 * Zostava stays outside, because earned parts fly into it.
 */
export function HudMenu({ muted, onToggleMute, onInfo, onSettings, onBoard, onStats, boardAlert = false }: HudMenuProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; bottom: number; maxH: number } | null>(null);

  const place = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const vw = window.innerWidth;
    const w = Math.min(268, vw - 16);
    let left = b.left;
    if (left + w > vw - 8) left = vw - 8 - w;
    if (left < 8) left = 8;
    const bottom = Math.max(8, window.innerHeight - b.top + 8);
    const maxH = Math.max(120, b.top - 16);
    setPos({ left, bottom, maxH });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("orientationchange", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("orientationchange", place);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      // The install guide opens in its own portal above the menu.
      if (t instanceof Element && t.closest(".a2hs-back")) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const item = (label: string, icon: ReactNode, onClick: () => void, extra = "") => (
    <button type="button" role="menuitem" className={"hud-menu-item" + extra} onClick={run(onClick)}>
      <span className="hud-menu-ico" aria-hidden="true">
        {icon}
      </span>
      <span className="hud-menu-txt">{label}</span>
    </button>
  );

  return (
    <div className="hud-menu">
      <button
        ref={btnRef}
        type="button"
        className={"icon-btn is-gear hud-menu-btn" + (open ? " is-open" : "")}
        onClick={() => setOpen((v) => !v)}
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        title="MENU"
      >
        <Menu size={16} strokeWidth={2.4} />
        {boardAlert ? <span className="ego-ping" aria-hidden="true">!</span> : null}
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={popRef}
              className="hud-menu-pop"
              role="menu"
              aria-label="Menu hry"
              style={{ left: pos.left, bottom: pos.bottom, maxHeight: pos.maxH }}
            >
              <div className="hud-menu-head">MENU</div>
              <div className="hud-menu-install" onClick={() => setOpen(false)}>
                <AddToHome place="hud" />
              </div>
              {item("Pravidlá", <Info size={17} />, onInfo)}
              {item("Nastavenia", <SettingsIcon size={17} />, onSettings)}
              {item("Rebríček", <Trophy size={17} />, onBoard, boardAlert ? " is-alert" : "")}
              {item("Štatistiky", <BarChart3 size={17} />, onStats)}
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={!muted}
                className={"hud-menu-item is-sound" + (muted ? " is-muted" : "")}
                onClick={onToggleMute}
              >
                <span className="hud-menu-ico" aria-hidden="true">
                  {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </span>
                <span className="hud-menu-txt">{muted ? "Zapnúť zvuk" : "Vypnúť zvuk"}</span>
                <span className={"hud-menu-state" + (muted ? " is-off" : "")}>{muted ? "VYPNUTÝ" : "ZAPNUTÝ"}</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
