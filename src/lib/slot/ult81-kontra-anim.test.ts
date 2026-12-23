/**
 * ULT-81 · Regresný test: animácie získaného dieliku Kontrabandu vo všetkých bonusoch.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("ULT-81 Animácie získaného dieliku v bonusoch", () => {
  it("KontraIcons podporuje GPU-only animáciu (is-anim, kx-ring, kx-sheen, showNames, plusPrefix) a farby vzácnosti", () => {
    const src = read("../../components/slot/KontraIcons.tsx");
    assert.match(src, /partColor/);
    assert.match(src, /is-anim/);
    assert.match(src, /kx-ring/);
    assert.match(src, /kx-sheen/);
    assert.match(src, /showNames/);
    assert.match(src, /plusPrefix/);
  });

  it("styles.css definuje GPU keyframes kx-pop, kx-ring, kx-sheen, pk-kontra-in a prefers-reduced-motion", () => {
    const css = read("../../styles.css");
    assert.match(css, /@keyframes kx-pop/);
    assert.match(css, /@keyframes kx-ring/);
    assert.match(css, /@keyframes kx-sheen/);
    assert.match(css, /@keyframes pk-kontra-in/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.kx-item/);
  });

  it("Ž-BOX má vlastný reveal banner pre kontraOnly aj bundledKontra a animovaný súhrn", () => {
    const src = read("../../components/slot/ZboxBonus.tsx");
    assert.match(src, /if \(p\.kontraOnly && p\.kontra\)/);
    assert.match(src, /if \(p\.bundledKontra\)/);
    assert.match(src, /kind: "kontra"/);
    assert.match(src, /zb-banner-kx/);
    assert.match(src, /key=\{payStep >= 2 \? "on" : "off"\}/);
  });

  it("Koleso nešťastia animuje st.bonusKontra aj na val a vowel výsekoch + v súhrne", () => {
    const src = read("../../components/slot/KolesoBonus.tsx");
    const bonusMatches = src.match(/if \(st\.bonusKontra\)/g) ?? [];
    assert.ok(bonusMatches.length >= 2, "st.bonusKontra musí byť ošetrené aj vo val a vowel vetvách");
    assert.match(src, /showNames plusPrefix animate=\{!reduced\} className="kn-kx"/);
    assert.match(src, /key=\{payStep >= 3 \? "on" : "off"\}/);
  });

  it("Kontrola a Zvrátené karty majú animované odhalenie kontrabandu s prefers-reduced-motion", () => {
    const pick = read("../../components/slot/PickBonus.tsx");
    const zv = read("../../components/slot/ZvrateneBonus.tsx");
    const zvCss = read("../../components/slot/zvratene.css");
    assert.match(pick, /showNames plusPrefix className="pk-kx"/);
    assert.match(zv, /showNames plusPrefix animate=\{!reduced\} className="zv-kx"/);
    assert.match(zvCss, /@keyframes zv-kontra-in/);
    assert.match(zvCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.zv-sum-kontra/);
  });

  it("KontraRail má správne rare PartId, aktivuje is-hit, zobrazuje kr-drop-toast a fsTotal ukazuje kontraband", () => {
    const kr = read("../../components/slot/KontraRail.tsx");
    const slot = read("../../components/slot/SlotGame.tsx");
    assert.match(kr, /zlaty_rj45/);
    assert.match(kr, /pervitin/);
    assert.ok(!kr.includes('"titan"'), "neexistujúce ID titan nesmie byť v KontraRail");
    assert.match(kr, /fx \? " is-hit" : ""/);
    assert.match(kr, /kr-drop-toast/);
    assert.match(slot, /wb-kontra/);
  });
});
