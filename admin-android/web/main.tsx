import { createRoot } from "react-dom/client";
import "./fonts.css";
import { AdminApp } from "../../src/admin/AdminApp";
import { refreshManifest } from "../../src/admin/live-deck";
import { holdBuiltinMusic, stopCuePreview } from "../../src/lib/slot/audio";
import "./android.css";

const w = window as unknown as { parkBack: () => string; parkPause: () => void; parkEditor?: { back: () => void; pause: () => void } };

/** Systémové Späť: zavrie okno, vráti sa o krok, inak nechá aplikáciu odísť. */
w.parkBack = () => {
  if (w.parkEditor) { w.parkEditor.back(); return "handled"; }
  const modal = document.querySelector<HTMLElement>(".pa-modal");
  if (modal) { modal.click(); return "handled"; }
  const back = document.querySelector<HTMLElement>("[data-back]");
  if (back) { back.click(); return "handled"; }
  if (document.querySelector(".pa-shell") && location.hash && location.hash !== "#home") { location.replace("#home"); return "handled"; }
  return document.querySelector(".pa-save") ? "dirty" : "exit";
};
(w as unknown as { parkResume: () => void }).parkResume = () => { void refreshManifest(true); };
w.parkPause = () => { w.parkEditor?.pause(); stopCuePreview(); };

let tallest = innerHeight, width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth !== width) { width = innerWidth; tallest = innerHeight; }
  tallest = Math.max(tallest, innerHeight);
  const el = document.activeElement as HTMLElement | null;
  const typing = !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["range", "checkbox", "file"].includes((el as HTMLInputElement).type)));
  const kb = typing && innerWidth <= 860 && innerHeight < tallest - 140;
  document.documentElement.classList.toggle("kb", kb);
  if (kb) setTimeout(() => el!.scrollIntoView({ block: "center" }), 60);
});
addEventListener("focusout", () => setTimeout(() => { if (document.activeElement === document.body) document.documentElement.classList.remove("kb"); }, 100));

void holdBuiltinMusic();
createRoot(document.getElementById("root")!).render(<AdminApp />);
