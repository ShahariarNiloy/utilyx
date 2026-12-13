/**
 * Data for the keyboard landing page: the tool keys, the "I want to …"
 * sentence and the tool directory. Pure data, no React.
 *
 * Every slug is checked against the live tool list when the module loads,
 * so a renamed or removed tool fails the build instead of shipping a dead
 * link.
 */

import { getToolBySlug, TOOLS, type ToolCategory } from "@/lib/tools-registry";
import { IMPLEMENTED_TOOL_SLUGS, LIVE_CATEGORIES } from "@/lib/implemented-tools";

function live(slug: string): string {
  if (!getToolBySlug(slug) || !IMPLEMENTED_TOOL_SLUGS.has(slug)) {
    throw new Error(`Landing page references "${slug}", which is not a live tool.`);
  }
  return slug;
}

/** A tool's display name from the registry. */
export function toolName(slug: string): string {
  return getToolBySlug(slug)?.name ?? slug;
}

// ── Keyboard ────────────────────────────────────────────────────────────

export interface KeyTool {
  slug: string;
  /** Short label printed on the key. */
  label: string;
  name: string;
}

/** The lit keys, most-used tools first (the first one is lit by default; phones show the first 20). */
const KEY_SLUGS: [string, string][] = [
  ["json-formatter", "JSON"],
  ["jwt-decoder", "JWT"],
  ["merge-pdf", "Merge PDF"],
  ["image-compressor", "Compress"],
  ["regex-tester", "Regex"],
  ["base64", "Base64"],
  ["diff-checker", "Diff"],
  ["json-to-typescript", "Types"],
  ["color-converter", "Colour"],
  ["curl-to-python", "cURL"],
  ["timestamp-converter", "Time"],
  ["uuid-generator", "UUID"],
  ["cron-parser", "Cron"],
  ["sql-formatter", "SQL"],
  ["image-converter", "Convert"],
  ["url-encoder", "URL"],
  ["markdown-preview", "Markdown"],
  ["case-converter", "Case"],
  ["compress-pdf", "Shrink PDF"],
  ["password-generator", "Password"],
  ["json-diff", "JSON diff"],
  ["xml-formatter", "XML"],
  ["yaml-to-json", "YAML"],
  ["csv-to-json", "CSV"],
  ["split-pdf", "Split PDF"],
  ["sign-pdf", "Sign PDF"],
  ["seo-checker", "SEO"],
  ["code-formatter", "Code"],
];

export const KEY_TOOLS: readonly KeyTool[] = KEY_SLUGS.map(([slug, label]) => ({ slug: live(slug), label, name: toolName(slug) }));

/** Where the lit keys sit on the 4 × 11 board, in key order (the rest are blank keys). */
export const KEY_SLOTS: readonly number[] = [1, 2, 4, 5, 7, 8, 9, 12, 13, 15, 16, 17, 19, 20, 23, 24, 25, 27, 28, 29, 31, 34, 35, 36, 37, 39, 40, 42];

// ── "I want to …" sentence ──────────────────────────────────────────────

export interface Target {
  label: string;
  slug: string;
}

export interface Thing {
  label: string;
  /** One target opens one tool; several make the sentence end in "to …". */
  targets: Target[];
  /** Shown before the target ("to TypeScript"); omitted when there is one fixed tool. */
  hasTo: boolean;
}

export interface Verb {
  label: string;
  things: Thing[];
}

const one = (label: string, slug: string): Thing => ({ label, targets: [{ label: "", slug: live(slug) }], hasTo: false });
const to = (label: string, targets: [string, string][]): Thing => ({
  label,
  targets: targets.map(([t, slug]) => ({ label: t, slug: live(slug) })),
  hasTo: true,
});

export const VERBS: readonly Verb[] = [
  { label: "format", things: [one("JSON", "json-formatter"), one("SQL", "sql-formatter"), one("XML", "xml-formatter"), one("other code", "code-formatter")] },
  {
    label: "convert",
    things: [
      to("JSON", [["TypeScript", "json-to-typescript"], ["Zod", "json-to-zod"], ["Go", "json-to-go"], ["Python", "json-to-python"], ["Rust", "json-to-rust"], ["YAML", "json-to-yaml"], ["XML", "json-to-xml"], ["CSV", "json-to-csv"]]),
      to("YAML", [["JSON", "yaml-to-json"]]),
      to("CSV", [["JSON", "csv-to-json"]]),
      to("a cURL command", [["Python", "curl-to-python"], ["fetch", "curl-to-fetch"], ["axios", "curl-to-axios"], ["Go", "curl-to-go"], ["PHP", "curl-to-php"]]),
      to("an image", [["JPG, PNG, WebP or AVIF", "image-converter"]]),
      to("a timestamp", [["a date", "timestamp-converter"]]),
      to("a colour", [["HEX, RGB, HSL or OKLCH", "color-converter"]]),
      to("text", [["another case", "case-converter"]]),
      to("a PDF", [["images", "pdf-to-image"]]),
      to("images", [["a PDF", "image-to-pdf"]]),
    ],
  },
  { label: "compare", things: [one("two texts", "diff-checker"), one("two JSON documents", "json-diff")] },
  { label: "encode", things: [one("Base64", "base64"), one("a URL", "url-encoder"), one("HTML entities", "html-entity")] },
  { label: "decode", things: [one("a JWT", "jwt-decoder"), one("Base64", "base64"), one("a URL", "url-encoder")] },
  {
    label: "generate",
    things: [
      one("a UUID", "uuid-generator"),
      one("a password", "password-generator"),
      one("a JSON Schema", "json-schema"),
      one("a cURL command", "curl-generator"),
      one("hreflang tags", "hreflang-generator"),
      one("robots.txt", "robots-txt-generator"),
      one("Open Graph tags", "open-graph-generator"),
      one("JSON-LD", "json-ld-generator"),
      one("a blur placeholder", "blur-placeholder"),
    ],
  },
  {
    label: "check",
    things: [
      one("a regex", "regex-tester"),
      one("a cron schedule", "cron-parser"),
      one("a page's SEO", "seo-checker"),
      one("a sitemap", "sitemap-validator"),
      one("a URL", "url-parser"),
      one("Markdown", "markdown-preview"),
      one("word count", "word-counter"),
    ],
  },
  { label: "shrink", things: [one("an image", "image-compressor"), one("a PDF", "compress-pdf")] },
  { label: "edit", things: [one("PDFs by merging them", "merge-pdf"), one("a PDF by splitting it", "split-pdf"), one("a PDF by signing it", "sign-pdf")] },
];

/** The sentence shown first: "I want to convert JSON to TypeScript". */
export const DEFAULT_SENTENCE = { verb: 1, thing: 0, target: 0 } as const;

// ── Directory ───────────────────────────────────────────────────────────

export interface DirectoryGroup {
  category: ToolCategory;
  tools: { slug: string; name: string }[];
}

/** Every live tool, grouped by category, biggest groups first. Alias pages (px-to-rem …) are left out. */
export const DIRECTORY: readonly DirectoryGroup[] = LIVE_CATEGORIES.map((category) => ({
  category,
  tools: TOOLS.filter((t) => t.category === category && t.showcase && IMPLEMENTED_TOOL_SLUGS.has(t.slug)).map((t) => ({ slug: t.slug, name: t.name })),
}))
  .filter((g) => g.tools.length > 0)
  .sort((a, b) => b.tools.length - a.tools.length);
