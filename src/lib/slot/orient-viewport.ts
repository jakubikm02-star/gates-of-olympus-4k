/**
 * Efektívny viewport pri CSS fallbacku zámku otočenia.
 * Keď je <body> otočené o 90°, JS čítajúci window.innerWidth/innerHeight, visualViewport či
 * getBoundingClientRect musí dostať súradnice v otočenom (lokálnom) systéme body.
 * Bez aktívneho fallbacku sa nič nemení.
 */

export type Rot = 0 | 90 | -90;

let rot: Rot = 0;
let effW = 0;
let effH = 0;
const listeners = new Set<() => void>();

export function fallbackRot(): Rot {
  return rot;
}

export function onFallbackChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Bod z obrazovky (client súradnice) do lokálnych súradníc otočeného body. */
export function toLocal(x: number, y: number): { x: number; y: number } {
  if (rot === 90) return { x: y, y: effH - x };
  if (rot === -90) return { x: effW - y, y: x };
  return { x, y };
}

function rawW() {
  return nat.innerWidth.call(window);
}
function rawH() {
  return nat.innerHeight.call(window);
}

type Getter = (this: unknown) => number;
const nat: Record<string, Getter> = {};
let installed = false;

function patchGetter(obj: object, prop: string, fn: (orig: number, self: unknown) => number) {
  let proto: object | null = obj;
  let desc: PropertyDescriptor | undefined;
  while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, prop))) proto = Object.getPrototypeOf(proto);
  if (!desc || !desc.get) return;
  const get = desc.get as Getter;
  nat[prop + "@" + (obj === window ? "w" : "o")] = get;
  Object.defineProperty(proto, prop, {
    configurable: true,
    enumerable: desc.enumerable,
    get(this: unknown) {
      const v = get.call(this);
      return rot === 0 ? v : fn(v, this);
    },
  });
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const W = window as unknown as Record<string, unknown>;
  const iw = Object.getOwnPropertyDescriptor(window, "innerWidth") ?? Object.getOwnPropertyDescriptor(Window.prototype, "innerWidth");
  const ih = Object.getOwnPropertyDescriptor(window, "innerHeight") ?? Object.getOwnPropertyDescriptor(Window.prototype, "innerHeight");
  if (iw?.get && ih?.get) {
    nat.innerWidth = iw.get as Getter;
    nat.innerHeight = ih.get as Getter;
    const target = Object.getOwnPropertyDescriptor(window, "innerWidth") ? window : Window.prototype;
    Object.defineProperty(target, "innerWidth", { configurable: true, get() { const w = (nat.innerWidth as Getter).call(this); return rot === 0 ? w : effW; } });
    Object.defineProperty(target, "innerHeight", { configurable: true, get() { const h = (nat.innerHeight as Getter).call(this); return rot === 0 ? h : effH; } });
  }
  void W;

  const vv = window.visualViewport;
  if (vv) {
    for (const p of ["width", "height"] as const) {
      let proto: object | null = vv;
      let desc: PropertyDescriptor | undefined;
      while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, p))) proto = Object.getPrototypeOf(proto);
      if (!desc?.get || !proto) continue;
      const get = desc.get;
      Object.defineProperty(proto, p, {
        configurable: true,
        get(this: unknown) {
          const v = get.call(this) as number;
          return rot === 0 ? v : p === "width" ? effW : effH;
        },
      });
    }
  }

  const ep = Element.prototype as unknown as { getBoundingClientRect: () => DOMRect; getClientRects: () => DOMRectList };
  const gbr = ep.getBoundingClientRect;
  const mk = (r: DOMRect) => {
    if (rot === 0) return r;
    const a = toLocal(r.left, r.top);
    const b = toLocal(r.right, r.bottom);
    const left = Math.min(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const right = Math.max(a.x, b.x);
    const bottom = Math.max(a.y, b.y);
    return new DOMRect(left, top, right - left, bottom - top);
  };
  ep.getBoundingClientRect = function () {
    return mk(gbr.call(this));
  };
  const gcr = ep.getClientRects;
  ep.getClientRects = function () {
    const list = gcr.call(this);
    if (rot === 0) return list;
    const arr = Array.from(list).map(mk);
    return Object.assign(arr, { item: (i: number) => arr[i] ?? null }) as unknown as DOMRectList;
  };

  // html/body clientWidth používa use-shell pre šírku
  for (const p of ["clientWidth", "clientHeight"] as const) {
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, p);
    if (!desc?.get) continue;
    const get = desc.get;
    Object.defineProperty(Element.prototype, p, {
      configurable: true,
      get(this: Element) {
        const v = get.call(this) as number;
        if (rot === 0) return v;
        if (this !== document.documentElement && this !== document.body) return v;
        if (this === document.body) return v; // body má vlastné (prehodené) rozmery
        return p === "clientWidth" ? effW : effH;
      },
    });
  }

  // Súradnice ukazovateľa → lokálne (natívne gettre si odložíme pred prepísaním)
  const cxd = Object.getOwnPropertyDescriptor(MouseEvent.prototype, "clientX");
  const cyd = Object.getOwnPropertyDescriptor(MouseEvent.prototype, "clientY");
  natCX = cxd?.get ? (e) => (cxd.get as Getter).call(e) : null;
  natCY = cyd?.get ? (e) => (cyd.get as Getter).call(e) : null;
  const done = new Set<object>();
  for (const proto of [MouseEvent.prototype as object, typeof PointerEvent !== "undefined" ? (PointerEvent.prototype as object) : null]) {
    if (!proto) continue;
    for (const p of ["clientX", "clientY", "pageX", "pageY"] as const) {
      let pr: object | null = proto;
      let desc: PropertyDescriptor | undefined;
      while (pr && !(desc = Object.getOwnPropertyDescriptor(pr, p))) pr = Object.getPrototypeOf(pr);
      if (!desc?.get || !pr || done.has(desc as object)) continue;
      done.add(desc as object);
      const get = desc.get;
      Object.defineProperty(pr, p, {
        configurable: true,
        get(this: MouseEvent) {
          const v = get.call(this) as number;
          if (rot === 0 || !natCX || !natCY) return v;
          const l = toLocal(natCX(this), natCY(this));
          if (p === "pageX") return l.x + window.scrollX;
          if (p === "pageY") return l.y + window.scrollY;
          return p === "clientX" ? l.x : l.y;
        },
      });
    }
  }

  if (typeof Touch !== "undefined") {
    const tcx = Object.getOwnPropertyDescriptor(Touch.prototype, "clientX")?.get;
    const tcy = Object.getOwnPropertyDescriptor(Touch.prototype, "clientY")?.get;
    for (const p of ["clientX", "clientY", "pageX", "pageY"] as const) {
      const desc = Object.getOwnPropertyDescriptor(Touch.prototype, p);
      if (!desc?.get || !tcx || !tcy) continue;
      const get = desc.get;
      Object.defineProperty(Touch.prototype, p, {
        configurable: true,
        get(this: Touch) {
          const v = get.call(this) as number;
          if (rot === 0) return v;
          const l = toLocal(tcx.call(this) as number, tcy.call(this) as number);
          return p === "clientX" || p === "pageX" ? l.x : l.y;
        },
      });
    }
  }
}

let natCX: ((e: MouseEvent) => number) | null = null;
let natCY: ((e: MouseEvent) => number) | null = null;
const getCX = (e: MouseEvent) => e.clientX;
const getCY = (e: MouseEvent) => e.clientY;

/** Zapne (rot ±90) alebo vypne (0) mapovanie. w/h = efektívne rozmery. */
export function setFallbackMapping(next: Rot, w: number, h: number) {
  install();
  const changed = next !== rot || w !== effW || h !== effH;
  rot = next;
  effW = w;
  effH = h;
  if (changed) listeners.forEach((l) => l());
}

export function nativeViewport(): { w: number; h: number } {
  if (nat.innerWidth && nat.innerHeight) return { w: nat.innerWidth.call(window), h: nat.innerHeight.call(window) };
  return { w: window.innerWidth, h: window.innerHeight };
}

void rawW; void rawH; void patchGetter;
