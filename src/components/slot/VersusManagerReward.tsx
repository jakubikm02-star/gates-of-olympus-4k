import { useSyncExternalStore, type CSSProperties } from "react";
import { DECK_TIERS } from "@/lib/slot/deck";
import { managerArt, managerVersion } from "@/lib/slot/managers";
import { customArt, onCustomRegistry } from "@/lib/slot/custom-managers";

let revision = 0;
const subscribe = (f: () => void) => onCustomRegistry(() => { revision++; f(); });
const snapshot = () => revision;

/** Manažér získaný vo Versus. Zobrazuje už uloženú odmenu a nič neprideľuje. */
export function VersusManagerReward({ id, duplicate }: { id: string; duplicate: boolean }) {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const v = managerVersion(id);
  const tier = v ? DECK_TIERS[v.tierIndex] : undefined;
  const img = v ? customArt(v.character, v.tierIndex, "face") || customArt(v.character, v.tierIndex, "portrait") || managerArt(v) : "";
  return (
    <span className="vs-mgr-reward" data-manager={id} style={{ "--mgr-accent": tier?.color ?? "#f5b83d" } as CSSProperties}>
      <span className="vs-mgr-art">
        {img ? (
          <img
            src={img}
            alt=""
            draggable={false}
            onError={(e) => {
              const el = e.currentTarget;
              if (v && v.fallbackArt && el.getAttribute("src") !== v.fallbackArt) el.src = v.fallbackArt;
              else el.style.visibility = "hidden";
            }}
          />
        ) : null}
      </span>
      <span className="vs-mgr-text">
        <small>MANAŽÉR{tier ? " · " + tier.name : ""}</small>
        <b>{v?.name ?? "Manažér"}</b>
      </span>
      <em className={duplicate ? "is-dupe" : "is-new"}>{duplicate ? "DUPLICITA" : "NOVÝ"}</em>
    </span>
  );
}
