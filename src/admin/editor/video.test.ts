import test from "node:test";
import assert from "node:assert/strict";
import { inspectTracks, isVideoFile, SOUND_ACCEPT } from "./video.ts";

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const n = 8 + parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n);
  new DataView(out.buffer).setUint32(0, n);
  out.set(new TextEncoder().encode(type), 4);
  let p = 8;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}
function mp4(handlers: string[]): Blob {
  const tracks = handlers.map(h => {
    const d = new Uint8Array(12); d.set(new TextEncoder().encode(h), 8);
    return box("trak", box("mdia", box("hdlr", d)));
  });
  // moov môže byť aj za samotnými dátami.
  return new Blob([box("ftyp"), box("mdat", new Uint8Array(20)), box("moov", ...tracks)] as BlobPart[]);
}
function ebml(id: number[], ...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(id.length + 2 + n);
  out.set(id); out[id.length] = 0x40 | (n >> 8); out[id.length + 1] = n & 255;
  let p = id.length + 2;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}
function mkv(types: number[]): Blob {
  const entries = types.map(t => ebml([0xae], ebml([0x83], new Uint8Array([t]))));
  const seg = ebml([0x18, 0x53, 0x80, 0x67], ebml([0x16, 0x54, 0xae, 0x6b], ...entries));
  // Neznáma dĺžka segmentu, akú používajú nahrávky z prehliadača.
  return new Blob([ebml([0x1a, 0x45, 0xdf, 0xa3]), seg.subarray(0, 4), new Uint8Array([1, 255, 255, 255, 255, 255, 255, 255]), seg.subarray(6)] as BlobPart[]);
}

test("rozpozná video a zachová zvukové súbory", () => {
  for (const name of ["a.mp4", "a.MOV", "a.mkv", "a.webm"]) {
    assert.equal(isVideoFile({ name, type: "" }), true);
    assert.ok(SOUND_ACCEPT.includes("." + name.split(".")[1].toLowerCase()));
  }
  for (const name of ["a.mp3", "a.wav", "a.m4a", "a.ogg", "a.flac"]) assert.equal(isVideoFile({ name, type: "" }), false);
  assert.equal(isVideoFile({ name: "a.webm", type: "audio/webm" }), false);
});

test("číta stopy MP4, MOV, WebM a MKV", async () => {
  for (const f of [
    async () => inspectTracks(mp4(["vide", "soun"])),
    async () => inspectTracks(mkv([1, 2])),
  ]) assert.deepEqual(await f(), { audio: true, video: true });
  assert.deepEqual(await inspectTracks(mp4(["vide"])), { audio: false, video: true });
  assert.deepEqual(await inspectTracks(mkv([1])), { audio: false, video: true });
  assert.deepEqual(await inspectTracks(mkv([2])), { audio: true, video: false });
  assert.equal(await inspectTracks(new Blob(["poškodený súbor"])), null);
  assert.equal(await inspectTracks(mp4(["vide"]).slice(0, 20)), null);
});
