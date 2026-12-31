import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { describe, it } from "node:test";
import { SOUND_EVENT_IDS, SOUND_EVENTS } from "./sound-events.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("KONTROLA · Anime POV reward screen", () => {
  it("registruje zvukové sloty ev_kontrola_slam a ev_kontrola_glass v SOUND_EVENTS", () => {
    assert.ok(SOUND_EVENT_IDS.includes("ev_kontrola_slam"));
    assert.ok(SOUND_EVENT_IDS.includes("ev_kontrola_glass"));
    const slam = SOUND_EVENTS.find((e) => e.id === "ev_kontrola_slam");
    const glass = SOUND_EVENTS.find((e) => e.id === "ev_kontrola_glass");
    assert.equal(slam?.group, "KONTROLA (PAAS)");
    assert.equal(glass?.group, "KONTROLA (PAAS)");
  });

  it("audio.ts exportuje playKontrolaSlam a playKontrolaGlass cez playEvent", () => {
    const src = read("./audio.ts");
    assert.ok(src.includes("export function playKontrolaSlam()"));
    assert.ok(src.includes('playEvent("ev_kontrola_slam"'));
    assert.ok(src.includes("export function playKontrolaGlass()"));
    assert.ok(src.includes('playEvent("ev_kontrola_glass"'));
  });

  it("KontrolaPovScene podporuje 4 anime fázy, preskočenie ťuknutím, prefers-reduced-motion a zvukové háčiky", () => {
    const src = read("../../components/slot/KontrolaPovScene.tsx");
    const css = read("../../components/slot/kontrola-pov.css");
    assert.ok(src.includes("01-approach.webp"));
    assert.ok(src.includes("02-windup.webp"));
    assert.ok(src.includes("03-slam.webp"));
    assert.ok(src.includes("04-handoff.webp"));
    assert.ok(src.includes("prefers-reduced-motion: reduce"));
    assert.ok(src.includes("skipToHandoff"));
    assert.ok(src.includes("playKontrolaSlam()"));
    assert.ok(src.includes("playKontrolaGlass()"));
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"));
  });

  it("všetky 4 WebP assety existujú v public/kontrola-pov", () => {
    for (const f of ["01-approach.webp", "02-windup.webp", "03-slam.webp", "04-handoff.webp"]) {
      const p = new URL(`../../../public/kontrola-pov/${f}`, import.meta.url);
      assert.ok(existsSync(p), `Chýba asset ${f}`);
    }
  });

  it("PickBonus používa KontrolaPovScene pre pokutu a zachováva odmeny", () => {
    const pick = read("../../components/slot/PickBonus.tsx");
    assert.ok(pick.includes("<KontrolaPovScene"));
    assert.ok(pick.includes("PRIJÍMAM POKUTU"));
    assert.ok(pick.includes("<KontrolaTicket"));
    assert.ok(!pick.includes("pk-pov-card"));
    const tk = read("../../components/slot/KontrolaTicket.tsx");
    assert.ok(tk.includes("KONTRABAND NA POKUTE"));
    assert.ok(tk.includes("ZLATÝ BALÍK"));
    assert.ok(tk.includes("+ EXTRA KONTRABAND Z POLÍČOK"));
    assert.ok(tk.includes("<CustomPickExtra />"));
    assert.ok(tk.includes("matrix3d("));
  });

  it("lístok v ruke mení pečiatku podľa výsledku", () => {
    const tk = read("../../components/slot/KontrolaTicket.tsx");
    assert.ok(tk.includes('if (cash <= 0) return "odtah"'));
    assert.ok(tk.includes("VYSOKÁ"));
    assert.ok(tk.includes("ODŤAH"));
    assert.ok(tk.includes("tentoraz len"));
  });
  it("prsty kontrolóra sú nad lístkom vo všetkých fázach a hodnoty sú písané fixkou", () => {
    const tk = read("../../components/slot/KontrolaTicket.tsx");
    const css = read("../../components/slot/kontrola-pov.css");
    for (const n of ["01", "02", "03", "04"]) {
      assert.ok(tk.includes("/kontrola-pov/" + n + "-grip.webp"));
      assert.ok(existsSync(new URL("../../../public/kontrola-pov/" + n + "-grip.webp", import.meta.url)));
    }
    assert.ok(css.includes('"/kontrola-pov/caveat-brush-sk.woff"'));
    assert.ok(existsSync(new URL("../../../public/kontrola-pov/caveat-brush-sk.woff", import.meta.url)));
    assert.ok(tk.includes("pk-tk-ink"));
    assert.ok(tk.includes("Podpis kontrolóra"));
  });
});
