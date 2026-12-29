/**
 * Zápis admin nastavení. Hra sama nič nezapisuje: transport dodá až samostatný admin ovládač
 * (src/admin), ktorý k volaniu pridá kľúč overovaný na serveri (park_admin_* RPC).
 */
export type AdminRpc = (name: string, body: Record<string, unknown>) => Promise<Response>;

let transport: AdminRpc | null = null;

declare const __PARK_PREVIEW__: boolean | undefined;
/** Náhľadové APK: číta skutočný stav, ale žiadny zápis neopustí zariadenie. */
export const PREVIEW_BUILD: boolean = typeof __PARK_PREVIEW__ !== "undefined" && __PARK_PREVIEW__ === true;
export const previewAllows = (name: string) => name === "park_admin_me";

export function setAdminTransport(fn: AdminRpc | null): void {
  transport = fn;
}

export const ADMIN_DENIED = "Server odmietol kľúč tejto aplikácie. Treba nové APK alebo chvíľu počkať.";

export async function adminRpc(name: string, body: Record<string, unknown> = {}): Promise<Response> {
  if (!transport) return new Response('{"message":"denied"}', { status: 403 });
  try {
    return await transport("park_admin_" + name, body);
  } catch {
    return new Response('{"message":"network"}', { status: 503 });
  }
}
