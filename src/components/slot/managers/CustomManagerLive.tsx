import { useEffect, useState, useSyncExternalStore } from "react";
import { CUSTOM_NOTICE_EVENT, customPickState, onCustomPick, type CustomNotice } from "@/lib/slot/custom-managers-live";
import { loadCustomManagers } from "@/lib/slot/custom-managers-sync";
import { CustomNoticeView } from "./CustomNoticeView";

const NONE: ReturnType<typeof customPickState> = [];
export const useCustomPick = () => useSyncExternalStore(onCustomPick, customPickState, () => NONE);

export function CustomPickNotice() {
  const last = useCustomPick().at(-1);
  return last ? <CustomNoticeView key={last.notice.key} n={last.notice} className="is-pick" /> : null;
}

export function CustomPickExtra() {
  const done = useCustomPick();
  return <>{done.map((d) => <div key={d.tileId} className="pk-fine-extra is-cm"><strong>{d.notice.title}</strong><small><img src={d.icon} alt="" draggable={false} />+{d.label}</small></div>)}</>;
}

export function CustomManagerHost() {
  const [n, setN] = useState<CustomNotice | null>(null);
  useEffect(() => {
    void loadCustomManagers();
    let t = 0;
    const on = (e: Event) => { setN((e as CustomEvent<CustomNotice>).detail); clearTimeout(t); t = window.setTimeout(() => setN(null), 3400); };
    window.addEventListener(CUSTOM_NOTICE_EVENT, on);
    return () => { clearTimeout(t); window.removeEventListener(CUSTOM_NOTICE_EVENT, on); };
  }, []);
  return n ? <div className="cmn-layer"><CustomNoticeView key={n.key} n={n} /></div> : null;
}
