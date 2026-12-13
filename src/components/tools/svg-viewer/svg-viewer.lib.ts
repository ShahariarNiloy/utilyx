/**
 * SVG viewer — pure helpers (no React, no DOM beyond TextEncoder / btoa).
 * Reading an SVG's size, checking it parses, and the data-URI / Base64 /
 * CSS snippets. The React conversion lives in `svg-viewer.react.ts`.
 */

import { XMLParser, XMLValidator } from "fast-xml-parser";

export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <title>Four keys</title>
  <defs>
    <linearGradient id="clay" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e7b48c"/>
      <stop offset="1" stop-color="#c9814f"/>
    </linearGradient>
  </defs>
  <g transform="rotate(45 60 60)">
    <rect x="22" y="22" width="34" height="34" rx="9" fill="url(#clay)"/>
    <rect x="64" y="22" width="34" height="34" rx="9" fill="#f6f2ea"/>
    <rect x="64" y="64" width="34" height="34" rx="9" fill="#f6f2ea"/>
    <rect x="22" y="64" width="34" height="34" rx="9" fill="#f6f2ea" stroke="#0b0b0a" stroke-width="2"/>
  </g>
</svg>
`;

/** The size a browser draws an SVG at when it gives none (CSS replaced-element default). */
export const DEFAULT_SIZE = { width: 300, height: 150 } as const;

export interface SvgInfo {
  ok: true;
  /** Size to draw at: width/height, else the viewBox, else 300 × 150. */
  width: number;
  height: number;
  /** Where the size came from, for the status line. */
  sizeFrom: "attributes" | "viewBox" | "default";
  viewBox: string | null;
  hasWidth: boolean;
  hasHeight: boolean;
  bytes: number;
  elements: number;
  /** `<script>` or `on…=` handlers: they never run in the preview. */
  hasScript: boolean;
  /** href/src to http(s): the preview (an <img>) doesn't load them. */
  hasExternal: boolean;
}

export interface SvgError {
  ok: false;
  message: string;
  line?: number;
}

const UNIT_PX: Record<string, number> = { "": 1, px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };

/** A width/height attribute in px, or null for %, em and other relative units. */
export function lengthPx(value: string | undefined): number | null {
  if (value === undefined) return null;
  const m = /^\s*([+]?\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(value);
  if (!m) return null;
  const factor = UNIT_PX[m[2].toLowerCase()];
  if (factor === undefined) return null;
  const n = Number(m[1]) * factor;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** `min-x min-y width height`, spaces or commas; null when it isn't four numbers with a positive size. */
export function parseViewBox(value: string | undefined): { width: number; height: number } | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [, , width, height] = parts;
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * The size a browser gives an <img> of this SVG. Both attributes win; one of
 * them takes the other side from the viewBox ratio; then the viewBox; then
 * 300 × 150.
 */
export function svgSize(attrs: { width?: string; height?: string; viewBox?: string }): Pick<SvgInfo, "width" | "height" | "sizeFrom"> {
  const w = lengthPx(attrs.width);
  const h = lengthPx(attrs.height);
  const vb = parseViewBox(attrs.viewBox);
  if (w && h) return { width: w, height: h, sizeFrom: "attributes" };
  if (w && vb) return { width: w, height: (w * vb.height) / vb.width, sizeFrom: "attributes" };
  if (h && vb) return { width: (h * vb.width) / vb.height, height: h, sizeFrom: "attributes" };
  if (vb) return { width: vb.width, height: vb.height, sizeFrom: "viewBox" };
  return { width: w ?? DEFAULT_SIZE.width, height: h ?? DEFAULT_SIZE.height, sizeFrom: w || h ? "attributes" : "default" };
}

export const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** Opening tag of the root <svg> and its attributes, without parsing the whole file. */
const ROOT_RE = /<svg\b([^>]*)>/i;
const ATTR_RE = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

export function rootAttributes(svg: string): Record<string, string> | null {
  const m = ROOT_RE.exec(svg);
  if (!m) return null;
  const out: Record<string, string> = {};
  for (const a of m[1].matchAll(ATTR_RE)) out[a[1]] = a[3] ?? a[4] ?? "";
  return out;
}

/** Check the SVG parses and read what the viewer shows about it. */
export function analyzeSvg(svg: string): SvgInfo | SvgError {
  const text = svg.trim();
  if (!text) return { ok: false, message: "Paste or drop an SVG" };
  const valid = XMLValidator.validate(text, { allowBooleanAttributes: true });
  if (valid !== true) return { ok: false, message: valid.err.msg, line: valid.err.line };
  const attrs = rootAttributes(text);
  // The first element must be <svg> (after the declaration, comments and a doctype).
  const first = /^(?:\s*(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>))*\s*<([A-Za-z_][\w:.-]*)/.exec(text)?.[1];
  if (!attrs || (first && first.toLowerCase() !== "svg" && !first.toLowerCase().endsWith(":svg"))) {
    return { ok: false, message: first ? `The root element is <${first}>, not <svg>` : "No <svg> element found" };
  }
  return {
    ok: true,
    ...svgSize(attrs),
    viewBox: attrs.viewBox ?? null,
    hasWidth: attrs.width !== undefined,
    hasHeight: attrs.height !== undefined,
    bytes: byteLength(text),
    elements: (text.match(/<[A-Za-z_][\w:.-]*/g) ?? []).length,
    hasScript: /<script\b/i.test(text) || /\son[a-z]+\s*=/i.test(text),
    hasExternal: /\s(?:xlink:)?href\s*=\s*["']https?:/i.test(text) || /url\(\s*["']?https?:/i.test(text),
  };
}

/**
 * Give the root <svg> a width and height (px), keeping everything else.
 * Firefox won't draw an SVG without them onto a canvas, and an explicit size
 * makes the PNG exact. Adds a viewBox from the old size when there is none,
 * so the drawing scales instead of being cropped.
 */
export function withSize(svg: string, width: number, height: number): string {
  return svg.replace(ROOT_RE, (tag, inner: string) => {
    const attrs = rootAttributes(tag) ?? {};
    let rest = inner.replace(/\s(?:width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
    if (!parseViewBox(attrs.viewBox)) {
      const size = svgSize(attrs);
      rest = rest.replace(/\sviewBox\s*=\s*("[^"]*"|'[^']*')/gi, "");
      rest += ` viewBox="0 0 ${round(size.width)} ${round(size.height)}"`;
    }
    const selfClose = /\/\s*$/.test(rest);
    rest = rest.replace(/\/\s*$/, "");
    return `<svg${rest} width="${round(width)}" height="${round(height)}"${selfClose ? "/" : ""}>`;
  });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

// ── Data URIs ──────────────────────────────────────────────────────────

/**
 * A URL-encoded data URI, usually smaller than Base64 for SVG: whitespace
 * collapsed, double quotes swapped for single ones (unless the file already
 * uses single quotes), and only the characters that break a URL or CSS
 * encoded.
 */
export function svgToDataUri(svg: string): string {
  let s = svg.trim().replace(/\s+/g, " ").replace(/>\s+</g, "><");
  const swap = !s.includes("'");
  if (swap) s = s.replace(/"/g, "'");
  const encoded = s.replace(/["%#<>{}|\\^`[\]]|[^\x20-\x7e]/g, (c) => encodeURIComponent(c));
  return `data:image/svg+xml,${encoded}`;
}

/** Base64 of the UTF-8 bytes. */
export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const svgToBase64Uri = (svg: string) => `data:image/svg+xml;base64,${toBase64(svg.trim())}`;

export interface UriSnippet {
  id: string;
  label: string;
  code: string;
}

/** Every way to embed the SVG, smallest data URI first. */
export function uriSnippets(svg: string, info: Pick<SvgInfo, "width" | "height">): UriSnippet[] {
  const url = svgToDataUri(svg);
  const b64 = svgToBase64Uri(svg);
  const w = round(info.width);
  const h = round(info.height);
  return [
    { id: "url", label: "Data URI (URL-encoded)", code: url },
    { id: "base64", label: "Data URI (Base64)", code: b64 },
    { id: "css", label: "CSS background", code: `background-image: url("${url}");` },
    { id: "img", label: "HTML <img>", code: `<img src="${url}" width="${w}" height="${h}" alt="" />` },
    { id: "b64raw", label: "Base64 only", code: toBase64(svg.trim()) },
  ];
}

/** "1.2 KB", "830 B". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** "−34%" when smaller, "+12%" when larger, "0%" when the same. */
export function savings(before: number, after: number): { pct: number; label: string } {
  if (before <= 0) return { pct: 0, label: "0%" };
  const pct = Math.round(((after - before) / before) * 100);
  if (pct < 0) return { pct, label: `−${-pct}%` };
  return { pct, label: pct > 0 ? `+${pct}%` : "0%" };
}

// ── Parsing for the React conversion ───────────────────────────────────

export interface SvgNode {
  kind: "element";
  name: string;
  attrs: [string, string][];
  children: SvgChild[];
}
export type SvgChild = SvgNode | { kind: "text"; text: string };

type OrderedNode = Record<string, unknown> & { ":@"?: Record<string, string> };

/** The <svg> element as a tree (comments, the declaration and doctype dropped). */
export function parseSvgTree(svg: string): SvgNode | null {
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "",
    allowBooleanAttributes: true,
    parseAttributeValue: false,
    parseTagValue: false,
    trimValues: true,
    processEntities: true,
    ignoreDeclaration: true,
    ignorePiTags: true,
  });
  const doc = parser.parse(svg) as OrderedNode[];
  const toChild = (n: OrderedNode): SvgChild | null => {
    if ("#text" in n) {
      const text = String(n["#text"]);
      return text.trim() ? { kind: "text", text } : null;
    }
    const name = Object.keys(n).find((k) => k !== ":@");
    if (!name || name.startsWith("#") || name.startsWith("!") || name.startsWith("?")) return null;
    const kids = (n[name] as OrderedNode[] | undefined) ?? [];
    return {
      kind: "element",
      name,
      attrs: Object.entries(n[":@"] ?? {}).map(([k, v]) => [k, String(v)]),
      children: kids.map(toChild).filter((c): c is SvgChild => c !== null),
    };
  };
  for (const n of doc) {
    const c = toChild(n);
    if (c?.kind === "element" && (c.name === "svg" || c.name.endsWith(":svg"))) return c;
  }
  return null;
}

// ── Source positions, for linking the preview to the code ──────────────

/** Where one element sits in the source: its start tag up to its end tag (or `/>`). */
export interface ElementRange {
  from: number;
  to: number;
}

export const ELEMENT_ATTR = "data-uxi";

const TOKEN_RE = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<![^>]*>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;

/**
 * The SVG with `data-uxi="n"` added to every start tag, and where each
 * element n is in the original text. The preview draws the tagged copy, so
 * the element under the pointer leads straight back to its code.
 */
export function annotateSvg(text: string): { tagged: string; ranges: ElementRange[] } {
  const ranges: ElementRange[] = [];
  const open: number[] = [];
  let out = "";
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const at = m.index;
    const end = at + m[0].length;
    if (m[1] !== undefined) {
      // An end tag closes the innermost open element with that name (or the innermost, if names don't match).
      const k = open.pop();
      if (k !== undefined) ranges[k].to = end;
    } else if (m[2] !== undefined) {
      const k = ranges.length;
      ranges.push({ from: at, to: end });
      const nameEnd = at + 1 + m[2].length;
      out += text.slice(last, nameEnd) + ` ${ELEMENT_ATTR}="${k}"`;
      last = nameEnd;
      if (m[4] !== "/") open.push(k);
    }
  }
  return { tagged: out + text.slice(last), ranges };
}

/** The innermost element whose source contains `offset` (for the cursor → preview link). */
export function elementAt(ranges: readonly ElementRange[], offset: number): number | null {
  let best: number | null = null;
  for (let k = 0; k < ranges.length; k++) {
    const r = ranges[k];
    if (r.from <= offset && offset < r.to && (best === null || r.to - r.from <= ranges[best].to - ranges[best].from)) best = k;
  }
  return best;
}
