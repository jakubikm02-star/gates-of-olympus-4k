import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "postcss";
import { createRng } from "./engine.ts";
import { PART_IDS, applyDrop, emptyKontraDrop, mergeKontraDrops, starterDeck } from "./deck.ts";
import { subtractKontraDrop } from "./bonus-kontra.ts";
import { kolesoWheel, playKoleso } from "./koleso.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const sheets = ["../../components/slot/koleso.css", "../../components/slot/koleso-studio-pc.css"].map(read);

type Node = { tag: string; classes: string[]; parent?: Node };
function node(tag: string, classes: string, parent?: Node): Node {
  return { tag, classes: classes.split(" ").filter(Boolean), parent };
}

/** Minimal matcher for the selectors used by the wheel banner and payout rows. */
function compound(el: Node, sel: string): boolean {
  const not = /:not\(([^)]*)\)/g;
  for (const m of sel.matchAll(not)) if (compound(el, m[1])) return false;
  const base = sel.replace(not, "");
  if (/[:\[\]*]/.test(base.replace(/:first-child/, ""))) return false;
  const tag = base.match(/^[a-z][a-z0-9]*/i)?.[0];
  if (tag && tag !== el.tag) return false;
  return [...base.matchAll(/\.([\w-]+)/g)].every((m) => el.classes.includes(m[1]));
}

function matches(el: Node, selector: string): boolean {
  const tokens = selector.trim().replace(/>/g, " > ").split(/\s+/);
  const walk = (cur: Node | undefined, i: number): boolean => {
    if (!cur || !compound(cur, tokens[i])) return false;
    if (i === 0) return true;
    if (tokens[i - 1] === ">") return walk(cur.parent, i - 2);
    for (let p = cur.parent; p; p = p.parent) if (walk(p, i - 1)) return true;
    return false;
  };
  return walk(el, tokens.length - 1);
}

function selectors(): string[] {
  const out: string[] = [];
  for (const css of sheets) parse(css).walkRules((r) => { out.push(...r.selectors.filter((s) => s.includes(".kn-banner") || s.includes(".kn-pay"))); });
  return out;
}

describe("Koleso nešťastia: zobrazenie získaného kontrabandu", () => {
  it("štýly nadpisov a výplat neprepisujú ikony, názvy ani počty kontrabandu", () => {
    const all = selectors();
    for (const layout of ["is-wide is-studio-169", "is-wide", "is-portrait"]) {
      const root = node("div", `kn-root ${layout}`);
      const frame = node("div", "kn-studio-frame", root);
      for (const kind of ["kontra", "courier", "x2", "extra", "bankrot", "tax", "exek", "lost"]) {
        const banner = node("div", `kn-banner is-${kind}`, frame);
        const title = node("b", "", banner);
        const icons = node("span", "kx-icons has-names kn-kx", banner);
        const card = node("span", "kx-card", icons);
        const item = node("span", "kx-item", card);
        const inner = [card, item, node("img", "", item), node("b", "kx-count", item), node("em", "kx-name", card)];
        for (const el of [icons, ...inner]) {
          assert.deepEqual(all.filter((s) => matches(el, s) && !(el === icons && s === ".kn-banner > .kn-kx")), [], `${layout}: ${kind} banner prepisuje ${el.tag}.${el.classes.join(".")}`);
        }
        assert.ok(all.some((s) => matches(title, s)), "nadpis banneru si zachová štýl");
      }
      const pay = node("div", "kn-pay", frame);
      const ul = node("ul", "", pay);
      const row = node("li", "is-on is-kontra", ul);
      const wrap = node("b", "", row);
      const icons = node("span", "kx-icons", wrap);
      const card = node("span", "kx-card", icons);
      const item = node("span", "kx-item", card);
      const count = node("b", "kx-count", item);
      assert.deepEqual(all.filter((s) => matches(count, s)), [], `${layout}: súhrn prepisuje počet kusov`);
      const moneyRow = node("li", "is-on", ul);
      assert.ok(all.some((s) => matches(node("b", "", moneyRow), s)), "suma vo výplate si zachová štýl");
    }
  });

  it("zobrazené odmeny zodpovedajú kontrabandu pripísanému do Zostavy", () => {
    for (const gold of [false, true]) {
      for (let seed = 1; seed <= 40; seed++) {
        const play = playKoleso(createRng(seed), { gold });
        let shown = emptyKontraDrop();
        for (const st of play.steps) {
          assert.equal(kolesoWheel(play.gold)[st.seg].kind, st.kind);
          if (st.kontra) shown = mergeKontraDrops(shown, st.kontra);
          if (st.bonusKontra) shown = mergeKontraDrops(shown, st.bonusKontra);
        }
        const base = subtractKontraDrop(play.kontraDrops, play.extraKontra);
        assert.deepEqual(shown, base);
        const before = starterDeck();
        const after = applyDrop(before, play.kontraDrops);
        for (const id of PART_IDS) {
          assert.equal(after.parts[id] - before.parts[id], (base.parts[id] ?? 0) + (play.extraKontra?.parts[id] ?? 0));
        }
        assert.equal(after.tokens - before.tokens, base.tokens + (play.extraKontra?.tokens ?? 0));

      }
    }
  });
});
