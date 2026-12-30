import { ADMIN_DENIED, PREVIEW_BUILD, previewAllows, setAdminTransport } from "@/lib/slot/admin-rpc";
import { SUPA_ANON, SUPA_URL } from "@/lib/slot/game-config-api";
import { native } from "./native";

export interface Me { changed_at: string | null; audit: { id: number; at: string; action: string; detail: string }[] }

const token = native?.token() ?? "";
export const hasKey = token.length > 0;
let onDenied: () => void = () => {};
export const setOnDenied = (fn: () => void) => { onDenied = fn; };

export async function call(name: string, body: Record<string, unknown> = {}): Promise<Response> {
  if (PREVIEW_BUILD && !previewAllows(name)) return new Response('{"message":"preview"}', { status: 400 });
  const res = await fetch(`${SUPA_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, p_token: token }),
  });
  if ((res.status === 403 || res.status === 429) && (await res.clone().text()).includes("denied")) onDenied();
  return res;
}
setAdminTransport(call);

export class ApiError extends Error {}
export async function rpc<T>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try { res = await call("park_admin_" + op, body); } catch { throw new ApiError("Server neodpovedá. Skontroluj pripojenie."); }
  if (res.status === 403 || res.status === 429) throw new ApiError(ADMIN_DENIED);
  if (!res.ok) throw new ApiError("Server požiadavku odmietol.");
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}
