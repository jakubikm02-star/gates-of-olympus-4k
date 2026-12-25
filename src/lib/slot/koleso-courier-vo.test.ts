/** ULT-139: KURIÉR v Kolese nešťastia má dve hlášky, striedajú sa; nová „Do toho mi volá kuriér“. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { KOLESO_COURIER_VO_KEYS, cueKeys, cueSrc, pickKolesoCourierVo } from "./audio.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("KOLESO: hlášky KURIÉRA", () => {
  it("nová hláška je v hre ako súbor a zvukový slot, stará ostáva", () => {
    assert.deepEqual([...KOLESO_COURIER_VO_KEYS], ["koleso_vo_courier", "koleso_vo_courier_vola"]);
    assert.equal(cueSrc("koleso_vo_courier"), "/sfx/koleso/vo-courier.mp3?v=k2");
    assert.equal(cueSrc("koleso_vo_courier_vola"), "/sfx/koleso/vo-courier-vola.mp3?v=k1");
    assert.ok(cueKeys().includes("koleso_vo_courier_vola"));
    for (const f of ["vo-courier.mp3", "vo-courier-vola.mp3"]) {
      const b = readFileSync(new URL(`../../../public/sfx/koleso/${f}`, import.meta.url));
      assert.ok(b.length > 1000, `${f} shipped`);
      const id3 = b.subarray(0, 3).toString("latin1") === "ID3";
      assert.ok(id3 || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), `${f} is mp3`);
    }
    assert.ok(existsSync(new URL("../../../public/sfx/koleso/vo-courier-vola.mp3", import.meta.url)));
    const settings = read("../../components/slot/Settings.tsx");
    assert.match(settings, /id: "koleso_vo_courier_vola", name:/);
    assert.match(settings, /id: "koleso_vo_courier", name: "Hláška: kuriér"/);
  });

  it("obe hlášky sa striedajú a výber nesiaha na herný rng", () => {
    const seq = Array.from({ length: 8 }, () => pickKolesoCourierVo(() => 0.9));
    for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], `repeat at ${i}`);
    assert.ok(seq.includes("koleso_vo_courier") && seq.includes("koleso_vo_courier_vola"));
    const audio = read("./audio.ts");
    assert.match(audio, /line === "courier" \? pickKolesoCourierVo\(\)/);
    const pick = audio.slice(audio.indexOf("export function pickKolesoCourierVo"), audio.indexOf("export function playKolesoVo"));
    assert.ok(!/createRng|rng\(/.test(pick), "pick must not use the game rng");
    const kb = read("../../components/slot/KolesoBonus.tsx");
    assert.match(kb, /courier: \{ who: "Kuriér Nezastihol", title: "KURIÉR", vo: "courier", pose: "point" \}/);
  });
});
