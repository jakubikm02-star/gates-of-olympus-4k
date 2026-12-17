/**
 * ULT-56: mobilný kompaktný panel aktívneho tiketu – jeden rotujúci slot pre menej dôležité údaje.
 * Stále viditeľné ostávajú iba podstatné údaje (priebeh a cieľ / odmena tiketu). Čistý zisk, názov tiketu
 * a zostávajúce točenia sa striedajú v jednom slote každých 5 s, aby nič nepretŕčalo ani sa neorezalo.
 */
export type TicketRotKey = "profit" | "name" | "clock";

export interface TicketRotItem {
  key: TicketRotKey;
  text: string;
}

export const TICKET_ROT_MS = 5000;

/** Poradie rotácie: čistý zisk → názov tiketu → zostávajúce točenia. Prázdne údaje sa vynechajú. */
export function ticketRotItems(input: { profit?: string | null; name?: string | null; clock?: string | null }): TicketRotItem[] {
  const out: TicketRotItem[] = [];
  const profit = input.profit?.trim();
  const name = input.name?.trim();
  const clock = input.clock?.trim();
  if (profit) out.push({ key: "profit", text: profit });
  if (name) out.push({ key: "name", text: name });
  if (clock) out.push({ key: "clock", text: clock });
  return out;
}

/** Index položky v čase (krok každých TICKET_ROT_MS), stabilný voči re-renderom – závisí len od času. */
export function ticketRotIndex(step: number, count: number): number {
  if (count <= 0) return 0;
  return ((step % count) + count) % count;
}
