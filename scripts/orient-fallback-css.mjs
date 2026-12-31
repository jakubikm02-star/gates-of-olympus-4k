/**
 * CSS fallback zámku otočenia: vygeneruje varianty pravidiel pre html[data-olock-css="portrait|landscape"],
 * kde je <body> otočené o 90°. @media s rozmermi / orientáciou sa vyhodnotia podľa efektívneho (otočeného)
 * viewportu a jednotky vw/vh sa prepočítajú na --ol-w / --ol-h (efektívna šírka / výška).
 */
import postcss from "postcss";

const FORCES = ["portrait", "landscape"];

function splitTop(s, sep = ",") {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === sep && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const LEN = (v) => {
  const m = /^([\d.]+)(px)?$/.exec(v.trim());
  return m ? parseFloat(m[1]) : null;
};

function evalCond(cond, force, dw, dh) {
  let c = cond.trim().toLowerCase();
  let neg = false;
  if (c.startsWith("not ")) { neg = true; c = c.slice(4).trim(); }
  c = c.replace(/^only\s+/, "");
  while (c.startsWith("(") && c.endsWith(")")) {
    let depth = 0, ok = true;
    for (let i = 0; i < c.length; i++) {
      if (c[i] === "(") depth++;
      if (c[i] === ")") depth--;
      if (depth === 0 && i < c.length - 1) { ok = false; break; }
    }
    if (!ok) break;
    c = c.slice(1, -1).trim();
  }
  if (/\bor\b/.test(c)) return null;
  const parts = c.split(/\band\b/).map((p) => p.trim().replace(/^\(|\)$/g, "").trim()).filter(Boolean);
  const ew = dh; // fallback aktívny len pri nezhode → efektívne rozmery prehodené
  const eh = dw;
  let res = true;
  for (const p of parts) {
    if (/^(all|screen)$/.test(p)) continue;
    if (p === "print") { res = false; continue; }
    let m;
    if ((m = /^orientation\s*:\s*(portrait|landscape)$/.exec(p))) { res = res && m[1] === force; continue; }
    if ((m = /^(min-|max-)?(width|height)\s*:\s*(.+)$/.exec(p))) {
      const val = LEN(m[3]);
      if (val == null) return null;
      const size = m[2] === "width" ? ew : eh;
      res = res && (m[1] === "min-" ? size >= val : m[1] === "max-" ? size <= val : size === val);
      continue;
    }
    if ((m = /^(width|height)\s*(<=|>=|<|>)\s*(.+)$/.exec(p))) {
      const val = LEN(m[3]);
      if (val == null) return null;
      const size = m[1] === "width" ? ew : eh;
      res = res && (m[2] === "<=" ? size <= val : m[2] === ">=" ? size >= val : m[2] === "<" ? size < val : size > val);
      continue;
    }
    if ((m = /^(.+)\s*(<=|>=|<|>)\s*(width|height)$/.exec(p))) {
      const val = LEN(m[1]);
      if (val == null) return null;
      const size = m[3] === "width" ? ew : eh;
      res = res && (m[2] === "<=" ? val <= size : m[2] === ">=" ? val >= size : m[2] === "<" ? val < size : val > size);
      continue;
    }
    if (/aspect-ratio/.test(p)) return null;
  }
  return neg ? !res : res;
}

function deviceSizes(force) {
  const sizes = [];
  for (let a = 240; a <= 1400; a += 10) for (let b = a + 10; b <= 1600; b += 10) {
    if (force === "portrait") sizes.push([b, a]);
    else sizes.push([a, b]);
  }
  return sizes;
}

/** Prehodí width<->height v dotaze (fallback = prehodené rozmery) a zahodí orientation (vyhodnotí sa zvlášť). */
function convertQuery(q) {
  let c = q.trim();
  if (/^not\b/i.test(c) || /\bor\b/i.test(c)) return null;
  const parts = c.split(/\band\b/i).map((p) => p.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const low = p.toLowerCase().replace(/^\(|\)$/g, "").trim();
    if (/^orientation\s*:/.test(low)) continue;
    if (/^(all|screen|only screen)$/.test(low)) continue;
    if (/(^|[\s(-])(min-|max-)?(width|height)\b/.test(low) && !/device|segments/.test(low)) {
      out.push(p.replace(/width|height/g, (s) => (s === "width" ? "height" : "width")));
      continue;
    }
    out.push(p);
  }
  return out.length ? out.join(" and ") : "all";
}

function mediaVariants(params, force) {
  const queries = splitTop(params);
  const sizes = deviceSizes(force);
  let always = false;
  const conds = new Set();
  for (const q of queries) {
    let t = 0, f = 0, unknown = false;
    for (const [dw, dh] of sizes) {
      const r = evalCond(q, force, dw, dh);
      if (r === true) t++; else if (r === false) f++; else unknown = true;
    }
    if (unknown) return { kind: "keep" };
    if (t && !f) { always = true; continue; }
    if (!t && f) continue;
    const conv = convertQuery(q);
    if (conv == null) return { kind: "keep" };
    conds.add(conv);
  }
  if (always) return { kind: "keep" };
  if (conds.size === 0) return { kind: "drop" };
  return { kind: "cond", params: [...conds].join(", ") };
}

const UNIT = /(?<![\w.#-])(\d*\.?\d+)(dvw|svw|lvw|vw|dvh|svh|lvh|vh|vmin|vmax)\b/g;
function rewriteUnits(v) {
  return v.replace(UNIT, (_, n, u) => {
    const k = +(parseFloat(n) / 100).toFixed(6);
    if (/vw$/.test(u)) return "calc(var(--ol-w) * " + k + ")";
    if (/vh$/.test(u)) return "calc(var(--ol-h) * " + k + ")";
    if (u === "vmin") return "calc(min(var(--ol-w), var(--ol-h)) * " + k + ")";
    return "calc(max(var(--ol-w), var(--ol-h)) * " + k + ")";
  });
}

function prefixSelector(sel, force) {
  const p = 'html[data-olock-css="' + force + '"]';
  return splitTop(sel).map((s) => {
    if (/^(html|:root)\b/.test(s)) return s.replace(/^(html|:root)/, p);
    return p + " " + s;
  }).join(", ");
}

export function buildFallbackCss(cssText) {
  const src = postcss.parse(cssText);
  const out = postcss.root();
  for (const force of FORCES) {
    const clone = src.clone();
    const walk = (container) => {
      if (!container.nodes) { console.error("NONODES", container.type, container.name); return; }
      for (const node of [...container.nodes]) {
        if (node.type === "atrule") {
          const name = node.name.toLowerCase();
          if (name === "media") {
            const st = mediaVariants(node.params, force);
            if (st.kind === "drop") { node.remove(); continue; }
            walk(node);
            if (!node.nodes || node.nodes.length === 0) { node.remove(); continue; }
            if (st.kind === "keep") node.replaceWith(...node.nodes);
            else node.params = st.params;
          } else if (name === "container" && node.params.trim().split(/[( ]/)[0] === "mgr") {
            // Kópia pre zamknutú orientáciu platí iba pri zamknutej orientácii.
            walk(node);
            if (!node.nodes || node.nodes.length === 0) { node.remove(); continue; }
          } else if (name === "supports" || name === "layer") {
            walk(node);
          }
        } else if (node.type === "rule") {
          node.selector = prefixSelector(node.selector, force);
          node.walkDecls((d) => { if (/v(w|h|min|max)\b/.test(d.value)) d.value = rewriteUnits(d.value); });
        }
      }
    };
    walk(clone);
    out.append(...clone.nodes);
  }
  return out.toString();
}

export function orientFallbackPlugin() {
  return {
    name: "parkizmus-orient-fallback-css",
    enforce: "post",
    generateBundle(_, bundle) {
      for (const [file, chunk] of Object.entries(bundle)) {
        if (chunk.type === "asset" && file.endsWith(".css")) {
          const css = typeof chunk.source === "string" ? chunk.source : Buffer.from(chunk.source).toString();
          try { chunk.source = css + "\n/* orient-lock CSS fallback */\n" + buildFallbackCss(css); } catch (e) { console.error("OLFAIL", file, css.length, e.message); throw e; }
        }
      }
    },
  };
}
