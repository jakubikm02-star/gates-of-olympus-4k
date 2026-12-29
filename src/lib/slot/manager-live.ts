/** Live manager modifiers from the player's stored collection. */
import {
  loadManagers,
  magdaFlipChance,
  moneyMultiplier,
  contrabandDropChanceBonus,
  proDoubleChance,
  rollTicketExtraStep,
  roleContributions,
  roleBonus,
  versusHpBonus,
  versusDamageBonus,
  type ManagerRole,
} from "./managers.ts";
import { clearCustomHit, customBonusWin, customBoostFired, customContraband, customLastHit, customMoneyBonus, customRoll, customVersusDmg, customVersusHp, customVersusWho } from "./custom-managers-live.ts";

const r4 = (x: number) => Math.round(x * 10000) / 10000;

export const MANAGER_FLASH_EVENT = "parkizmus:manager-flash";

export function flashManager(role: ManagerRole, character: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MANAGER_FLASH_EVENT, { detail: { role, character } }));
}

function activeCharacter(role: ManagerRole): string {
  const list = roleContributions(loadManagers(), role);
  const own = list[0]?.version.character ?? "";
  // ULT-204: vlastní manažéri sa pripočítavajú zvlášť.
  if (role === "peniaze") { const c = customBoostFired("peniaze"); return own || c; }
  if (role === "bonusy") { const c = customBoostFired("bonus"); return own || c; }
  if (role === "tikety" || role === "pro_zber") return customLastHit() || own;
  if (role === "versus") return own || customVersusWho();
  return own;
}

export function liveMoneyMultiplier(): number {
  const c = customMoneyBonus();
  const m = moneyMultiplier(loadManagers());
  return c ? r4(m + c) : m;
}

/** Šanca aktívnej Magdy od vedľa premeniť negatívnu plechovku. */
export function liveMagdaFlipChance(): number {
  return magdaFlipChance(loadManagers());
}

export function liveContrabandBonus(): number {
  const c = customContraband();
  const m = contrabandDropChanceBonus(loadManagers());
  return c ? Math.min(1, m + c) : m;
}

/** Bez vlastných manažérov (odmeny z Versus). */
export function liveBuiltinContrabandBonus(): number {
  return contrabandDropChanceBonus(loadManagers());
}

export function liveProDoubleChance(): number {
  return proDoubleChance(loadManagers());
}

export function liveTicketExtra(): boolean {
  clearCustomHit();
  return rollTicketExtraStep(loadManagers(), Math.random) || customRoll("tiket");
}

export function liveBonusWinMultiplier(): number {
  const list = roleContributions(loadManagers(), "bonusy").filter((c) => c.version.character === "prednosta");
  const bonus = list.reduce((a, c) => a + c.bonus, 0);
  return Math.round((1 + bonus + customBonusWin()) * 10000) / 10000;
}

export function liveVersusHpMultiplier(): number {
  return Math.round((1 + versusHpBonus(loadManagers()) + customVersusHp()) * 10000) / 10000;
}

export function liveVersusDamageMultiplier(): number {
  return Math.round((1 + versusDamageBonus(loadManagers()) + customVersusDmg()) * 10000) / 10000;
}

/** Šanca aktívneho Separa zastaviť hit Finančnej správy. 0, keď Separ nie je aktívny. */
export function liveSeparCancelChance(): number {
  return roleBonus(loadManagers(), "zasah");
}

export function liveRoleCharacter(role: ManagerRole): string {
  return activeCharacter(role);
}
