/**
 * SVG viewer — edits that change the SVG itself: rotate, flip, colours and
 * size. Pure string work on the markup (no DOM), so the result keeps the
 * user's formatting everywhere it doesn't touch.
 */

import { parseViewBox, rootAttributes, svgSize, withSize } from "./svg-viewer.lib";

const ROOT_OPEN = /<svg\b[^>]*>/i;
const ROOT_CLOSE = /<\/svg\s*>(?![\s\S]*<\/svg\s*>)/i;

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The drawing's coordinate box: the viewBox, else 0 0 width height. */
export function boxOf(attrs: Record<string, string>): Box {
  const vb = attrs.viewBox?.trim().split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  const s = svgSize(attrs);
  return { x: 0, y: 0, w: s.width, h: s.height };
}

/** Set (or add) one attribute on the root tag. */
function setRootAttr(tag: string, name: string, value: string): string {
  const re = new RegExp(`(\\s${name}\\s*=\\s*)("[^"]*"|'[^']*')`, "i");
  if (re.test(tag)) return tag.replace(re, `$1"${value}"`);
  return tag.replace(/\s*(\/?)>$/, ` ${name}="${value}"$1>`);
}

/** Wrap everything inside the root in <g transform>, and set new root attributes. */
function wrapContent(svg: string, transform: string, rootAttrs: Record<string, string>): string {
  const open = ROOT_OPEN.exec(svg);
  const close = ROOT_CLOSE.exec(svg);
  if (!open || !close || close.index < open.index) return svg;
  let tag = open[0];
  for (const [k, v] of Object.entries(rootAttrs)) tag = setRootAttr(tag, k, v);
  const start = open.index + open[0].length;
  const inner = svg.slice(start, close.index);
  return `${svg.slice(0, open.index)}${tag}<g transform="${transform}">${inner}</g>${svg.slice(close.index)}`;
}

/**
 * Rotate the drawing a quarter turn. The viewBox turns with it (and width /
 * height swap), so the result isn't cropped.
 */
export function rotateSvg(svg: string, dir: "cw" | "ccw"): string {
  const attrs = rootAttributes(svg);
  if (!attrs) return svg;
  const b = boxOf(attrs);
  // Rotating by ±90° about the origin maps the box to a box of size h × w.
  const viewBox = dir === "cw" ? `${fmt(-b.y - b.h)} ${fmt(b.x)} ${fmt(b.h)} ${fmt(b.w)}` : `${fmt(b.y)} ${fmt(-b.x - b.w)} ${fmt(b.h)} ${fmt(b.w)}`;
  const next: Record<string, string> = { viewBox };
  if (attrs.width !== undefined && attrs.height !== undefined) {
    next.width = attrs.height;
    next.height = attrs.width;
  } else if (attrs.width !== undefined || attrs.height !== undefined) {
    const size = svgSize(attrs);
    next.width = fmt(size.height);
    next.height = fmt(size.width);
  }
  return wrapContent(svg, `rotate(${dir === "cw" ? 90 : -90})`, next);
}

/** Mirror the drawing left–right ("x") or top–bottom ("y"), in place. */
export function flipSvg(svg: string, axis: "x" | "y"): string {
  const attrs = rootAttributes(svg);
  if (!attrs) return svg;
  const b = boxOf(attrs);
  const transform = axis === "x" ? `matrix(-1 0 0 1 ${fmt(2 * b.x + b.w)} 0)` : `matrix(1 0 0 -1 0 ${fmt(2 * b.y + b.h)})`;
  const next: Record<string, string> = {};
  if (!parseViewBox(attrs.viewBox)) next.viewBox = `${fmt(b.x)} ${fmt(b.y)} ${fmt(b.w)} ${fmt(b.h)}`;
  return wrapContent(svg, transform, next);
}

// ── Size ───────────────────────────────────────────────────────────────

/** Width and height in px (a viewBox is added when missing, so it scales). */
export const setSvgSize = (svg: string, width: number, height: number) => withSize(svg, width, height);

/** Drop width and height from the root; keep (or add) the viewBox, so it fills its box. */
export function removeSvgSize(svg: string): string {
  const attrs = rootAttributes(svg);
  if (!attrs) return svg;
  const b = boxOf(attrs);
  return svg.replace(ROOT_OPEN, (tag) => {
    let t = tag.replace(/\s(?:width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
    if (!parseViewBox(attrs.viewBox)) t = setRootAttr(t, "viewBox", `${fmt(b.x)} ${fmt(b.y)} ${fmt(b.w)} ${fmt(b.h)}`);
    return t;
  });
}

// ── Colours ────────────────────────────────────────────────────────────

/** CSS named colours common in SVG exports, for swatches and the colour picker. */
const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080", silver: "#c0c0c0", maroon: "#800000",
  navy: "#000080", teal: "#008080", olive: "#808000", lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff",
  fuchsia: "#ff00ff", magenta: "#ff00ff", pink: "#ffc0cb", brown: "#a52a2a", gold: "#ffd700", indigo: "#4b0082",
  violet: "#ee82ee", crimson: "#dc143c", coral: "#ff7f50", tomato: "#ff6347", salmon: "#fa8072", khaki: "#f0e68c",
  beige: "#f5f5dc", ivory: "#fffff0", tan: "#d2b48c", chocolate: "#d2691e", darkgray: "#a9a9a9", darkgrey: "#a9a9a9",
  lightgray: "#d3d3d3", lightgrey: "#d3d3d3", whitesmoke: "#f5f5f5", gainsboro: "#dcdcdc", dimgray: "#696969", dimgrey: "#696969",
};

const COLOUR_PROPS = "fill|stroke|stop-color|color|flood-color|lighting-color";
/** fill="…" and friends. */
const ATTR_RE = new RegExp(`(\\s(?:${COLOUR_PROPS})\\s*=\\s*)("([^"]*)"|'([^']*)')`, "gi");
/** fill: … inside style="…" and <style>. */
const PROP_RE = new RegExp(`((?:^|[;{\\s"'])(?:${COLOUR_PROPS})\\s*:\\s*)([^;}"'!]+)`, "gi");
const STYLE_ATTR_RE = /(\sstyle\s*=\s*)("([^"]*)"|'([^']*)')/gi;
const STYLE_EL_RE = /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi;

const HEX_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_RE = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i;

const hex2 = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");

/**
 * A colour value as `#rrggbb` (lower case), or null for what isn't a fixed
 * colour (none, currentColor, url(#…), var(…), inherit).
 */
export function normalizeColour(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (HEX_RE.test(v)) {
    const h = v.slice(1);
    if (h.length <= 4) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    return `#${h.slice(0, 6)}`;
  }
  const rgb = RGB_RE.exec(v);
  if (rgb) return `#${hex2(+rgb[1])}${hex2(+rgb[2])}${hex2(+rgb[3])}`;
  return NAMED[v] ?? null;
}

export interface ColourUse {
  /** `#rrggbb`. */
  hex: string;
  /** How many times it appears. */
  count: number;
}

/** Run `fn` on every colour value in a colour attribute, style attribute or <style> block. */
function mapColours(svg: string, fn: (value: string) => string): string {
  const inCss = (css: string) => css.replace(PROP_RE, (_m, head: string, value: string) => head + fn(value));
  return svg
    .replace(STYLE_EL_RE, (_m, open: string, css: string, close: string) => open + inCss(css) + close)
    .replace(STYLE_ATTR_RE, (_m, head: string, _q: string, dq?: string, sq?: string) =>
      dq !== undefined ? `${head}"${inCss(dq)}"` : `${head}'${inCss(sq ?? "")}'`,
    )
    .replace(ATTR_RE, (_m, head: string, _q: string, dq?: string, sq?: string) =>
      dq !== undefined ? `${head}"${fn(dq)}"` : `${head}'${fn(sq ?? "")}'`,
    );
}

/** Every fixed colour the SVG uses, most used first. */
export function findColours(svg: string): ColourUse[] {
  const counts = new Map<string, number>();
  mapColours(svg, (value) => {
    const hex = normalizeColour(value);
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1);
    return value;
  });
  return [...counts].map(([hex, count]) => ({ hex, count })).sort((a, b) => b.count - a.count || a.hex.localeCompare(b.hex));
}

/** Replace one colour everywhere it's used, however it was written (#abc, #aabbcc, rgb(), a name). */
export function replaceColour(svg: string, from: string, to: string): string {
  const target = normalizeColour(from);
  if (!target) return svg;
  return mapColours(svg, (value) => {
    if (normalizeColour(value) !== target) return value;
    // Keep the spacing around the value (CSS "fill: red ;").
    const lead = /^\s*/.exec(value)?.[0] ?? "";
    const trail = /\s*$/.exec(value)?.[0] ?? "";
    return `${lead}${to}${trail}`;
  });
}

// ── Canvas ─────────────────────────────────────────────────────────────

/**
 * Set the root's viewBox to `box` (e.g. the drawing's bounds, to trim empty
 * space). Width and height, when set, change with it so the drawing keeps
 * its on-screen scale.
 */
export function setViewBox(svg: string, box: Box): string {
  const attrs = rootAttributes(svg);
  if (!attrs || box.w <= 0 || box.h <= 0) return svg;
  const old = boxOf(attrs);
  const size = svgSize(attrs);
  const scale = old.w > 0 ? size.width / old.w : 1;
  return svg.replace(ROOT_OPEN, (tag) => {
    let t = setRootAttr(tag, "viewBox", `${fmt(box.x)} ${fmt(box.y)} ${fmt(box.w)} ${fmt(box.h)}`);
    if (attrs.width !== undefined) t = setRootAttr(t, "width", fmt(box.w * scale));
    if (attrs.height !== undefined) t = setRootAttr(t, "height", fmt(box.h * scale));
    return t;
  });
}

/** A box grown by `pad` on every side, then (optionally) to a centred square. */
export function padBox(b: Box, pad: number, square: boolean): Box {
  let out = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  if (square && out.w !== out.h) {
    const side = Math.max(out.w, out.h);
    out = { x: out.x - (side - out.w) / 2, y: out.y - (side - out.h) / 2, w: side, h: side };
  }
  return out;
}
