import { setAdminTransport } from "@/lib/slot/admin-rpc";
import { SUPA_ANON, SUPA_URL } from "@/lib/slot/game-config-api";

const KEY = "parkizmus-admin-session";
export interface Me { codes: number; sessions: number; changed_at: string | null; audit: { id: number; at: string; action: string; detail: string }[] }

/** Lokálny náhľad bez servera. V produkčnom builde je natvrdo vypnutý. */
export const DEMO = import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1";

let token = "";
let onExpired: () => void = () => {};
export const setOnExpired = (fn: () => void) => { onExpired = fn; };

export function storedToken(): string {
  if (DEMO) return "demo";
  try { return localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ""; } catch { return ""; }
}
export function keepToken(t: string, remember?: boolean) {
  token = t;
  if (DEMO) return;
  try {
    const long = remember ?? Boolean(localStorage.getItem(KEY));
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    if (t) (long ? localStorage : sessionStorage).setItem(KEY, t);
  } catch { /* memory only */ }
}

let demoRev = 0;
const demoAudit: Me["audit"] = [{ id: 1, at: new Date().toISOString(), action: "login", detail: "" }];
function demo(name: string, body: Record<string, unknown>): Response {
  const ok = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  const op = name.replace("park_admin_", "");
  if (op === "me") return ok({ codes: 8, sessions: 1, changed_at: demoAudit[demoAudit.length - 1]!.at, audit: demoAudit });
  if (op === "new_codes") return ok(Array.from({ length: 8 }, (_, i) => `DEMO0-0000${i}-00000-00000`));
  if (op === "change_password") return ok({ token: "demo" });
  demoAudit.unshift({ id: demoAudit.length + 1, at: new Date().toISOString(), action: op, detail: String(body.p_key ?? "") });
  if (op === "config_put") return ok(++demoRev);
  return ok(1);
}

async function post(name: string, body: Record<string, unknown>): Promise<Response> {
  if (DEMO) return demo(name, body);
  return fetch(`${SUPA_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function call(name: string, body: Record<string, unknown> = {}): Promise<Response> {
  const res = await post(name, { ...body, p_token: token });
  if (!res.ok && (await res.clone().text()).includes("denied")) { keepToken(""); onExpired(); }
  return res;
}
setAdminTransport(call);

export class ApiError extends Error {}
export async function rpc<T>(op: string, body: Record<string, unknown> = {}, auth = true): Promise<T> {
  let res: Response;
  try { res = await (auth ? call : post)("park_admin_" + op, body); } catch { throw new ApiError("Server neodpovedá. Skontroluj pripojenie."); }
  if (res.status === 404) throw new ApiError("Ovládač ešte nie je na serveri zapnutý (chýba migrácia databázy).");
  if (!res.ok) throw new ApiError("Server požiadavku odmietol.");
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const AUTH_ERRORS: Record<string, string> = {
  bad: "Nesprávne heslo.",
  locked: "Priveľa pokusov. Skús to o 15 minút alebo použi záložný kód.",
  setup: "Heslo ešte nie je nastavené. Použi jednorazový kód.",
  weak: "Heslo musí mať 10 až 72 znakov.",
};
