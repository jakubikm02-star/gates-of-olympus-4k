import { useEffect, useSyncExternalStore } from "react";
import { customPickState, onCustomPick } from "@/lib/slot/custom-managers-live";
import { ManagerPopupHost } from "./ManagerPopups";
import { loadCustomManagers } from "@/lib/slot/custom-managers-sync";

const NONE: ReturnType<typeof customPickState> = [];
export const useCustomPick = () => useSyncExternalStore(onCustomPick, customPickState, () => NONE);

export function CustomPickExtra() {
  const done = useCustomPick();
  return <>{done.map((d) => <div key={d.tileId} className="pk-fine-extra is-cm"><strong>{d.notice.title}</strong><small><img src={d.icon} alt="" draggable={false} />+{d.label}</small></div>)}</>;
}

export function CustomManagerHost() {
  useEffect(() => { void loadCustomManagers(); }, []);
  return <ManagerPopupHost />;
}
