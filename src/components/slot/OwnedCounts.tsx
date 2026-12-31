import { Layers3 } from "lucide-react";
import {
  blueprintsText,
  countsTitle,
  duplicatesText,
  piecesText,
  plural,
  type OwnedCounts,
} from "@/lib/slot/owned-counts";
import "./owned-counts.css";

export function OwnedCountBadge({
  c,
  className = "",
  extra = "",
}: {
  c: OwnedCounts;
  className?: string;
  extra?: string;
}) {
  if (!c.owned && c.blueprints === 0 && !className.includes("oc-show-zero")) return null;
  const title = countsTitle(c) + (extra ? " " + extra : "");
  return (
    <span
      className={"oc-badge " + className}
      data-owned={c.owned ? "1" : "0"}
      data-dup={c.duplicates > 0 ? "1" : "0"}
      data-total={c.total}
      data-duplicates={c.duplicates}
      data-large={c.total >= 100 ? "1" : "0"}
      title={title}
      aria-label={title}
    >
      <span className="oc-total">
        <Layers3 aria-hidden="true" />×{c.total}
      </span>
      <span className="oc-dups">
        {c.blueprints > 0 ? (
          blueprintsText(c.blueprints)
        ) : (
          <>
            <span className="oc-full">{duplicatesText(c.duplicates)}</span>
            <span className="oc-short" aria-hidden="true">
              {c.duplicates > 0 ? "+" : ""}
              {c.duplicates} dupl.
            </span>
          </>
        )}
      </span>
    </span>
  );
}

export function OwnedCountDetail({
  c,
  label,
  summary,
}: {
  c: OwnedCounts;
  label: string;
  summary?: string;
}) {
  return (
    <div
      className="oc-detail"
      data-owned={c.owned ? "1" : "0"}
      data-total={c.total}
      data-duplicates={c.duplicates}
      aria-label={label + ": " + countsTitle(c)}
      role="group"
    >
      <span className="oc-detail-label">{label}</span>
      <span className="oc-detail-values">
        <span className="oc-detail-cell">
          <b>×{c.total}</b>
          <span>Máš {piecesText(c.total)}</span>
        </span>
        <span className="oc-detail-cell oc-detail-dup" data-dup={c.duplicates > 0 ? "1" : "0"}>
          <b>{c.blueprints > 0 ? c.blueprints : c.duplicates > 0 ? "+" + c.duplicates : "0"}</b>
          <span>
            {c.blueprints > 0
              ? plural(c.blueprints, "blueprint", "blueprinty", "blueprintov") + " na odomknutie"
              : plural(c.duplicates, "duplikát", "duplikáty", "duplikátov")}
          </span>
        </span>
      </span>
      {summary ? <span className="oc-detail-summary">{summary}</span> : null}
    </div>
  );
}
