/** Most do Android aplikácie (admin-android). Kľúč je zabudovaný v APK, v zdrojovom kóde nie je. */
interface ParkNative {
  token(): string;
  saveFile(name: string, mime: string, text: string): void;
}
export const native: ParkNative | undefined = typeof window !== "undefined" ? (window as unknown as { ParkNative?: ParkNative }).ParkNative : undefined;
