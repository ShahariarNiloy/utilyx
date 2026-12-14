/**
 * SVG viewer — edits to one element, by its place in the source (the
 * ranges from `annotateSvg`). Pure string work: only the element's own
 * text changes, everything else keeps the user's formatting.
 *
 * Every edit returns the new text and where the element now starts, so
 * the selection can follow it.
 */

import type { ElementRange } from "./svg-viewer.lib";

export interface ElementEdit {
  text: string;
  /** Where the edited element starts now (null when it was deleted). */
  at: number | null;
}

const START_TAG = /^<([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/;
const ATTR = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** The element's start tag: its name, attributes, and where the tag ends. */
export function startTag(text: string, r: ElementRange): { name: string; attrs: Record<string, string>; end: number } | null {
  const m = START_TAG.exec(text.slice(r.from, r.to));
  if (!m) return null;
  const attrs: Record<string, string> = {};
  for (const a of m[2].matchAll(ATTR)) attrs[a[1]] = a[3] ?? a[4] ?? a[5] ?? "";
  return { name: m[1], attrs, end: r.from + m[0].length };
}

const escAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Set (or remove, with null) one attribute in the element's start tag. */
export function setAttribute(text: string, r: ElementRange, name: string, value: string | null): ElementEdit {
  const tag = startTag(text, r);
  if (!tag) return { text, at: r.from };
  let t = text.slice(r.from, tag.end);
  const re = new RegExp(`\\s${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?(?=[\\s/>])`);
  if (value === null) t = t.replace(re, "");
  else if (re.test(t)) t = t.replace(re, ` ${name}="${escAttr(value)}"`);
  else t = t.replace(/\s*(\/?)>$/, (_m, slash: string) => ` ${name}="${escAttr(value)}"${slash ? "/" : ""}>`);
  return { text: text.slice(0, r.from) + t + text.slice(tag.end), at: r.from };
}

/** A property's value in a `style="…"` string, or undefined. */
function styleProp(style: string | undefined, prop: string): string | undefined {
  if (!style) return undefined;
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(style);
  return m ? m[1].trim() : undefined;
}

/** What the element's paint and opacity are, from its attributes or inline style. */
export function paintOf(attrs: Record<string, string>): { fill?: string; stroke?: string; strokeWidth?: string; opacity?: string } {
  const pick = (p: string) => styleProp(attrs.style, p) ?? attrs[p];
  return { fill: pick("fill"), stroke: pick("stroke"), strokeWidth: pick("stroke-width"), opacity: pick("opacity") };
}

/**
 * Set a presentation property (fill, stroke, stroke-width, opacity). When the
 * element sets it in `style`, that's where it changes (style wins over the
 * attribute); otherwise the attribute does.
 */
export function setPaint(text: string, r: ElementRange, prop: string, value: string | null): ElementEdit {
  const tag = startTag(text, r);
  if (!tag) return { text, at: r.from };
  const style = tag.attrs.style;
  if (style !== undefined && styleProp(style, prop) !== undefined) {
    const decls = style.split(";").map((d) => d.trim()).filter(Boolean);
    const i = decls.findIndex((d) => d.slice(0, d.indexOf(":")).trim().toLowerCase() === prop);
    if (value === null) decls.splice(i, 1);
    else decls[i] = `${prop}: ${value}`;
    const next = decls.join("; ");
    return setAttribute(text, r, "style", next.trim() ? next : null);
  }
  return setAttribute(text, r, prop, value);
}

/** The start of the line `pos` is on, and the indentation before it. */
function lineStart(text: string, pos: number): { start: number; indent: string } {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const indent = /^[ \t]*/.exec(text.slice(start, pos))?.[0] ?? "";
  return { start, indent };
}

/** Remove the element; its line goes too when nothing else is on it. */
export function deleteElement(text: string, r: ElementRange): ElementEdit {
  const { start, indent } = lineStart(text, r.from);
  const alone = text.slice(start, r.from) === indent && (text[r.to] === "\n" || r.to === text.length);
  if (alone) return { text: text.slice(0, start) + text.slice(text[r.to] === "\n" ? r.to + 1 : r.to), at: null };
  return { text: text.slice(0, r.from) + text.slice(r.to), at: null };
}

/** A copy of the element right after it (on its own line when it has one); the copy is selected. */
export function duplicateElement(text: string, r: ElementRange): ElementEdit {
  const el = text.slice(r.from, r.to);
  const { start, indent } = lineStart(text, r.from);
  const ownLine = text.slice(start, r.from) === indent;
  const insert = ownLine ? `\n${indent}${el}` : el;
  const at = r.to + (ownLine ? 1 + indent.length : 0);
  return { text: text.slice(0, r.to) + insert + text.slice(r.to), at };
}

/** The element directly containing `k` (its parent), or null for the root. */
export function parentOf(ranges: readonly ElementRange[], k: number): number | null {
  const r = ranges[k];
  let best: number | null = null;
  for (let i = 0; i < ranges.length; i++) {
    const p = ranges[i];
    if (i !== k && p.from < r.from && r.to <= p.to && (best === null || p.to - p.from < ranges[best].to - ranges[best].from)) best = i;
  }
  return best;
}

/** Elements with the same parent as `k`, in document order. */
export function siblingsOf(ranges: readonly ElementRange[], k: number): number[] {
  const parent = parentOf(ranges, k);
  return ranges
    .map((_, i) => i)
    .filter((i) => parentOf(ranges, i) === parent)
    .sort((a, b) => ranges[a].from - ranges[b].from);
}

/**
 * Move the element one step in the drawing order. Later elements are drawn
 * on top, so "up" swaps it with the next sibling and "down" with the previous.
 */
export function moveElement(text: string, ranges: readonly ElementRange[], k: number, dir: "up" | "down"): ElementEdit {
  const sibs = siblingsOf(ranges, k);
  const i = sibs.indexOf(k);
  const j = dir === "up" ? i + 1 : i - 1;
  if (i < 0 || j < 0 || j >= sibs.length) return { text, at: ranges[k].from };
  const [a, b] = dir === "up" ? [ranges[k], ranges[sibs[j]]] : [ranges[sibs[j]], ranges[k]];
  const first = text.slice(a.from, a.to);
  const second = text.slice(b.from, b.to);
  const between = text.slice(a.to, b.from);
  const next = text.slice(0, a.from) + second + between + first + text.slice(b.to);
  // The moved element now starts where the other one did, shifted by the length difference.
  const at = dir === "up" ? a.from + second.length + between.length : a.from;
  return { text: next, at };
}

const TRANSLATE_HEAD = /^\s*translate\(\s*(-?[\d.]+(?:e-?\d+)?)(?:[\s,]+(-?[\d.]+(?:e-?\d+)?))?\s*\)\s*/i;
const n = (x: number) => String(Math.round(x * 1000) / 1000);

/** Move the element by (dx, dy) in its own units: a leading translate() is added or updated. */
export function nudgeElement(text: string, r: ElementRange, dx: number, dy: number): ElementEdit {
  const tag = startTag(text, r);
  if (!tag) return { text, at: r.from };
  const current = tag.attrs.transform ?? "";
  const m = TRANSLATE_HEAD.exec(current);
  const x = (m ? Number(m[1]) : 0) + dx;
  const y = (m ? Number(m[2] ?? 0) : 0) + dy;
  const rest = m ? current.slice(m[0].length) : current.trim();
  const head = x === 0 && y === 0 ? "" : `translate(${n(x)} ${n(y)})`;
  const value = [head, rest].filter(Boolean).join(" ");
  return setAttribute(text, r, "transform", value || null);
}

// ── New shapes ─────────────────────────────────────────────────────────

export type ShapeKind = "rect" | "circle" | "ellipse" | "line" | "text" | "path";

const NEW_FILL = "#e0a072";
const NEW_STROKE = "#0b0b0a";

/** A new shape in the middle of the drawing, about a quarter of its size. */
export function shapeMarkup(kind: ShapeKind, b: { x: number; y: number; w: number; h: number }): string {
  const s = Math.min(b.w, b.h) / 4;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  switch (kind) {
    case "rect":
      return `<rect x="${n(cx - s / 2)}" y="${n(cy - s / 2)}" width="${n(s)}" height="${n(s)}" rx="${n(s / 8)}" fill="${NEW_FILL}"/>`;
    case "circle":
      return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(s / 2)}" fill="${NEW_FILL}"/>`;
    case "ellipse":
      return `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(s * 0.7)}" ry="${n(s * 0.4)}" fill="${NEW_FILL}"/>`;
    case "line":
      return `<line x1="${n(cx - s / 2)}" y1="${n(cy)}" x2="${n(cx + s / 2)}" y2="${n(cy)}" stroke="${NEW_STROKE}" stroke-width="${n(Math.max(1, s / 16))}" stroke-linecap="round"/>`;
    case "text":
      return `<text x="${n(cx)}" y="${n(cy)}" font-size="${n(s / 2)}" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle" fill="${NEW_STROKE}">Text</text>`;
    case "path":
      return `<path d="M${n(cx)} ${n(cy - s / 2)}L${n(cx + s / 2)} ${n(cy + s / 2)}H${n(cx - s / 2)}Z" fill="${NEW_FILL}"/>`;
  }
}

/**
 * Insert markup as the last child of element `parent` (drawn on top of its
 * siblings), on its own line, indented like them. Returns where it starts.
 */
export function insertElement(text: string, ranges: readonly ElementRange[], parent: number, markup: string): ElementEdit {
  const p = ranges[parent];
  const tag = startTag(text, p);
  // A self-closing parent (<g/>) has no inside to add to.
  if (!tag || text.slice(p.from, tag.end).endsWith("/>")) return { text, at: null };
  const close = text.lastIndexOf("</", p.to - 1);
  if (close < tag.end) return { text, at: null };
  const before = text.slice(0, close);
  // Indent: the parent's own indent plus one step (two spaces, or a tab if it uses tabs).
  const { indent } = lineStart(text, p.from);
  const childIndent = indent + (indent.includes("\t") ? "\t" : "  ");
  const multiline = text.slice(tag.end, close).includes("\n");
  const trimmed = multiline ? before.replace(/[ \t]*$/, "") : before;
  const lead = multiline ? `${trimmed.endsWith("\n") ? "" : "\n"}${childIndent}` : "";
  const tail = multiline ? `\n${indent}` : "";
  const at = trimmed.length + lead.length;
  return { text: `${trimmed}${lead}${markup}${tail}${text.slice(close)}`, at };
}

// ── Layers ─────────────────────────────────────────────────────────────

export interface Layer {
  k: number;
  depth: number;
  name: string;
  id?: string;
}

/** Every element (not the root) with its depth, in document order; at most `max`. */
export function layersOf(text: string, ranges: readonly ElementRange[], max = 400): Layer[] {
  const out: Layer[] = [];
  const stack: number[] = [];
  for (let k = 0; k < ranges.length && out.length < max; k++) {
    while (stack.length && ranges[stack[stack.length - 1]].to <= ranges[k].from) stack.pop();
    const tag = startTag(text, ranges[k]);
    if (k > 0 && tag) out.push({ k, depth: stack.length - 1, name: tag.name, id: tag.attrs.id });
    stack.push(k);
  }
  return out;
}

const NOT_DRAWN = new Set(["svg", "defs", "title", "desc", "metadata", "style", "script", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern", "filter", "marker", "symbol", "g"]);

/** The first element that draws something (a shape or text), for the editor's opening selection. */
export function firstShape(text: string, ranges: readonly ElementRange[]): number | null {
  for (let k = 1; k < ranges.length; k++) {
    const tag = startTag(text, ranges[k]);
    if (!tag || NOT_DRAWN.has(tag.name)) continue;
    // Skip anything inside <defs>, <clipPath> and friends: it isn't drawn where it is.
    const inside = ranges.some((r, i) => i > 0 && i !== k && r.from < ranges[k].from && ranges[k].to <= r.to && NOT_DRAWN.has(startTag(text, r)?.name ?? "") && startTag(text, r)?.name !== "g");
    if (!inside) return k;
  }
  return null;
}

// ── Text and geometry ──────────────────────────────────────────────────

/** The attributes that place and size each kind of shape, in panel order. */
export const GEOMETRY: Record<string, readonly string[]> = {
  rect: ["x", "y", "width", "height", "rx"],
  image: ["x", "y", "width", "height"],
  use: ["x", "y", "width", "height"],
  foreignObject: ["x", "y", "width", "height"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  line: ["x1", "y1", "x2", "y2"],
  text: ["x", "y", "font-size"],
};

/**
 * A text element's words. Editable only when it holds plain text: replacing
 * the content of one with <tspan>s inside would drop their styling.
 */
export function textContentOf(text: string, r: ElementRange): { value: string; editable: boolean } | null {
  const tag = startTag(text, r);
  if (!tag || text.slice(r.from, tag.end).endsWith("/>")) return null;
  const close = text.lastIndexOf("</", r.to - 1);
  if (close < tag.end) return null;
  const inner = text.slice(tag.end, close);
  const editable = !/<[A-Za-z_]/.test(inner) && !inner.includes("<![CDATA[");
  const value = inner
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
  return { value, editable };
}

/** Replace a plain-text element's words (escaped). */
export function setTextContent(text: string, r: ElementRange, value: string): ElementEdit {
  const tag = startTag(text, r);
  const current = textContentOf(text, r);
  if (!tag || !current?.editable) return { text, at: r.from };
  const close = text.lastIndexOf("</", r.to - 1);
  const escaped = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return { text: text.slice(0, tag.end) + escaped + text.slice(close), at: r.from };
}
