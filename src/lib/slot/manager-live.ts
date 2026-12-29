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
} from "./managers";

export const MANAGER_FLASH_EVENT = "parkizmus:manager-flash";

export function flashManager(role: ManagerRole, character: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MANAGER_FLASH_EVENT, { detail: { role, character } }));
}

function activeCharacter(role: ManagerRole): string {
  const list = roleContributions(loadManagers(), role);
  return list[0]?.version.character ?? "";
}

export function liveMoneyMultiplier(): number {
  return moneyMultiplier(loadManagers());
}

/** Šanca aktívnej Magdy od vedľa premeniť negatívnu plechovku. */
export function liveMagdaFlipChance(): number {
  return magdaFlipChance(loadManagers());
}

export function liveContrabandBonus(): number {
  return contrabandDropChanceBonus(loadManagers());
}

export function liveProDoubleChance(): number {
  return proDoubleChance(loadManagers());
}

export function liveTicketExtra(): boolean {
  return rollTicketExtraStep(loadManagers(), Math.random);
}

export function liveBonusWinMultiplier(): number {
  const list = roleContributions(loadManagers(), "bonusy").filter((c) => c.version.character === "prednosta");
  const bonus = list.reduce((a, c) => a + c.bonus, 0);
  return Math.round((1 + bonus) * 10000) / 10000;
}

export function liveVersusHpMultiplier(): number {
  return Math.round((1 + versusHpBonus(loadManagers())) * 10000) / 10000;
}

export function liveVersusDamageMultiplier(): number {
  return Math.round((1 + versusDamageBonus(loadManagers())) * 10000) / 10000;
}

/** Šanca aktívneho Separa zastaviť hit Finančnej správy. 0, keď Separ nie je aktívny. */
export function liveSeparCancelChance(): number {
  return roleBonus(loadManagers(), "zasah");
}

export function liveRoleCharacter(role: ManagerRole): string {
  return activeCharacter(role);
}
