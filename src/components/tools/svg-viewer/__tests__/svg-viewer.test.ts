/**
 * SVG viewer: size, validation, data URIs, React conversion, optimize.
 * Run: npx tsx src/components/tools/svg-viewer/__tests__/svg-viewer.test.ts
 */

/* eslint-disable no-console */

import {
  analyzeSvg,
  annotateSvg,
  elementAt,
  formatBytes,
  lengthPx,
  parseSvgTree,
  parseViewBox,
  SAMPLE_SVG,
  savings,
  svgSize,
  svgToBase64Uri,
  svgToDataUri,
  uriSnippets,
  withSize,
} from "../svg-viewer.lib";
import { componentName, reactAttrName, styleObject, svgToReact, DEFAULT_REACT_OPTIONS } from "../svg-viewer.react";
import { DEFAULT_OPTIMIZE, optimizeSvg } from "../svg-viewer.optimize";
import { setTextContent, textContentOf, firstShape, insertElement, layersOf, shapeMarkup, deleteElement, duplicateElement, moveElement, nudgeElement, paintOf, setPaint, siblingsOf, startTag } from "../svg-viewer.element";
import { padBox, setViewBox, findColours, flipSvg, normalizeColour, removeSvgSize, replaceColour, rotateSvg, setSvgSize } from "../svg-viewer.edit";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, hint?: string) {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}`);
    if (hint) console.error(`      ${hint}`);
  }
}

// ── Size ──
check("plain numbers are px", lengthPx("24") === 24 && lengthPx("24px") === 24);
check("absolute units convert at 96 dpi", lengthPx("1in") === 96 && Math.abs((lengthPx("72pt") ?? 0) - 96) < 1e-9);
check("relative units give no size", lengthPx("100%") === null && lengthPx("2em") === null && lengthPx("auto") === null);
check("viewBox with commas", JSON.stringify(parseViewBox("0,0,24,12")) === JSON.stringify({ width: 24, height: 12 }));
check("a viewBox with zero size is ignored", parseViewBox("0 0 0 10") === null);
check("width and height win", svgSize({ width: "10", height: "20", viewBox: "0 0 100 100" }).width === 10);
check("one side takes the viewBox ratio", svgSize({ width: "48", viewBox: "0 0 24 12" }).height === 24);
check("no size uses the viewBox", svgSize({ viewBox: "0 0 24 24" }).sizeFrom === "viewBox");
check("nothing at all is 300 × 150", svgSize({}).width === 300 && svgSize({}).height === 150);

// ── Analyze ──
const sample = analyzeSvg(SAMPLE_SVG);
check("the sample parses", sample.ok, JSON.stringify(sample));
if (sample.ok) {
  check("the sample is 120 × 120", sample.width === 120 && sample.height === 120);
  check("the sample has no script or external link", !sample.hasScript && !sample.hasExternal);
}
const broken = analyzeSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>');
check("an unclosed tag is an error with a line", !broken.ok && typeof broken.line === "number", JSON.stringify(broken));
const notSvg = analyzeSvg("<html><body/></html>");
check("a non-SVG root is named", !notSvg.ok && /<html>/.test(notSvg.message), JSON.stringify(notSvg));
check("empty input asks for an SVG", !analyzeSvg("  ").ok);
const withDecl = analyzeSvg('<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg>\n<svg viewBox="0 0 10 10"/>');
check("declaration, comment and doctype before <svg> are fine", withDecl.ok, JSON.stringify(withDecl));
const script = analyzeSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script></svg>');
check("scripts are flagged", script.ok && script.hasScript);
const ext = analyzeSvg('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>');
check("external images are flagged", ext.ok && ext.hasExternal);

// ── withSize ──
const sized = withSize('<svg viewBox="0 0 24 24" width="24" height="24"><path d="M0 0"/></svg>', 96, 96);
check("withSize replaces width and height", /width="96" height="96"/.test(sized) && !/width="24"/.test(sized), sized);
const noVb = withSize('<svg width="10" height="20"><rect/></svg>', 30, 60);
check("withSize adds a viewBox from the old size", /viewBox="0 0 10 20"/.test(noVb), noVb);

// ── Data URIs ──
const uri = svgToDataUri('<svg xmlns="http://www.w3.org/2000/svg">\n  <path fill="#f00" d="M0 0h1"/>\n</svg>');
check("data URI swaps quotes and encodes #", uri === "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cpath fill='%23f00' d='M0 0h1'/%3E%3C/svg%3E", uri);
const quoted = svgToDataUri(`<svg><text font-family="'Inter'">a</text></svg>`);
check("data URI keeps single quotes and encodes double ones", quoted.includes("%22") && quoted.includes("'Inter'"), quoted);
check("non-ASCII is encoded", svgToDataUri("<svg><text>é</text></svg>").includes("%C3%A9"));
check("Base64 round-trips UTF-8", Buffer.from(svgToBase64Uri("<svg>é</svg>").split(",")[1], "base64").toString("utf8") === "<svg>é</svg>");
check("five snippets", uriSnippets(SAMPLE_SVG, { width: 120, height: 120 }).length === 5);

// ── Numbers ──
check("bytes format", formatBytes(830) === "830 B" && formatBytes(1536) === "1.5 KB" && formatBytes(3 * 1024 * 1024) === "3.0 MB");
check("savings are honest both ways", savings(100, 66).label === "−34%" && savings(100, 112).label === "+12%" && savings(100, 100).label === "0%");

// ── React ──
check("attribute names", reactAttrName("stroke-width") === "strokeWidth" && reactAttrName("class") === "className" && reactAttrName("xlink:href") === "xlinkHref" && reactAttrName("data-x") === "data-x");
check("style string to object", styleObject("fill: red; stroke-width: 2; --brand: #fff") === '{ fill: "red", strokeWidth: 2, "--brand": "#fff" }', styleObject("fill: red; stroke-width: 2; --brand: #fff"));
check("component names", componentName("my icon") === "MyIcon" && componentName("24px") === "Svg24px" && componentName("") === "Icon");

const tree = parseSvgTree('<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="i" style="color: red"><title>Logo</title><path fill="#123" stroke-width="2" d="M1 1"/><style>.a{fill:red}</style></svg>');
check("tree: root found, comment dropped", tree?.name === "svg" && tree.children.length === 3, JSON.stringify(tree));
if (tree) {
  const react = svgToReact(tree, DEFAULT_REACT_OPTIONS).code;
  check("react: typed props", react.includes("props: SVGProps<SVGSVGElement>") && react.includes("{...props}"), react);
  check("react: renamed attributes", react.includes('className="i"') && react.includes('strokeWidth="2"') && react.includes('style={{ color: "red" }}'), react);
  check("react: CSS in a template literal", react.includes("{`.a{fill:red}`}"), react);

  const jsx = svgToReact(tree, { ...DEFAULT_REACT_OPTIONS, target: "jsx" }).code;
  check("jsx: just the element", jsx.startsWith("<svg") && !jsx.includes("{...props}") && !jsx.includes("import"), jsx);

  const cc = svgToReact(tree, { ...DEFAULT_REACT_OPTIONS, currentColor: true, removeSize: true }).code;
  check("currentColor replaces colours", cc.includes('fill="currentColor"') && !cc.includes("#123"), cc);

  const native = svgToReact(tree, { ...DEFAULT_REACT_OPTIONS, target: "native", name: "logo" });
  check("native: imports what it uses", native.code.includes('import Svg, { Path } from "react-native-svg";'), native.code);
  check("native: no xmlns, class, title or style", !/xmlns|className|<title|<style|Title/.test(native.code), native.code);
  check("native: component named from input", native.code.includes("export function Logo(props: SvgProps)"), native.code);
}
const fo = parseSvgTree('<svg><blink/><rect/></svg>');
check("native: unknown elements are listed as dropped", fo !== null && svgToReact(fo, { ...DEFAULT_REACT_OPTIONS, target: "native" }).dropped.join() === "blink");

const long = parseSvgTree('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="240" height="240" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M0 0"/></svg>');
if (long) {
  const code = svgToReact(long, { ...DEFAULT_REACT_OPTIONS, target: "jsx" }).code;
  check("long tags break one attribute per line", code.split("\n")[1]?.trim().startsWith("xmlns="), code);
}

// ── Source positions ──
const src = '<svg viewBox="0 0 2 2">\n  <!-- <rect/> in a comment -->\n  <g fill="red">\n    <rect width="1" height="1"/>\n  </g>\n</svg>';
const ann = annotateSvg(src);
check("annotate: every element tagged, comments skipped", ann.ranges.length === 3 && (ann.tagged.match(/data-uxi=/g) ?? []).length === 3, ann.tagged);
check("annotate: ranges cover start to end tag", src.slice(ann.ranges[1].from, ann.ranges[1].to).startsWith("<g") && src.slice(ann.ranges[1].from, ann.ranges[1].to).endsWith("</g>"), JSON.stringify(ann.ranges));
check("annotate: self-closing element range", src.slice(ann.ranges[2].from, ann.ranges[2].to) === '<rect width="1" height="1"/>');
check("annotate: root spans the file", ann.ranges[0].from === 0 && ann.ranges[0].to === src.length);
check("annotate: attribute with > inside quotes", annotateSvg('<svg><text title="a>b">x</text></svg>').ranges.length === 2);
check("cursor finds the innermost element", elementAt(ann.ranges, src.indexOf("width")) === 2 && elementAt(ann.ranges, src.indexOf('fill="red"')) === 1);

// ── One element ──
const doc = '<svg viewBox="0 0 10 10">\n  <rect id="a" fill="red" width="1"/>\n  <circle id="b" style="fill: blue; stroke: #000" r="2"/>\n  <g id="c"><path id="d" d="M0 0"/></g>\n</svg>\n';
const rs = annotateSvg(doc).ranges; // 0 svg, 1 rect, 2 circle, 3 g, 4 path
check("start tag attributes", startTag(doc, rs[1])?.attrs.id === "a" && startTag(doc, rs[2])?.name === "circle");
check("paint from style wins", paintOf(startTag(doc, rs[2])?.attrs ?? {}).fill === "blue" && paintOf(startTag(doc, rs[1])?.attrs ?? {}).fill === "red");
const fillAttr = setPaint(doc, rs[1], "fill", "#00ff00").text;
check("set fill attribute", fillAttr.includes('<rect id="a" fill="#00ff00" width="1"/>'), fillAttr);
const fillStyle = setPaint(doc, rs[2], "fill", "#123456").text;
check("set fill inside style", fillStyle.includes('style="fill: #123456; stroke: #000"'), fillStyle);
const newAttr = setPaint(doc, rs[4], "stroke-width", "3").text;
check("add a new attribute to a self-closing tag", newAttr.includes('<path id="d" d="M0 0" stroke-width="3"/>'), newAttr);
const del = deleteElement(doc, rs[1]);
check("delete removes the element and its line", !del.text.includes("<rect") && del.text.split("\n").length === doc.split("\n").length - 1 && del.at === null, del.text);
const delInline = deleteElement(doc, rs[4]).text;
check("delete inline keeps the parent", delInline.includes('<g id="c"></g>'), delInline);
const dup = duplicateElement(doc, rs[1]);
check("duplicate on its own line", (dup.text.match(/<rect id="a"/g) ?? []).length === 2 && dup.text.slice(dup.at ?? 0).startsWith('<rect id="a"'), dup.text);
check("siblings share a parent", JSON.stringify(siblingsOf(rs, 2)) === "[1,2,3]" && JSON.stringify(siblingsOf(rs, 4)) === "[4]");
const up = moveElement(doc, rs, 1, "up");
check("move up swaps with the next sibling", up.text.indexOf('id="b"') < up.text.indexOf('id="a"') && up.text.slice(up.at ?? 0).startsWith('<rect id="a"'), up.text);
const down = moveElement(doc, rs, 3, "down");
check("move down swaps with the previous sibling", down.text.indexOf('id="c"') < down.text.indexOf('id="b"') && down.text.slice(down.at ?? 0).startsWith('<g id="c"'), down.text);
check("no move past the ends", moveElement(doc, rs, 3, "up").text === doc && moveElement(doc, rs, 4, "down").text === doc);
const n1 = nudgeElement(doc, rs[1], 1, 0).text;
const r1 = annotateSvg(n1).ranges[1];
const n2 = nudgeElement(n1, r1, 2, -3).text;
check("nudge adds, then updates, one translate", n2.includes('transform="translate(3 -3)"') && (n2.match(/translate/g) ?? []).length === 1, n2);
const g2 = nudgeElement('<svg><g transform="rotate(45)"/></svg>', annotateSvg('<svg><g transform="rotate(45)"/></svg>').ranges[1], 5, 5).text;
check("nudge keeps an existing transform after it", g2.includes('transform="translate(5 5) rotate(45)"'), g2);

// ── Editor: new shapes, layers ──
const box = { x: 0, y: 0, w: 100, h: 100 };
check("new rect in the middle", shapeMarkup("rect", box) === '<rect x="37.5" y="37.5" width="25" height="25" rx="3.125" fill="#e0a072"/>', shapeMarkup("rect", box));
const ins = insertElement(doc, rs, 0, shapeMarkup("circle", box));
check("insert as the root's last child, indented", ins.text.includes('</g>\n  <circle cx="50"') && ins.text.endsWith("\n</svg>\n") && ins.text.slice(ins.at ?? 0).startsWith("<circle"), ins.text);
const insG = insertElement(doc, rs, 3, "<rect/>");
check("insert into an inline group", insG.text.includes('<path id="d" d="M0 0"/><rect/></g>'), insG.text);
check("no insert into a self-closing parent", insertElement(doc, rs, 1, "<x/>").at === null);
const layers = layersOf(doc, rs);
check("layers: names and depth", JSON.stringify(layers.map((l) => `${l.depth}${l.name}`)) === JSON.stringify(["0rect", "0circle", "0g", "1path"]), JSON.stringify(layers));
const withDefs = '<svg><defs><linearGradient id="g"><stop/></linearGradient></defs><title>t</title><g><circle r="1"/></g></svg>';
check("first shape skips defs, title and groups", firstShape(withDefs, annotateSvg(withDefs).ranges) === 6);

// ── Text, canvas ──
const tdoc = '<svg viewBox="0 0 100 50" width="200" height="100"><text x="1">Tom &amp; Jerry</text><text><tspan>a</tspan></text></svg>';
const trs = annotateSvg(tdoc).ranges;
check("text content reads entities", textContentOf(tdoc, trs[1])?.value === "Tom & Jerry" && textContentOf(tdoc, trs[1])?.editable === true);
check("text with tspans isn't editable", textContentOf(tdoc, trs[2])?.editable === false);
const tset = setTextContent(tdoc, trs[1], "A < B").text;
check("set text escapes", tset.includes('<text x="1">A &lt; B</text>'), tset);
check("set text leaves tspans alone", setTextContent(tdoc, trs[2], "x").text === tdoc);
const vb = setViewBox(tdoc, { x: 10, y: 5, w: 50, h: 25 });
check("viewBox trim keeps the scale", vb.includes('viewBox="10 5 50 25"') && vb.includes('width="100"') && vb.includes('height="50"'), vb);
check("pad and square", JSON.stringify(padBox({ x: 10, y: 10, w: 20, h: 10 }, 2, true)) === JSON.stringify({ x: 8, y: 3, w: 24, h: 24 }));

// ── Edits ──
const sq = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" width="40" height="20"><rect width="10" height="20"/></svg>';
const cw = rotateSvg(sq, "cw");
check("rotate: viewBox turns, size swaps", /viewBox="-20 0 20 40"/.test(cw) && /width="20"/.test(cw) && /height="40"/.test(cw), cw);
check("rotate: content wrapped once", /<g transform="rotate\(90\)"><rect[^>]*\/><\/g><\/svg>$/.test(cw), cw);
const ccw = rotateSvg(sq, "ccw");
check("rotate back: viewBox", /viewBox="0 -40 20 40"/.test(ccw), ccw);
const four = rotateSvg(rotateSvg(rotateSvg(rotateSvg(sq, "cw"), "cw"), "cw"), "cw");
check("four turns: original size again", /width="40"/.test(four) && /height="20"/.test(four) && /viewBox="0 0 40 20"/.test(four), four);
const fx = flipSvg(sq, "x");
check("flip x: mirrored about the box", fx.includes('<g transform="matrix(-1 0 0 1 40 0)">') && fx.includes('viewBox="0 0 40 20"'), fx);
const fy = flipSvg('<svg width="10" height="30"><path d="M0 0"/></svg>', "y");
check("flip y without viewBox adds one", fy.includes('matrix(1 0 0 -1 0 30)') && fy.includes('viewBox="0 0 10 30"'), fy);

check("set size", /width="80" height="40"/.test(setSvgSize(sq, 80, 40)));
const unsized = removeSvgSize('<svg width="24" height="12"><path/></svg>');
check("remove size keeps a viewBox", !/\swidth=/.test(unsized.split(">")[0]) && unsized.includes('viewBox="0 0 24 12"'), unsized);

check("colour forms normalise", normalizeColour("#ABC") === "#aabbcc" && normalizeColour("rgb(255, 0, 16)") === "#ff0010" && normalizeColour("White") === "#ffffff" && normalizeColour("url(#a)") === null && normalizeColour("currentColor") === null);
const art = `<svg><style>.a{fill:#f00;stroke: red }</style><rect fill="#FF0000" style="stroke:#00f;fill:white"/><use href="#f00"/><stop stop-color='#00F'/></svg>`;
const colours = findColours(art);
check("find colours: grouped and counted", JSON.stringify(colours) === JSON.stringify([{ hex: "#ff0000", count: 3 }, { hex: "#0000ff", count: 2 }, { hex: "#ffffff", count: 1 }]), JSON.stringify(colours));
const swapped = replaceColour(art, "#ff0000", "#123456");
check("replace colour: every spelling, nothing else", swapped.includes(".a{fill:#123456;stroke: #123456 }") && swapped.includes('fill="#123456"') && swapped.includes('href="#f00"'), swapped);
check("replace colour: other colours untouched", swapped.includes("stroke:#00f") && swapped.includes("stop-color='#00F'"), swapped);

// ── Optimize ──
async function main() {
  const out = await optimizeSvg(SAMPLE_SVG, DEFAULT_OPTIMIZE);
  check("optimize shrinks the sample", out.length < SAMPLE_SVG.length, `${out.length} vs ${SAMPLE_SVG.length}`);
  check("optimize keeps the viewBox and title", out.includes("viewBox") && out.includes("<title>"), out);
  const noDims = await optimizeSvg(SAMPLE_SVG, { ...DEFAULT_OPTIMIZE, removeDimensions: true, keepTitle: false });
  const rootTag = /<svg[^>]*>/.exec(noDims)?.[0] ?? "";
  check("remove dimensions and title", !/\swidth=/.test(rootTag) && rootTag.includes("viewBox") && !noDims.includes("<title>"), noDims);
  const precise = await optimizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><path d="M1.123456 2.987654L3 4"/></svg>', { ...DEFAULT_OPTIMIZE, precision: 1 });
  check("precision rounds path data", precise.includes("1.1") && !precise.includes("1.12"), precise);
  let threw = false;
  try {
    await optimizeSvg("<svg><rect></svg>", DEFAULT_OPTIMIZE);
  } catch {
    threw = true;
  }
  check("broken SVG throws", threw);

  console.log(`\n${pass + fail} checks, ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
void main();
