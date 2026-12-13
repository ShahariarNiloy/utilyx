/**
 * SVG → React: plain JSX, a typed React component, or a React Native
 * component for react-native-svg. Pure: takes the tree from `parseSvgTree`.
 */

import type { SvgNode } from "./svg-viewer.lib";

export type ReactTarget = "jsx" | "react" | "native";

export interface ReactOptions {
  target: ReactTarget;
  /** Component name (React and React Native). */
  name: string;
  /** Every fill / stroke colour (not none) becomes currentColor, so CSS `color` sets it. */
  currentColor: boolean;
  /** Drop width / height from the root, so the size comes from CSS or props. */
  removeSize: boolean;
}

export const DEFAULT_REACT_OPTIONS: ReactOptions = { target: "react", name: "Icon", currentColor: false, removeSize: false };

/** Attributes whose React name isn't plain camelCase. */
const RENAME: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  "xlink:href": "xlinkHref",
  "xlink:title": "xlinkTitle",
  "xlink:show": "xlinkShow",
  "xlink:actuate": "xlinkActuate",
  "xlink:arcrole": "xlinkArcrole",
  "xlink:role": "xlinkRole",
  "xlink:type": "xlinkType",
  "xml:space": "xmlSpace",
  "xml:lang": "xmlLang",
  "xml:base": "xmlBase",
  "xmlns:xlink": "xmlnsXlink",
  tabindex: "tabIndex",
};

const camel = (s: string) => s.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase());

/** The React prop name for an SVG attribute. */
export function reactAttrName(name: string): string {
  if (RENAME[name]) return RENAME[name];
  if (/^(data|aria)-/.test(name)) return name;
  return camel(name);
}

/** `fill: red; stroke-width: 2` → `{ fill: "red", strokeWidth: 2 }` source. */
export function styleObject(style: string): string {
  const entries = style
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .flatMap((d) => {
      const i = d.indexOf(":");
      if (i < 1) return [];
      const prop = d.slice(0, i).trim();
      const value = d.slice(i + 1).trim();
      // Custom properties stay quoted; -ms-foo is msFoo in React.
      let key = camel(/^-ms-/.test(prop) ? prop.slice(1) : prop);
      if (prop.startsWith("--")) key = JSON.stringify(prop);
      const val = /^-?\d*\.?\d+$/.test(value) && !prop.startsWith("--") ? value : JSON.stringify(value);
      return [`${key}: ${val}`];
    });
  return entries.length ? `{ ${entries.join(", ")} }` : "{}";
}

/** react-native-svg's component for each SVG element; elements it lacks are dropped. */
const NATIVE: Record<string, string> = {
  svg: "Svg",
  g: "G",
  path: "Path",
  circle: "Circle",
  ellipse: "Ellipse",
  rect: "Rect",
  line: "Line",
  polyline: "Polyline",
  polygon: "Polygon",
  text: "Text",
  tspan: "TSpan",
  textPath: "TextPath",
  defs: "Defs",
  use: "Use",
  symbol: "Symbol",
  image: "Image",
  linearGradient: "LinearGradient",
  radialGradient: "RadialGradient",
  stop: "Stop",
  clipPath: "ClipPath",
  mask: "Mask",
  pattern: "Pattern",
  marker: "Marker",
  filter: "Filter",
  feGaussianBlur: "FeGaussianBlur",
  feOffset: "FeOffset",
  feBlend: "FeBlend",
  feColorMatrix: "FeColorMatrix",
  feFlood: "FeFlood",
  feComposite: "FeComposite",
  feMerge: "FeMerge",
  feMergeNode: "FeMergeNode",
  foreignObject: "ForeignObject",
};

/** Elements with no place in React Native (no DOM, no CSS). */
const NATIVE_DROP = new Set(["title", "desc", "metadata", "style", "script"]);

const COLOUR_ATTRS = new Set(["fill", "stroke", "stop-color", "color"]);
const keepColour = (v: string) => /^(none|transparent|currentcolor|inherit)$/i.test(v.trim()) || /^url\(/i.test(v.trim());

/** A JSX attribute value: a string literal, or an object expression for style. */
const attrSource = (name: string, value: string) => (name === "style" ? `{${styleObject(value)}}` : JSON.stringify(value));

/** A valid component name from what was typed ("my icon" → "MyIcon"). */
export function componentName(raw: string): string {
  const words = raw.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  let name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  if (!name) name = "Icon";
  if (/^\d/.test(name)) name = `Svg${name}`;
  return name;
}

const INDENT = "  ";

/** JSX text: plain when safe, else an expression. CSS in <style> keeps its lines. */
function textSource(text: string, parent: string): string {
  if (parent === "style") return `{\`${text.replace(/[`\\]/g, "\\$&").replace(/\$\{/g, "\\${")}\`}`;
  return /[{}<>]/.test(text) ? `{${JSON.stringify(text)}}` : text;
}

interface Ctx {
  native: boolean;
  opts: ReactOptions;
  used: Set<string>;
  dropped: Set<string>;
}

function renderNode(node: SvgNode, depth: number, ctx: Ctx, root: boolean): string[] {
  const pad = INDENT.repeat(depth);
  let tag = node.name;
  if (ctx.native) {
    if (NATIVE_DROP.has(node.name)) return [];
    const mapped = NATIVE[node.name];
    if (!mapped) {
      ctx.dropped.add(node.name);
      return [];
    }
    tag = mapped;
    ctx.used.add(mapped);
  }

  const attrs: string[] = [];
  for (const [name, value] of node.attrs) {
    if (root && ctx.opts.removeSize && (name === "width" || name === "height")) continue;
    if (ctx.native && (name === "xmlns" || name.startsWith("xmlns:") || name === "class" || name === "style" || name === "version")) continue;
    if (name.startsWith("on")) continue; // event handler strings can't become React handlers
    const v = ctx.opts.currentColor && COLOUR_ATTRS.has(name) && !keepColour(value) ? "currentColor" : value;
    attrs.push(`${reactAttrName(name)}=${attrSource(name, v)}`);
  }
  if (root) attrs.push("{...props}");

  const kids = node.children.flatMap((c): string[] =>
    c.kind === "text" ? [`${pad}${INDENT}${textSource(c.text, node.name)}`] : renderNode(c, depth + 1, ctx, false),
  );

  // One line when it fits in 100 columns, else one attribute per line.
  const oneLine = `${pad}<${tag}${attrs.length ? " " + attrs.join(" ") : ""}`;
  const close = kids.length ? [...kids, `${pad}</${tag}>`] : [];
  if (oneLine.length + 3 <= 100) return kids.length ? [`${oneLine}>`, ...close] : [`${oneLine} />`];
  const open = [`${pad}<${tag}`, ...attrs.map((a) => `${pad}${INDENT}${a}`)];
  return kids.length ? [...open, `${pad}>`, ...close] : [...open, `${pad}/>`];
}

export interface ReactResult {
  code: string;
  /** Elements react-native-svg has no component for (left out). */
  dropped: string[];
}

/** The tree as JSX, a React component, or a React Native component. */
export function svgToReact(tree: SvgNode, opts: ReactOptions): ReactResult {
  const native = opts.target === "native";
  const ctx: Ctx = { native, opts, used: new Set(), dropped: new Set() };
  const name = componentName(opts.name);

  if (opts.target === "jsx") {
    const body = renderNode(tree, 0, ctx, false);
    return { code: body.join("\n") + "\n", dropped: [] };
  }

  const body = renderNode(tree, 2, ctx, true).join("\n");
  if (native) {
    const named = [...ctx.used].filter((c) => c !== "Svg").sort();
    const imports = [
      `import Svg${named.length ? `, { ${named.join(", ")} }` : ""} from "react-native-svg";`,
      `import type { SvgProps } from "react-native-svg";`,
    ].join("\n");
    return {
      code: `${imports}\n\nexport function ${name}(props: SvgProps) {\n  return (\n${body}\n  );\n}\n`,
      dropped: [...ctx.dropped].sort(),
    };
  }
  return {
    code: `import type { SVGProps } from "react";\n\nexport function ${name}(props: SVGProps<SVGSVGElement>) {\n  return (\n${body}\n  );\n}\n`,
    dropped: [],
  };
}
