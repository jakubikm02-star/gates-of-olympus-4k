import { createContext, useContext, useState, type ReactNode } from "react";
import { defaultManagerClose, MANAGER_CLOSE_LABELS, MANAGER_CLOSE_MAX } from "@/lib/slot/manager-close";
import type { CustomManager } from "@/lib/slot/custom-managers";
import { LOCAL_MANAGERS } from "@/components/slot/managers/catalog";
import type { CfgProps } from "../Config";
import { Card, Reset } from "../ui";

const Context = createContext<CfgProps | null>(null);
export function CloseLabelsProvider({ value, children }: { value: CfgProps; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

function Field({ id, name }: { id: string; name: string }) {
  const c = useContext(Context);
  if (!c) return null;
  const def = defaultManagerClose(id, name);
  const value = c.cfg.managerClose?.[id];
  const reset = () => c.edit((n) => {
    if (n.managerClose) {
      delete n.managerClose[id];
      if (!Object.keys(n.managerClose).length) delete n.managerClose;
    }
  });
  return (
    <div className="cma-close-row">
      <span>{name}</span>
      <div className="pa-row-a">
        <input className="pa-input grow" maxLength={MANAGER_CLOSE_MAX} aria-label={"Zatváracie tlačidlo: " + name} placeholder={def} value={value ?? def}
          onChange={(e) => {
            const v = e.target.value;
            c.edit((n) => {
              const next = { ...n.managerClose };
              if (!v.trim() || v === def) delete next[id]; else next[id] = v;
              if (Object.keys(next).length) n.managerClose = next; else delete n.managerClose;
            });
          }} />
        <Reset show={Boolean(value)} onClick={reset} />
      </div>
    </div>
  );
}

export function CloseLabel({ m }: { m: CustomManager }) {
  const c = useContext(Context);
  if (!c) return null;
  return <Card title="Tlačidlo na zatvorenie" sub="Hráč ním zatvorí oznam manažéra v hornej časti hry. Ulož zmenu tlačidlom Uložiť v dolnej lište.">
    <Field id={m.id} name={m.name || "Manažér"} />
  </Card>;
}

const NAMES: Record<string, string> = {
  ...Object.fromEntries(LOCAL_MANAGERS.map((m) => [m.id, m.name])),
  cmpikerparker01: "PIKER PARKER",
};

export function AllCloseLabels({ list }: { list: CustomManager[] }) {
  const c = useContext(Context);
  const [open, setOpen] = useState(false);
  if (!c) return null;
  const items = new Map<string, string>(Object.keys(MANAGER_CLOSE_LABELS).map((id) => [id, NAMES[id] ?? id]));
  for (const m of list) items.set(m.id, m.name);
  return (
    <div className="cma-close-all">
      <Card title="Zatváracie tlačidlá manažérov" sub="Každý manažér má vlastný text tlačidla. Zmeny sa ukladajú spodnou lištou."
        action={<button type="button" className="pa-btn sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Skryť" : "Upraviť"}</button>}>
        {open ? <div className="cma-close-grid">{[...items].map(([id, name]) => <Field key={id} id={id} name={name} />)}</div> : null}
      </Card>
    </div>
  );
}
