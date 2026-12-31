/** Kontroluje iba metadáta kontajnera (MP4/MOV alebo WebM/MKV), nič neodosiela. */
export interface Tracks { audio: boolean; video: boolean }
export type FileMeta = { name: string; type: string };

const tail = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();

export function isVideoFile(f: FileMeta): boolean {
  const type = (f.type || "").toLowerCase(), ext = tail(f.name);
  if (type.startsWith("audio/")) return false;
  if (type.startsWith("video/")) return true;
  return ["mp4", "m4v", "mov", "mkv", "webm", "3gp"].includes(ext);
}

export const SOUND_ACCEPT = "audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac,.opus,video/mp4,video/webm,video/quicktime,video/x-matroska,video/*,.mp4,.m4v,.mov,.mkv";

async function bytes(f: Blob, a: number, n: number): Promise<Uint8Array> {
  return new Uint8Array(await f.slice(a, Math.min(f.size, a + n)).arrayBuffer());
}
const view = (u: Uint8Array) => new DataView(u.buffer, u.byteOffset, u.byteLength);
const str = (u: Uint8Array, a: number, n = 4) => String.fromCharCode(...u.subarray(a, a + n));

async function mp4(f: Blob): Promise<Tracks | null> {
  const t: Tracks = { audio: false, video: false };
  let found = false, handlers = 0, count = 0;
  async function walk(start: number, end: number, level: number): Promise<boolean> {
    let p = start;
    while (p + 8 <= end) {
      if (++count > 100000) return false;
      const h = await bytes(f, p, 16);
      if (h.length < 8) return false;
      const v = view(h);
      let size = v.getUint32(0), head = 8;
      const kind = str(h, 4);
      if (size === 1) {
        if (h.length < 16) return false;
        size = Number(v.getBigUint64(8)); head = 16;
      } else if (size === 0) size = end - p;
      if (!Number.isSafeInteger(size) || size < head || p + size > end) return false;
      const a = p + head, b = p + size;
      const next = ["", "moov", "trak", "mdia"];
      if (level < 3 && kind === next[level + 1]) {
        if (kind === "moov") found = true;
        if (!(await walk(a, b, level + 1))) return false;
      } else if (level === 3 && kind === "hdlr") {
        const d = await bytes(f, a, 12);
        if (d.length < 12) return false;
        const handler = str(d, 8);
        handlers++;
        if (handler === "soun") t.audio = true;
        if (handler === "vide") t.video = true;
      }
      p = b;
    }
    return true;
  }
  const ok = await walk(0, f.size, 0);
  // Ak sme našli zvuk, prerušenie zvyšku súboru na tomto zistení nič nemení.
  if (t.audio) return t;
  return ok && found && handlers > 0 ? t : null;
}

async function matroska(f: Blob): Promise<Tracks | null> {
  const t: Tracks = { audio: false, video: false };
  let found = false, count = 0;
  const SEG = 0x18538067, TRACKS = 0x1654ae6b, ENTRY = 0xae, TYPE = 0x83;
  async function walk(start: number, end: number, level: number): Promise<boolean> {
    let p = start;
    while (p < end) {
      if (++count > 100000) return false;
      const h = await bytes(f, p, 12);
      if (h.length < 2 || !h[0]) return false;
      let il = 1;
      while (il <= 4 && !(h[0] & (0x80 >> (il - 1)))) il++;
      if (il > 4 || h.length <= il || !h[il]) return false;
      let id = 0;
      for (let i = 0; i < il; i++) id = id * 256 + h[i];
      let sl = 1;
      while (sl <= 8 && !(h[il] & (0x80 >> (sl - 1)))) sl++;
      if (sl > 8 || h.length < il + sl) return false;
      let size = h[il] & (0xff >> sl), unknown = size === (0xff >> sl);
      for (let i = 1; i < sl; i++) {
        size = size * 256 + h[il + i];
        if (h[il + i] !== 0xff) unknown = false;
      }
      const a = p + il + sl, b = unknown ? end : a + size;
      if (!Number.isSafeInteger(b) || b < a || b > end) return false;
      const next = [SEG, TRACKS, ENTRY];
      if (level < 3 && id === next[level]) {
        if (id === TRACKS) found = true;
        if (!(await walk(a, b, level + 1))) return false;
        if (id === TRACKS) return true;
      } else if (level === 3 && id === TYPE) {
        const d = await bytes(f, a, Math.min(4, b - a));
        let n = 0;
        for (const x of d) n = n * 256 + x;
        if (n === 2) t.audio = true;
        if (n === 1) t.video = true;
      }
      p = b;
    }
    return true;
  }
  const ok = await walk(0, f.size, 0);
  if (t.audio) return t;
  return ok && found ? t : null;
}

/** null = kontajner sa nedá spoľahlivo prečítať; rozhodne potom dekodér. */
export async function inspectTracks(f: Blob): Promise<Tracks | null> {
  try {
    const h = await bytes(f, 0, 8);
    if (h.length >= 4 && h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3) return await matroska(f);
    if (h.length >= 8) {
      const k = str(h, 4);
      if (["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(k)) return await mp4(f);
    }
  } catch { /* skúsi sa priame dekódovanie */ }
  return null;
}
