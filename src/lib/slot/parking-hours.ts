/** Dĺžka parkovania na pokute KONTROLY so správnym slovenským tvarom. */
export function formatParkingHours(hours: number): string {
  const value = Object.is(hours, -0) ? 0 : hours;
  const number = String(value).replace(".", ",");
  if (value === 1) return number + " hodina parkovania";
  if (!Number.isInteger(value) || (value >= 2 && value <= 4)) return number + " hodiny parkovania";
  return number + " hodín parkovania";
}
