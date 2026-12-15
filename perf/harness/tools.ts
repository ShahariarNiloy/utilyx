/**
 * Per-tool harness config: one entry for every tool in the doc's test matrix.
 *
 * Each tool says how to put an input in (`input`), how to know the output
 * is ready (`done`, a cheap JS body run in the page), the size ladder up to
 * its top size, and its hard cases. Inputs come from `generators.ts`.
 */
import type { InputMethod } from "./probe";
import * as g from "./generators";

const { KB, MB, MARKER } = g;

export type ToolClass = "A" | "B" | "C" | "D";

export interface Payload {
  /** Cache key: same key → same bytes. */
  key: string;
  name: string;
  as: "text" | "blob";
  make: () => string | Uint8Array | Promise<string | Uint8Array>;
}

export interface CaseDef {
  id: string;
  label: string;
  kind: "size" | "hard" | "action";
  /** Input size in bytes (or count for count-based cases), for the size bucket. */
  size: number;
  payloads: Payload[];
  /** Overrides the tool's `done` (e.g. a case whose right answer is an error). */
  done?: string;
  /** JS run in the page before the measured input, for this case only. */
  prepare?: string;
  /**
   * Disk files handed to the tool's file input (like a real file picker:
   * disk-backed, not held in page memory). Replaces `payloads` as the input.
   */
  diskFiles?: () => Promise<string[]>;
  /** Empty the input field (real key presses) after `prepare`, before timing. */
  clearInput?: boolean;
  /** Case-specific unmeasured setup and measured input (override the tool's). */
  setup?: ToolConfig["setup"];
  input?: ToolConfig["input"];
  signature?: string;
  /** Full-speed timeout for this case, when the run's default is too short for it (doubled when throttled, as the default is). */
  timeoutMs?: number;
}

export interface ToolConfig {
  slug: string;
  name: string;
  cls: ToolClass;
  /** Top of the size ladder, in bytes (from the matrix). */
  top: number;
  /** Matrix "test input" column, for the report. */
  testInput: string;
  ladder: CaseDef[];
  hard: CaseDef[];
  /** Payload indexes → input method. */
  input: (ids: number[]) => InputMethod;
  /** Unmeasured steps before the measured input (e.g. diff's left side). */
  setup?: (ids: number[]) => { input: InputMethod; done: string }[];
  /** JS run in the page before setup, e.g. switch a mode. */
  prepare?: string;
  done: string;
  signature?: string;
  /** See StartSpec.anchor. */
  anchor?: string;
  /** Selector that must be visible before the run starts. */
  ready: string;
  /** Hard cases or ladders that are not yet possible, with the reason. */
  skipped?: { case: string; why: string }[];
  /** Is the tool live? (chmod-calculator is not.) */
  live?: boolean;
}

// ─── helpers ────────────────────────────────────────────────────────────

const LADDER = [1 * KB, 100 * KB, 1 * MB, 10 * MB, 50 * MB, 100 * MB];

export function sizeLabel(n: number): string {
  if (n >= MB) return `${+(n / MB).toFixed(1)} MB`;
  if (n >= KB) return `${+(n / KB).toFixed(1)} KB`;
  return `${n} B`;
}

const text = (key: string, make: () => string, name = `${key}.txt`): Payload => ({ key, name, as: "text", make });
const blob = (key: string, name: string, make: Payload["make"]): Payload => ({ key, name, as: "blob", make });

function ladder(top: number, mk: (size: number) => Payload[], sizes = LADDER): CaseDef[] {
  return sizes.map(Math.round).filter((s) => s <= top).map((s) => ({ id: `size-${sizeLabel(s).replace(/\s/g, "")}`, label: sizeLabel(s), kind: "size", size: s, payloads: mk(s) }));
}

const hard = (id: string, label: string, size: number, payloads: Payload[], done?: string): CaseDef => ({ id, label, kind: "hard", size, payloads, done });

const cmSel = (label: string) => `.cm-content[aria-label="${label}"]`;
const esc = (s: string) => JSON.stringify(s);

/** Switch an encoder tool to Decode before the measured input. */
// Switching decodes the sample (an error for Base64), so empty the field and let it settle first.
const DECODE = `const b = [...document.querySelectorAll('#tool-body [aria-label=Direction] button, #tool-body [aria-label=Direction] [role=radio]')].find(b => (b.textContent || '').trim() === 'Decode'); if (!b) throw new Error('no Decode button'); b.click(); await new Promise(r => setTimeout(r, 50)); const f = document.querySelector('#tool-body textarea'); if (f) setNative(f, ''); await new Promise(r => setTimeout(r, 600));`;
const decode = (c: CaseDef): CaseDef => ({ ...c, prepare: DECODE, clearInput: true });

/** For hard cases whose correct outcome is a clear refusal or error message: the message is the result. */
const ACCEPT_ALERT = `return !!q('#tool-body [role=alert]') || changed();`;

/** Fails the run when an alert is shown in the tool. */
const ALERT = `{ const a = q('#tool-body [role=alert]'); if (a) return 'error:' + head(a, 200); }`;

/** Ready when the signature changed and nothing says it's still working. */
function changedDone(busy = "Converting…|Formatting…|Parsing…|Working…|Loading…|Checking…", withAlert = true): string {
  return `${withAlert ? ALERT : ""} if (busy() || qa('#tool-body span, #tool-body p').some(s => s.childElementCount === 0 && /^(?:● )?(${busy})$/.test(s.textContent || ''))) return false; return changed();`;
}

const sigOf = (selector: string, n = 300) => `return head(q(${esc(selector)}), ${n});`;

// ─── JSON payloads ──────────────────────────────────────────────────────

const jRecords = (s: number) => [text(`json-records-${s}`, () => g.jsonRecords(s), "records.json")];
const jHard = {
  deep: hard("deep-10k", "10,000 nesting levels", 10_000 * 6, [text("json-deep-10000", () => g.jsonDeep(10_000), "deep.json")]),
  str: hard("string-10mb", "One 10 MB string value", 10 * MB, [text("json-str-10mb", () => g.jsonHugeString(10 * MB), "string.json")]),
  keys: hard("tiny-keys-1m", "1 million tiny keys", 12 * MB, [text("json-tinykeys-1m", () => g.jsonTinyKeys(1_000_000), "keys.json")]),
  err: (done: string) => hard("error-last-line", "Valid file with an error on the last line (1 MB)", 1 * MB, [text("json-err-1mb", () => g.jsonErrorAtEnd(1 * MB), "broken.json")], done),
};

/** The shared JSON converter shell (json-to-*, csv-to-json, yaml-to-json). */
function converter(o: {
  slug: string;
  name: string;
  top: number;
  testInput: string;
  inLabel: string;
  /** Selector of the output (CodeMirror content or a <pre>). */
  out: string;
  mk: (s: number) => Payload[];
  hard: CaseDef[];
  skipped?: ToolConfig["skipped"];
  /** Ladder sizes, when the default's top rung would sit on the tool's limit. */
  sizes?: number[];
}): ToolConfig {
  return {
    slug: o.slug,
    name: o.name,
    cls: "A",
    top: o.top,
    testInput: o.testInput,
    ladder: ladder(o.top, o.mk, o.sizes),
    hard: o.hard,
    input: ([i]) => ({ kind: "cm", selector: cmSel(o.inLabel), payload: i }),
    ready: cmSel(o.inLabel),
    done: changedDone(),
    signature: sigOf(o.out),
    skipped: o.skipped,
  };
}

const INVALID = (label: string) =>
  `return qa('#tool-body span[aria-live]').some(s => /Invalid ${label}/.test(s.textContent || '')) || !!q('#tool-body [role=alert]');`;

/**
 * The converter output: a <pre> for small results, the CodeMirror output
 * editor (aria-label "… output") for large ones or editor-backed languages.
 * Only the <pre> before; with a large output it vanished, the signature went
 * empty and read as a placeholder, and the case timed out.
 */
const CODE_OUT = '#tool-body .cm-content[aria-label$=" output"], #tool-body pre';

/** Done when the tool showed `aria-busy` and then cleared it (or the output visibly changed). */
const BUSY_THEN_IDLE = `${"{"} const a = q('#tool-body [role=alert]'); if (a) return 'error:' + head(a, 200); } if (q('#tool-body [aria-busy=true]')) { window.__sawBusy = 1; return false; } return !!window.__sawBusy || changed();`;

/** JS that sets `b` to the first tool button whose text starts with (or aria-label equals) `label`. */
function findButton(label: string): string {
  return `const b = [...document.querySelectorAll('#tool-body button, #tool-body [role=radio], #tool-body [role=tab]')].find(b => (b.textContent || '').trim().replace(/^[^\\w+]+/, '').startsWith(${esc(label)}) || b.getAttribute('aria-label') === ${esc(label)});`;
}

/** Click the first button in the tool whose text (or aria-label) starts with `label`. */
function clickButton(label: string): InputMethod {
  return {
    kind: "script",
    payloads: [],
    code: `window.__sawBusy = 0; ${findButton(label)} if (!b) throw new Error('no button ${label}'); b.click();`,
  };
}

/** The JSON formatter's Minify, by its keyboard shortcut (the button moved into a menu). */
const MINIFY_SHORTCUT: InputMethod = {
  kind: "script",
  payloads: [],
  code: `window.__sawBusy = 0; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', code: 'KeyM', ctrlKey: true, shiftKey: true, bubbles: true }));`,
};

/** What each PDF tool shows once a document is open and processed. */
const PDF_READY: Record<string, string> = {
  "compress-pdf": "Compressed · \\d",
  "split-pdf": "\\d+ pages? ·",
  "sign-pdf": "\\d+ page ?s? ·",
  "pdf-to-image": "\\d+ of \\d+ pages",
  "merge-pdf": "Merge & download · [1-9]",
};

// ─── Tools ──────────────────────────────────────────────────────────────

export const TOOLS: ToolConfig[] = [
  // ══ JSON ══
  {
    slug: "json-formatter",
    name: "JSON formatter",
    cls: "A",
    top: 100 * MB,
    testInput: "Array of records",
    // 49.9 MB rather than 50: the file picker's cap is 50 MiB, and the doc tested 49.9 MB.
    ladder: ladder(100 * MB, jRecords, [1 * KB, 100 * KB, 1 * MB, 10 * MB, 49.9 * MB, 100 * MB]),
    hard: [
      jHard.deep,
      jHard.str,
      jHard.keys,
      jHard.err(INVALID("JSON").replace("Invalid JSON", "Invalid|Error|error")),
      // Paste instead of the file picker (the 5 Dec test measured the picker only).
      { ...hard("paste-10mb", "Paste 10 MB (instead of the file picker)", 10 * MB, jRecords(10 * MB)), input: ([i]) => ({ kind: "cm", selector: cmSel("JSON input"), payload: i }) },
      { ...hard("paste-100mb", "Paste 100 MB (is paste capped too?)", 100 * MB, jRecords(100 * MB)), input: ([i]) => ({ kind: "cm", selector: cmSel("JSON input"), payload: i }) },
      // Paste has no cap (NOTES 37): probes above 100 MB, to find where it stops working.
      ...[200, 400].map((n) => ({ ...hard(`paste-${n}mb`, `Paste ${n} MB (probe)`, n * MB, jRecords(n * MB)), input: ([i]: number[]) => ({ kind: "cm" as const, selector: cmSel("JSON input"), payload: i }) })),
      // The doc's "Actions on a loaded 49.9 MB file".
      ...(
        [
          ["action-code-view", "Switch output to Code view (50 MB loaded)", "Code", false],
          ["action-format", "Format (50 MB loaded)", "Format", false],
          ["action-minify", "Minify (50 MB loaded, formatted first)", "Minify", true],
        ] as const
      ).map(([id, label, button, formatFirst]): CaseDef => ({
        id,
        label,
        kind: "hard",
        size: Math.round(49.9 * MB),
        payloads: jRecords(Math.round(49.9 * MB)),
        setup: ([i]) => [
          { input: { kind: "file", selector: "#tool-body input[type=file]", payloads: [i] }, done: `return /root\\[\\d/.test(head(q('[aria-label="Output view"]').parentElement.parentElement, 200));` },
          ...(formatFirst ? [{ input: clickButton("Format"), done: BUSY_THEN_IDLE }] : []),
        ],
        // Minify left the toolbar for the output ⋯ menu (a Radix menu that opens on
        // pointerdown); its Ctrl+Shift+M shortcut runs the same state.minify().
        input: () => (button === "Minify" ? MINIFY_SHORTCUT : clickButton(button)),
        done: button === "Code" ? undefined : BUSY_THEN_IDLE,
        // Code view: output lines; Format/Minify: the input editor's first lines change.
        signature: `return head(q('.cm-content[aria-label="JSON input"]'), 200) + '|' + head(q('[aria-label="Output view"]').parentElement.parentElement, 300);`,
      })),
    ],
    // The file picker, as in the 5 December test. Paste is measured as a hard case below.
    input: ([i]) => ({ kind: "file", selector: '#tool-body input[type=file]', payloads: [i] }),
    ready: cmSel("JSON input"),
    // Ready when the output view shows the new document (tree root, or code lines).
    // Large inputs show "Rendering…", then "Paste or load JSON" in the output while the worker parses. Before
    // both were caught, a 100 MB paste counted as done after 0.16 s instead of ~4.8 s. (Not the "Checking…"
    // badge: for small inputs it waits on a deliberate 300 ms debounce after the output is already shown.)
    done: `${ALERT} const v = q('[aria-label="Output view"]'); if (!v || busy()) return false; return changed() && !/Parsing|Formatting|Loading/.test(text('#tool-body [aria-live]', 80)) && !/Paste or load JSON/.test(head(v.parentElement.parentElement, 400));`,
    signature: `const v = q('[aria-label="Output view"]'); const p = v && v.parentElement && v.parentElement.parentElement; return head(p, 600);`,
  },
  converter({
    slug: "json-schema",
    name: "JSON Schema generator",
    top: 50 * MB,
    testInput: "Array of records with mixed types",
    inLabel: "JSON input",
    out: cmSel("JSON Schema output"),
    mk: (s) => [text(`json-mixed-${s}`, () => g.jsonMixed(s), "mixed.json")],
    hard: [hard("unique-keys-10mb", "Every record has different keys (10 MB)", 10 * MB, [text("json-uniq-10mb", () => g.jsonUniqueKeys(10 * MB))])],
  }),
  {
    slug: "json-diff",
    name: "JSON diff",
    cls: "A",
    top: 25 * MB,
    testInput: "Two versions of one document (size is per side)",
    ladder: ladder(25 * MB, (s) => {
      const k = `json-pair-${s}`;
      let pair: [string, string] | null = null;
      const get = () => (pair ??= g.jsonPair(s, 50));
      return [text(`${k}-a`, () => get()[0], "a.json"), text(`${k}-b`, () => get()[1], "b.json")];
    }, [1 * KB, 100 * KB, 1 * MB, 10 * MB, 25 * MB]),
    hard: [
      (() => {
        let pair: [string, string] | null = null;
        const get = () => (pair ??= g.jsonPairAllChanged(1 * MB));
        return hard("all-changed-1mb", "Every value changed, arrays reordered (1 MB per side)", 1 * MB, [
          text("json-pairall-1mb-a", () => get()[0], "a.json"),
          text("json-pairall-1mb-b", () => get()[1], "b.json"),
        ]);
      })(),
    ],
    setup: ([a]) => [{ input: { kind: "cm", selector: cmSel("Original JSON"), payload: a }, done: "return true;" }],
    input: ([, b]) => ({ kind: "cm", selector: cmSel("Changed JSON"), payload: b }),
    ready: cmSel("Changed JSON"),
    done: changedDone("Comparing…|Working…"),
    signature: `return qa('#tool-body span, #tool-body p').filter(s => s.childElementCount === 0 && /differences?|identical|No differences/i.test(s.textContent || '')).map(s => s.textContent).join('|');`,
  },
  ...(
    [
      ["json-to-typescript", "JSON → TypeScript"],
      ["json-to-zod", "JSON → Zod"],
      ["json-to-go", "JSON → Go"],
      ["json-to-python", "JSON → Python"],
      ["json-to-rust", "JSON → Rust"],
    ] as const
  ).map(([slug, name]) =>
    converter({
      slug,
      name,
      top: 10 * MB,
      testInput: "Nested API response",
      inLabel: "JSON input",
      out: CODE_OUT,
      mk: (s) => [text(`json-api-${s}`, () => g.jsonApiResponse(s), "api.json")],
      hard: [
        hard("distinct-keys-5000", "5,000 distinct keys, arrays of mixed types", 150 * KB, [text("json-distinct-5000", () => g.jsonDistinctKeys(5000))]),
      ],
    }),
  ),
  ...(
    [
      ["json-to-yaml", "JSON → YAML", "YAML output"],
      ["json-to-xml", "JSON → XML", "XML output"],
    ] as const
  ).map(([slug, name, out]) =>
    converter({
      slug,
      name,
      top: 50 * MB,
      testInput: "Array of records",
      inLabel: "JSON input",
      out: cmSel(out),
      mk: jRecords,
      hard: [
        hard("special-keys-1mb", "Keys with special characters (1 MB)", 1 * MB, [text("json-special-1mb", () => g.jsonSpecialKeys(1 * MB))]),
        hard("deep-1000", "Deep nesting (1,000 levels)", 6 * KB, [text("json-deep-1000", () => g.jsonDeep(1000))]),
      ],
    }),
  ),
  converter({
    slug: "json-to-csv",
    name: "JSON → CSV",
    top: 50 * MB,
    testInput: "Flat array of records",
    inLabel: "JSON input",
    out: cmSel("CSV output"),
    mk: jRecords,
    hard: [hard("uneven-1mb", "Nested objects, uneven keys (1 MB)", 1 * MB, [text("json-uneven-1mb", () => g.jsonUneven(1 * MB))])],
  }),
  converter({
    slug: "yaml-to-json",
    name: "YAML → JSON",
    top: 20 * MB,
    testInput: "Multi-document YAML",
    inLabel: "YAML input",
    out: cmSel("JSON output"),
    mk: (s) => [text(`yaml-multi-${s}`, () => g.yamlMultiDoc(s), "multi.yaml")],
    hard: [hard("alias-expansion", "Anchors and aliases that expand heavily (9^6 nodes)", 1 * KB, [text("yaml-alias-6", () => g.yamlAliasBomb(6))], ACCEPT_ALERT)],
  }),
  converter({
    slug: "csv-to-json",
    name: "CSV → JSON",
    // The tool refuses inputs over 50 MB (NOTES decision 66), so the ladder stops there. 49.9 MB, as for the
    // JSON formatter: the generator's "50 MB" came out just over 50 MiB and was refused.
    top: 50 * MB,
    sizes: [1 * KB, 100 * KB, 1 * MB, 10 * MB, 49.9 * MB],
    testInput: "Rows of records (1 million rows ≈ 60 MB)",
    inLabel: "CSV input",
    out: cmSel("JSON output"),
    mk: (s) => [text(`csv-rows-${s}`, () => g.csvRows(s), "rows.csv")],
    hard: [
      hard("quoted-newlines-1mb", "Quoted fields with newlines (1 MB)", 1 * MB, [text("csv-quoted-1mb", () => g.csvQuotedNewlines(1 * MB))]),
      hard("cols-500", "500 columns × 2,000 rows", 4 * MB, [text("csv-wide-500", () => g.csvWide(500, 2000))]),
      // Between the ladder's 10 and 50 MB rungs, to find where it stops working at 4× CPU.
      ...[20, 30, 40].map((n) => hard(`probe-${n}mb`, `${n} MB rows (probe)`, n * MB, [text(`csv-rows-${n * MB}`, () => g.csvRows(n * MB), "rows.csv")])),
    ],
  }),

  // ══ Text ══
  {
    slug: "regex-tester",
    name: "Regex tester",
    cls: "A",
    top: 10 * MB,
    testInput: "Log text with a simple pattern",
    ladder: ladder(10 * MB, (s) => [text("regex-pattern-email", () => "(\\w+)@([\\w.]+)\\.com"), text(`log-${s}`, () => g.logText(s))]),
    hard: [
      hard("catastrophic", "Catastrophic pattern (a+)+$ on 30 a's then b", 31, [text("regex-cat", () => "(a+)+$"), text("regex-cat-text", () => "a".repeat(30) + "b")], ACCEPT_ALERT),
      hard("matches-1m", "1 million matches", 2 * MB, [text("regex-word", () => "\\w"), text("regex-1m-text", () => "ab".repeat(500_000))]),
    ],
    setup: ([p]) => [{ input: { kind: "value", selector: '#tool-body input[placeholder="Type a pattern"]', payload: p }, done: "return true;" }],
    input: ([, t]) => ({ kind: "value", selector: '#tool-body textarea[placeholder^="Paste or type text"]', payload: t }),
    ready: '#tool-body textarea[placeholder^="Paste or type text"]',
    done: changedDone("Matching…|Working…"),
    signature: `return qa('#tool-body span').filter(s => s.childElementCount === 0 && /match(es)?$|^No match|timed out|too slow/i.test(s.textContent || '')).map(s => s.textContent).join('|');`,
  },
  {
    slug: "case-converter",
    name: "Case converter",
    cls: "A",
    top: 10 * MB,
    testInput: "Plain prose",
    ladder: ladder(10 * MB, (s) => [text(`prose-lines-${s}`, () => g.proseLines(s))]),
    hard: [hard("one-line-1mb", "One line with no spaces (1 MB)", 1 * MB, [text("oneline-1mb", () => g.oneLongLine(1 * MB))])],
    input: ([i]) => ({ kind: "auto", textarea: "textarea#cs-in", cm: "#cs-in .cm-content", payload: i }),
    ready: "#cs-in",
    done: changedDone(),
    signature: sigOf(CODE_OUT),
  },
  {
    slug: "diff-checker",
    name: "Diff checker",
    cls: "A",
    top: 10 * MB,
    testInput: "Two versions of a text file (size is per side)",
    ladder: ladder(10 * MB, (s) => {
      let pair: [string, string] | null = null;
      const get = () => (pair ??= g.textPair(s, 20));
      return [text(`textpair-${s}-a`, () => get()[0]), text(`textpair-${s}-b`, () => get()[1])];
    }),
    hard: [
      (() => {
        let pair: [string, string] | null = null;
        const get = () => (pair ??= g.textPair(1 * MB, 1));
        return hard("every-line-1mb", "Every line different (1 MB per side)", 1 * MB, [text("textpair-all-1mb-a", () => get()[0]), text("textpair-all-1mb-b", () => get()[1])]);
      })(),
      hard("one-5mb-line", "One 5 MB line", 5 * MB, [text("line5-a", () => g.oneLongLine(5 * MB)), text("line5-b", () => g.oneLongLine(5 * MB - 1) + "y")]),
    ],
    setup: ([a]) => [{ input: { kind: "cm", selector: cmSel("Original text"), payload: a }, done: "return true;" }],
    input: ([, b]) => ({ kind: "cm", selector: cmSel("Changed text"), payload: b }),
    ready: cmSel("Changed text"),
    done: changedDone("Comparing…|Working…"),
    signature: `return qa('#tool-body span').filter(s => s.childElementCount === 0 && /differences?|identical/i.test(s.textContent || '')).map(s => s.textContent).join('|');`,
  },
  {
    slug: "svg-viewer",
    name: "SVG viewer",
    cls: "A",
    top: 5 * MB,
    testInput: "Illustration (paths, circles, rects)",
    ladder: ladder(5 * MB, (s) => [text(`svg-${s}`, () => g.svgDoc(s), "drawing.svg")], [1 * KB, 100 * KB, 1 * MB, 5 * MB]),
    hard: [hard("one-path-1mb", "One 1 MB path", 1 * MB, [text("svg-onepath-1mb", () => g.svgOnePath(1 * MB))])],
    input: ([i]) => ({ kind: "cm", selector: cmSel("SVG code"), payload: i }),
    ready: cmSel("SVG code"),
    // Done when the linked preview has drawn the new SVG.
    done: `const f = q('#tool-body iframe'); if (!f || !changed()) return false; const d = f.contentDocument; return !!(d && d.readyState === 'complete' && d.querySelector('svg'));`,
    signature: `const f = q('#tool-body iframe'); return f ? String((f.getAttribute('srcdoc') || '').length) : '';`,
  },
  {
    slug: "markdown-preview",
    name: "Markdown preview",
    cls: "A",
    top: 5 * MB,
    testInput: "Long document",
    ladder: ladder(5 * MB, (s) => [text(`md-${s}`, () => g.markdownDoc(s), "doc.md")], [1 * KB, 100 * KB, 1 * MB, 5 * MB]),
    hard: [
      hard("table-10k", "10,000-row table", 250 * KB, [text("md-table-10k", () => g.markdownTable(10_000))]),
      hard("code-1000", "1,000 code blocks", 60 * KB, [text("md-code-1000", () => g.markdownCodeBlocks(1000))]),
    ],
    input: ([i]) => ({ kind: "cm", selector: cmSel("Markdown"), payload: i }),
    ready: cmSel("Markdown"),
    done: `return !busy() && changed();`,
    // The rendered preview: its first heading/paragraph.
    signature: `const el = q('#tool-body article h1, #tool-body article h2, #tool-body .prose h1, #tool-body .prose h2'); return el ? el.textContent : '';`,
  },
  {
    slug: "word-counter",
    name: "Word / character counter",
    cls: "A",
    top: 50 * MB,
    testInput: "Plain prose",
    ladder: ladder(50 * MB, (s) => [text(`prose-${s}`, () => g.prose(s))]),
    hard: [hard("emoji-1mb", "Emoji and non-Latin text (1 MB)", 1 * MB, [text("emoji-1mb", () => g.emojiText(1 * MB))])],
    // A <textarea> in older builds, the shared editor in newer ones.
    input: ([i]) => ({ kind: "auto", textarea: "textarea#wc-in", cm: "#wc-in .cm-content", payload: i }),
    ready: "#wc-in",
    done: changedDone("Counting…"),
    signature: `return head(q('#tool-body [aria-live]'), 200);`,
  },

  // ══ Code ══
  ...(
    [
      ["sql-formatter", "SQL formatter", "SQL input", 5 * MB, "Mixed queries", (s: number) => [text(`sql-${s}`, () => g.sqlQueries(s), "q.sql")], [
        // The same 1 MB as the ladder rung, but "done" is the first output on screen (streamed batches),
        // not the complete result.
        {
          ...hard("first-output-1mb", "1 MB mixed queries: time to first output", 1 * MB, [text(`sql-${1 * MB}`, () => g.sqlQueries(1 * MB), "q.sql")]),
          signature: `return [head(a.out, 400)];`,
          done: `if (!a.out) return 'error:output panel not found'; return changed();`,
        },
        hard("insert-1mb", "One 1 MB INSERT", 1 * MB, [text("sql-insert-1mb", () => g.sqlBigInsert(1 * MB))]),
        hard("nested-50", "50 nested subqueries", 4 * KB, [text("sql-nested-50", () => g.sqlNested(50))]),
      ]],
      ["xml-formatter", "XML formatter", "XML input", 50 * MB, "Record list", (s: number) => [text(`xml-${s}`, () => g.xmlRecords(s), "r.xml")], [
        hard("deep-10k", "10,000 nesting levels", 70 * KB, [text("xml-deep-10k", () => g.xmlDeep(10_000))]),
        hard("cdata-10mb", "Large CDATA block (10 MB)", 10 * MB, [text("xml-cdata-10mb", () => g.xmlCdata(10 * MB))]),
      ]],
      ["code-formatter", "Code formatter", "JavaScript input", 5 * MB, "Source file (JavaScript)", (s: number) => [text(`js-${s}`, () => g.jsSource(s), "a.js")], [
        hard("minified-1mb", "Minified one-line bundle (1 MB)", 1 * MB, [text("js-min-1mb", () => g.jsMinified(1 * MB))]),
        hard("syntax-error-end", "Syntax error at the end (100 KB)", 100 * KB, [text("js-err-100k", () => g.jsSource(100 * KB) + "\nfunction (")], `return !!q('#tool-body [role=alert]') || qa('#tool-body span').some(s => /error|Unexpected/i.test(s.textContent || ''));`),
      ]],
    ] as const
  ).map(
    ([slug, name, label, top, testInput, mk, hardCases]): ToolConfig => ({
      slug,
      name,
      cls: "A",
      top,
      testInput,
      ladder: ladder(top, mk),
      hard: [...hardCases],
      input: ([i]) => ({ kind: "cm", selector: cmSel(label), payload: i }),
      ready: cmSel(label),
      // Two anchors found once: the status bar (the "● Formatted" line, where there is one) and the
      // output panel (under its "N lines" header). Done needs every anchor's text to change, so the
      // output itself is on screen, not just a "Formatting…" status.
      anchor: `const spans = qa('#tool-body span').filter(s => s.childElementCount === 0); const st = spans.find(s => /^● /.test(s.textContent || '')); const hd = spans.find(s => /^\\d+ lines?$/.test(s.textContent || '')); return { st: st ? st.parentElement : null, out: hd ? hd.parentElement.parentElement : null };`,
      signature: `const out = head(a.out, 400); return a.st ? [head(a.st, 300).replace(/\\d+(\\.\\d+)? ?m?s\\b/g, ''), out] : [out];`,
      done: `${ALERT} if (!a.out) return 'error:output panel not found'; if (busy()) return false; return changed();`,
    }),
  ),

  // ══ Encoding ══
  ...(
    [
      ["base64", "Base64 encoder / decoder", "#b64-in", 50 * MB, "Text, then a binary file", (s: number) => [text(`prose-${s}`, () => g.prose(s))], [
        decode(hard("wrapped-1mb", "Line-wrapped Base64 input, decode (1 MB)", 1 * MB, [text("b64-wrapped-1mb", () => g.base64Wrapped(1 * MB))])),
        decode(hard("bad-padding", "Invalid padding, decode (100 KB)", 100 * KB, [text("b64-badpad-100k", () => g.base64BadPadding(100 * KB))], `return changed() || !!q('#tool-body [role=alert]');`)),
      ]],
      ["url-encoder", "URL encoder / decoder", "#url-in", 10 * MB, "Query strings", (s: number) => [text(`urlq-${s}`, () => g.urlQuery(s))], [
        decode(hard("malformed-100kb", "Malformed percent sequences, decode (100 KB)", 100 * KB, [text("url-malformed-100k", () => g.urlMalformed(100 * KB))], `return changed() || !!q('#tool-body [role=alert]');`)),
      ]],
      ["html-entity", "HTML entity encoder / decoder", "#ent-in", 10 * MB, "HTML document", (s: number) => [text(`html-${s}`, () => g.htmlDoc(s))], [
        decode(hard("all-entities-1mb", "Every character an entity, decode (1 MB)", 1 * MB, [text("ent-all-1mb", () => g.htmlAllEntities(1 * MB))])),
        decode(hard("unknown-entities-100kb", "Unknown entities, decode (100 KB)", 100 * KB, [text("ent-unknown-100k", () => g.htmlUnknownEntities(100 * KB))])),
      ]],
    ] as const
  ).map(
    ([slug, name, sel, top, testInput, mk, hardCases]): ToolConfig => ({
      slug,
      name,
      cls: "A",
      top,
      testInput,
      ladder: ladder(top, mk),
      hard: [...hardCases],
      // The input is a <textarea> in older builds and the shared editor in newer ones.
      input: ([i]) => ({ kind: "auto", textarea: `textarea${sel}`, cm: `#tool-body ${sel} .cm-content`, payload: i }),
      ready: sel,
      done: changedDone("Encoding…|Decoding…|Working…"),
      signature: `return head(q('#tool-body pre'), 200) + '|' + text('#tool-body span[class*=tabular], #tool-body span', 0);`,
    }),
  ),

  // ══ Calc ══
  {
    slug: "timestamp-converter",
    name: "Timestamp converter",
    cls: "C",
    top: 100_000,
    testInput: "Single timestamps",
    ladder: [
      { id: "single", label: "One timestamp", kind: "action", size: 10, payloads: [text("ts-one", () => "1765000000")] },
      { id: "iso", label: "ISO string", kind: "action", size: 24, payloads: [text("ts-iso", () => "2026-12-05T10:00:00.000Z")] },
    ],
    hard: [
      hard("ms", "Milliseconds", 13, [text("ts-ms", () => "1765000000123")]),
      hard("year-3000", "Year outside 1970–2100", 11, [text("ts-3000", () => "32503680000")]),
    ],
    skipped: [{ case: "Pasted list of 100,000 values", why: "The tool takes one value at a time; there is no list input to paste into." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[type=text]', payload: i }),
    ready: '#tool-body input[type=text]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body'), 3000);`,
  },
  {
    slug: "uuid-generator",
    name: "UUID / ULID generator",
    cls: "C",
    top: 1_000_000,
    testInput: "Bulk generation",
    ladder: [{ id: "generate-default", label: "Generate (default count)", kind: "action", size: 5, payloads: [] }],
    hard: [
      {
        id: "generate-max",
        label: "Largest count the control allows",
        kind: "hard",
        size: 0,
        payloads: [],
        prepare: `for (let k = 0; k < 2000; k++) { const b = [...document.querySelectorAll('#tool-body button')].find(b => b.getAttribute('aria-label') === 'More' || b.textContent === 'More'); if (!b || b.disabled) break; b.click(); await new Promise(r => setTimeout(r, 0)); }`,
      },
    ],
    skipped: [{ case: "1 million IDs", why: "The count control has a fixed maximum; the max-count case measures that instead." }],
    prepare: `if (location.hash === '#max') {}`,
    input: () => clickButton("Generate"),
    ready: '#tool-body ol',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body ol'), 200);`,
  },
  {
    slug: "cron-parser",
    name: "Cron expression parser",
    cls: "C",
    top: 10_000,
    testInput: "Single expressions",
    ladder: [{ id: "single", label: "One expression", kind: "action", size: 12, payloads: [text("cron-1", () => "*/15 9-17 * * 1-5")] }],
    hard: [
      hard("never-fires", "Expression that never fires (30 Feb)", 10, [text("cron-never", () => "0 0 30 2 *")]),
      hard("lists-50", "Every field a list of many values", 400, [
        text("cron-lists", () =>
          [Array.from({ length: 50 }, (_, i) => i % 60), Array.from({ length: 24 }, (_, i) => i), Array.from({ length: 31 }, (_, i) => i + 1), Array.from({ length: 12 }, (_, i) => i + 1), Array.from({ length: 7 }, (_, i) => i)]
            .map((a) => a.join(","))
            .join(" "),
        ),
      ]),
    ],
    skipped: [{ case: "10,000 expressions in a row", why: "The tool parses one expression; measured as single-field latency instead." }],
    input: ([i]) => ({ kind: "value", selector: "#cron-expr", payload: i }),
    ready: "#cron-expr",
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body'), 4000);`,
  },
  {
    slug: "chmod-calculator",
    name: "Chmod calculator",
    cls: "C",
    top: 4096,
    testInput: "Every permission combination",
    ladder: [],
    hard: [],
    live: false,
    skipped: [{ case: "All", why: "Not yet live; test when the tool ships." }],
    input: () => ({ kind: "script", payloads: [], code: "" }),
    ready: "body",
    done: "return true;",
  },

  // ══ Security ══
  {
    slug: "jwt-decoder",
    name: "JWT decoder",
    cls: "A",
    top: 1 * MB,
    testInput: "Signed token with a typical payload",
    ladder: ladder(1 * MB, (s) => [text(`jwt-${s}`, () => g.jwt(s))], [1 * KB, 100 * KB, 1 * MB]),
    hard: [hard("malformed", "Malformed segments", 60, [text("jwt-bad", () => g.jwtMalformed())], `return changed() || !!q('#tool-body [role=alert]');`)],
    skipped: [{ case: "RS256 verification with a 4096-bit key", why: "Needs a generated key pair pasted into the key field; not automated yet." }],
    input: ([i]) => ({ kind: "value", selector: "#jwt-token", payload: i }),
    ready: "#jwt-token",
    done: changedDone("Verifying…|Decoding…"),
    signature: `return head(q('#tool-body section[aria-label="Payload"]'), 300) + head(q('#tool-body section[aria-label="Header"]'), 100);`,
  },
  {
    slug: "password-generator",
    name: "Password generator",
    cls: "C",
    top: 100_000,
    testInput: "Generate",
    ladder: [{ id: "generate", label: "Generate new", kind: "action", size: 20, payloads: [] }],
    hard: [
      {
        id: "max-length",
        label: "Maximum length with every character set on",
        kind: "hard",
        size: 0,
        payloads: [],
        prepare: `const r = document.querySelector('#tool-body input[type=range]'); if (r) setNative(r, r.max); for (const b of document.querySelectorAll('#tool-body button[aria-pressed="false"], #tool-body [role=switch][aria-checked="false"]')) b.click();`,
      },
    ],
    skipped: [{ case: "Bulk 100,000 passwords", why: "The tool generates one password at a time; there is no bulk control." }],
    input: () => clickButton("Generate new"),
    ready: '#tool-body output',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body output'), 400);`,
  },

  // ══ Design ══
  {
    slug: "color-converter",
    name: "Color converter",
    cls: "C",
    top: 1000,
    testInput: "Single colours",
    ladder: [{ id: "single", label: "One colour", kind: "action", size: 7, payloads: [text("color-hex", () => "#3366cc")] }],
    hard: [
      hard("oklch-out-of-gamut", "Out-of-gamut OKLCH value", 24, [text("color-oklch", () => "oklch(0.9 0.4 150)")]),
      hard("invalid", "Invalid input", 7, [text("color-bad", () => "#zzzzzz")]),
      {
        id: "drag-200",
        label: "200 rapid changes (picker drag)",
        kind: "hard",
        size: 200,
        payloads: [],
      },
    ],
    input: ([i]) =>
      i === undefined
        ? {
            kind: "script",
            payloads: [],
            code: `const el = document.querySelector('#tool-body input[type=text]'); for (let k = 0; k < 200; k++) { setNative(el, '#' + (0x100000 + k * 4099).toString(16).slice(-6)); await new Promise(r => setTimeout(r, 1)); } setNative(el, '#123456');`,
          }
        : { kind: "value", selector: '#tool-body input[type=text]', payload: i },
    ready: '#tool-body input[type=text]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body'), 3000);`,
  },
  {
    slug: "css-unit-converter",
    name: "CSS unit converter",
    cls: "C",
    top: 1 * MB,
    testInput: "Single values",
    ladder: [{ id: "single", label: "One value", kind: "action", size: 4, payloads: [text("css-val", () => "37.5")] }],
    hard: [hard("calc", "calc() expression", 20, [text("css-calc", () => "calc(100% - 2rem)")])],
    skipped: [{ case: "Pasted stylesheet (1 MB)", why: "Bulk convert lives in a menu dialog; not automated yet." }],
    input: ([i]) => ({ kind: "value", selector: "#css-value", payload: i }),
    ready: "#css-value",
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body'), 3000);`,
  },

  // ══ Network ══
  {
    slug: "url-parser",
    name: "URL parser",
    cls: "A",
    top: 1 * MB,
    testInput: "URL with a long query string",
    ladder: ladder(1 * MB, (s) => [text(`longurl-${s}`, () => g.longUrl(s))], [1 * KB, 100 * KB, 1 * MB]),
    hard: [
      hard("params-10k", "10,000 query parameters", 120 * KB, [text("url-params-10k", () => g.urlManyParams(10_000))]),
      hard("idn", "Internationalised domain", 60, [text("url-idn", () => `https://bücher.例え.jp/${MARKER}?q=ü`)]),
    ],
    input: ([i]) => ({ kind: "value", selector: "#up-in", payload: i }),
    ready: "#up-in",
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body'), 4000);`,
  },
  ...(["curl-to-code", "curl-to-fetch", "curl-to-axios", "curl-to-python", "curl-to-go", "curl-to-php"] as const).map(
    (slug): ToolConfig => ({
      slug,
      name: `cURL → ${slug === "curl-to-code" ? "code" : slug.slice(8)}`,
      cls: "A",
      top: 5 * MB,
      testInput: "Command with headers and a JSON body",
      ladder: ladder(5 * MB, (s) => [text(`curl-${s}`, () => g.curlJson(s))], [1 * KB, 100 * KB, 1 * MB, 5 * MB]),
      hard: [
        hard("headers-500", "500 headers", 20 * KB, [text("curl-h500", () => g.curlManyHeaders(500))]),
        hard("multipart-quoting", "Multipart form, nested shell quoting", 200, [text("curl-mp", () => g.curlMultipart())]),
      ],
      input: ([i]) => ({ kind: "value", selector: "#curl-in", payload: i }),
      ready: "#curl-in",
      done: changedDone(),
      // Small output is a highlighted <pre><code>; over 100 KB it's the read-only editor.
      signature: `return head(q('#tool-body pre code') || q('#tool-body .cm-content[aria-label="Generated code"]') || q('#tool-body code'), 300);`,
    }),
  ),
  {
    slug: "curl-generator",
    name: "cURL generator",
    cls: "C",
    top: 5 * MB,
    testInput: "Form with headers and body",
    ladder: ladder(5 * MB, (s) => [text(`json-records-${s}`, () => g.jsonRecords(s))], [1 * KB, 100 * KB, 1 * MB, 5 * MB]),
    hard: [],
    skipped: [{ case: "500 header rows; binary body", why: "Needs 500 'Add header' clicks; not automated yet." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body textarea[aria-label="JSON body"]', payload: i }),
    ready: '#tool-body textarea[aria-label="JSON body"]',
    done: changedDone(),
    // Small output is a highlighted <pre><code>; over 100 KB it's the read-only editor.
    signature: `return head(q('#tool-body pre code') || q('#tool-body .cm-content[aria-label="Generated code"]') || q('#tool-body code'), 400);`,
  },

  // ══ SEO ══
  {
    slug: "seo-checker",
    name: "SEO checker",
    cls: "A",
    top: 5 * MB,
    testInput: "A typical article page (pasted source)",
    ladder: ladder(5 * MB, (s) => [text(`page-${s}`, () => g.pageHtml(s), "page.html")], [1 * KB, 100 * KB, 1 * MB, 5 * MB]),
    hard: [hard("links-5000", "Page with 5,000 links", 300 * KB, [text("page-links-5000", () => g.pageHtml(100 * KB, 5000), "links.html")])],
    skipped: [{ case: "Redirecting / timing-out live page", why: "Only localhost is tested; live fetches are out of scope." }],
    prepare: `const b = [...document.querySelectorAll('#tool-body button')].find(b => /Paste source/.test(b.textContent || '')); b && b.click();`,
    input: ([i]) => ({
      kind: "script",
      payloads: [i],
      code: `const ed = document.querySelector('#tool-body .cm-content'); const ta = document.querySelector('#tool-body textarea'); if (ed) { const dt = new DataTransfer(); dt.setData('text/plain', P[0]); ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); } else if (ta) setNative(ta, P[0]); const b = [...document.querySelectorAll('#tool-body button')].find(b => /^Check/.test(b.textContent || '')); b && !b.disabled && b.click();`,
    }),
    ready: "#tool-body",
    done: `return !busy() && changed();`,
    // The report's summary card (score and counts). The old signature read the first lists
    // in #tool-body, which since the report redesign are the page content's, so it never changed.
    signature: `return head(q('#tool-body section[aria-label="Summary"]'), 300);`,
  },
  {
    slug: "hreflang-validator",
    name: "Hreflang validator",
    cls: "A",
    top: 500,
    testInput: "Page head with 20 language versions (pasted)",
    ladder: [20, 100, 500].map((n) => ({ id: `alternates-${n}`, label: `${n} alternates`, kind: "size" as const, size: n * 80, payloads: [text(`head-alt-${n}`, () => g.headWithAlternates(n))] })),
    hard: [hard("invalid-codes", "Invalid language codes", 2 * KB, [text("head-bad", () => g.headWithAlternates(20).replace(/hreflang="x0(\d\d)"/g, 'hreflang="zz-$1-bad"'))])],
    input: ([i]) => ({ kind: "cm", selector: cmSel("Page head HTML"), payload: i }),
    ready: cmSel("Page head HTML"),
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body ul[aria-label="Hreflang tags found"]'), 300) + head(q('#tool-body ul[aria-label="Checks"]'), 200);`,
  },
  {
    slug: "sitemap-validator",
    name: "Sitemap validator",
    cls: "A",
    top: 50 * MB,
    testInput: "Sitemap file",
    ladder: ladder(50 * MB, (s) => [text(`sitemap-${s}`, () => g.sitemap(s), "sitemap.xml")]),
    hard: [
      hard("urls-50000", "50,000 URLs", 3 * MB, [text("sitemap-50000", () => g.sitemapUrls(50_000))]),
      hard("index", "Sitemap index (1,000 sitemaps)", 80 * KB, [text("sitemap-index-1000", () => g.sitemapIndex(1000))]),
      hard("malformed-end", "Malformed XML at the end (1 MB)", 1 * MB, [text("sitemap-bad-1mb", () => g.sitemap(1 * MB, true))]),
    ],
    input: ([i]) => ({ kind: "cm", selector: cmSel("Paste your sitemap.xml"), payload: i }),
    ready: cmSel("Paste your sitemap.xml"),
    done: changedDone("Checking…|Validating…"),
    signature: `return head(q('#tool-body [aria-label="Summary"]'), 300);`,
  },
  {
    slug: "hreflang-generator",
    name: "Hreflang generator",
    cls: "C",
    top: 500,
    testInput: "5 language rows",
    ladder: [{ id: "edit-5-rows", label: "Edit a field (5 rows)", kind: "action", size: 5, payloads: [text("hl-url", () => `https://example.com/${MARKER}/`)] }],
    hard: [
      {
        id: "edit-200-rows",
        label: "Edit a field with 200 rows",
        kind: "hard",
        size: 200,
        payloads: [text("hl-url", () => `https://example.com/${MARKER}/`)],
        prepare: `for (let k = 0; k < 196; k++) { ${findButton("+ Add a language")} if (!b) throw new Error('no add button'); b.click(); await new Promise(r => setTimeout(r, 0)); } if (document.querySelectorAll('#tool-body input[placeholder="en-GB"]').length < 200) throw new Error('rows not added');`,
      },
    ],
    skipped: [{ case: "500 rows", why: "Measured at 200 rows: adding rows is one click each, and 500 clicks dominate run time." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[placeholder="https://example.com/"]', payload: i }),
    ready: '#tool-body input[placeholder="https://example.com/"]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="Hreflang tags"]'), 600);`,
  },
  {
    slug: "hreflang-sitemap",
    name: "Hreflang sitemap",
    cls: "C",
    top: 500_000,
    testInput: "URLs × languages (pasted CSV)",
    ladder: [
      [100, 10],
      [1000, 10],
      [10_000, 10],
      [10_000, 50],
    ].map(([u, l]) => ({ id: `urls-${u}x${l}`, label: `${u.toLocaleString("en-US")} URLs × ${l} languages`, kind: "size" as const, size: u * l * 40, payloads: [text(`hls-${u}x${l}`, () => g.hreflangSitemapCsv(u, l))] })),
    hard: [],
    input: ([i]) => ({ kind: "value", selector: "#tool-body textarea", payload: i }),
    ready: "#tool-body textarea",
    done: changedDone(),
    signature: `return head(q('#tool-body [aria-label="sitemap.xml"]'), 300) + head(q('#tool-body ul[aria-label="Checks"]'), 200);`,
  },
  {
    slug: "canonical-generator",
    name: "Canonical generator",
    cls: "C",
    top: 100_000,
    testInput: "Single URLs",
    ladder: [{ id: "single", label: "One URL", kind: "action", size: 60, payloads: [text("canon-1", () => `https://WWW.Example.com/${MARKER}/Post/index.html?utm_source=x&b=2&a=1#top`)] }],
    hard: [hard("long-url-100kb", "URL with a 100 KB query", 100 * KB, [text("longurl-102400", () => g.longUrl(100 * KB))])],
    skipped: [{ case: "Pasted list of 100,000 URLs", why: "The tool takes one URL at a time." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[type=text]', payload: i }),
    ready: '#tool-body input[type=text]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="Canonical"]'), 400);`,
  },
  {
    slug: "robots-txt-generator",
    name: "Robots.txt generator",
    cls: "C",
    top: 5000,
    testInput: "Rules plus the path tester",
    ladder: [{ id: "edit-path", label: "Edit a rule path", kind: "action", size: 10, payloads: [text("robots-path", () => `/${MARKER}/`)] }],
    hard: [],
    skipped: [{ case: "5,000 rules; 500 KB file", why: "Rules are added one click at a time; the only bulk path loads a live site, which is out of scope." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[placeholder="/path"]', payload: i }),
    ready: '#tool-body input[placeholder="/path"]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="robots.txt"]'), 400);`,
  },
  {
    slug: "open-graph-generator",
    name: "Open Graph generator",
    cls: "C",
    top: 20 * MB,
    testInput: "Form fields and an image",
    ladder: [{ id: "title", label: "Edit the title", kind: "action", size: 40, payloads: [text("og-title", () => `${MARKER} title for sharing`)] }],
    hard: [hard("long-title", "Very long title (10,000 characters)", 10_000, [text("og-long", () => MARKER + "x".repeat(10_000))])],
    skipped: [{ case: "20 MB image preview", why: "Measured with the image tools; this field only previews a local image." }],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[placeholder="Page title for sharing"]', payload: i }),
    ready: '#tool-body input[placeholder="Page title for sharing"]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="Paste into <head>"]'), 400);`,
  },
  {
    slug: "meta-preview",
    name: "Meta preview",
    cls: "C",
    top: 10_000,
    testInput: "Title and description while typing",
    ladder: [{ id: "title", label: "Edit the title", kind: "action", size: 40, payloads: [text("mp-title", () => `${MARKER} — a page title`)] }],
    hard: [hard("long-10k", "10,000-character title with emoji", 10_000, [text("mp-long", () => MARKER + "😀日本".repeat(3300))])],
    input: ([i]) => ({ kind: "value", selector: '#tool-body input[placeholder="Your page title"]', payload: i }),
    ready: '#tool-body input[placeholder="Your page title"]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="Paste into <head>"]'), 400);`,
  },
  {
    slug: "json-ld-generator",
    name: "JSON-LD generator",
    cls: "C",
    top: 500,
    testInput: "One schema type",
    ladder: [{ id: "headline", label: "Edit the headline", kind: "action", size: 40, payloads: [text("ld-title", () => `${MARKER} headline`)] }],
    hard: [
      {
        id: "switch-type",
        label: "Switch type with data filled in",
        kind: "hard",
        size: 0,
        payloads: [],
      },
    ],
    skipped: [{ case: "500 FAQ items", why: "Items are added one click at a time; not automated yet." }],
    input: ([i]) =>
      i === undefined
        ? { kind: "script", payloads: [], code: `const b = [...document.querySelectorAll('#tool-body button')].find(b => b.textContent === 'Product'); b && b.click();` }
        : { kind: "value", selector: '#tool-body input[placeholder="How we made utilyx private by default"]', payload: i },
    ready: '#tool-body input[type=text]',
    done: `return !busy() && changed();`,
    signature: `return head(q('#tool-body [aria-label="Paste into <head> or <body>"]'), 400);`,
  },

  // ══ Image (class B) ══
  ...(["image-compressor", "image-converter"] as const).map(
    (slug): ToolConfig => ({
      slug,
      name: slug === "image-compressor" ? "Image compressor" : "Image converter",
      cls: "B",
      top: 100,
      testInput: "Phone-sized photos",
      ladder: [1, 10].map((n) => ({
        id: `photos-${n}`,
        label: `${n} × 12 MP photo`,
        kind: "size" as const,
        size: n * 12_000_000,
        payloads: Array.from({ length: n }, (_, k) => blob(`png-4000x3000-${k}`, `photo-${k}.png`, () => g.png(4000, 3000, { seed: 20 + k }))),
      })),
      hard: [
        hard("mp-50", "50-megapixel image", 50_000_000, [blob("png-7072x7072", "big.png", () => g.png(7072, 7072, { noise: 0.05 }))]),
        // Took 111 s at 4× CPU, past the 60 s default (it timed out at full speed), so it gets 300 s.
        { ...hard("files-100", "100 files at once (1 MP each)", 100_000_000, Array.from({ length: 100 }, (_, k) => blob(`png-1200x800-${k}`, `img-${k}.png`, () => g.png(1200, 800, { seed: 200 + k })))), timeoutMs: 300_000 },
        hard("transparent", "Transparent PNG (4 MP)", 4_000_000, [blob("png-alpha-2000", "alpha.png", () => g.png(2000, 2000, { alpha: true }))]),
        // Phone-like JPEGs handed over from disk, as a file picker does.
        ...[10, 100].map((n): CaseDef => ({
          id: `jpeg12mp-${n}`,
          label: `${n} × 12 MP JPEG photos (from disk)`,
          kind: "hard",
          size: n * 12_000_000,
          payloads: [],
          diskFiles: async () => (await import("./photos")).ensurePhotos(n),
          // 100 photos took 88–152 s at full speed, past the 60 s default.
          ...(n === 100 ? { timeoutMs: 300_000 } : {}),
        })),
      ],
      skipped: [
        { case: "Animated file", why: "No animated-image generator in the harness yet." },
        { case: "HEIC / HEIC with multiple frames", why: "No HEIC encoder available to generate inputs." },
        { case: "AVIF encoding of a large image", why: "Covered by the converter's output-format option; not switched in this run." },
      ],
      input: (ids) => ({ kind: "file", selector: '#tool-body input[type=file]', payloads: ids }),
      ready: '#tool-body input[type=file]',
      // Ready when every file has a result: the converter's "N of N ready", the compressor's "Saved N%" with nothing busy.
      done:
        slug === "image-converter"
          ? `${ALERT} const t = head(q('#tool-body'), 20000); const m = /(\\d+) of (\\d+) ready/.exec(t); return !!m && m[1] === m[2] && Number(m[2]) === h_count();`.replace("h_count()", "window.__perf.expected")
          : `${ALERT} const t = head(q('#tool-body section[aria-label=Images]'), 20000); if (/Compressing…|Updating…|Queued|Waiting/.test(t)) return false; return /Saved \\d+%|larger/i.test(t) && new RegExp('^' + window.__perf.expected + ' images?').test(text('#tool-body section[aria-label=Images] h2', 40));`,
    }),
  ),
  {
    slug: "blur-placeholder",
    name: "Blur placeholder",
    cls: "B",
    top: 50_000_000,
    testInput: "One photo",
    ladder: [{ id: "photo-12mp", label: "12 MP photo", kind: "size", size: 12_000_000, payloads: [blob("png-4000x3000-0", "photo.png", () => g.png(4000, 3000, { seed: 20 }))] }],
    hard: [
      hard("mp-50", "50-megapixel image", 50_000_000, [blob("png-7072x7072", "big.png", () => g.png(7072, 7072, { noise: 0.05 }))]),
      hard("transparent", "Transparent image", 4_000_000, [blob("png-alpha-2000", "alpha.png", () => g.png(2000, 2000, { alpha: true }))]),
      hard("aspect", "Extreme aspect ratio (8000 × 100)", 800_000, [blob("png-8000x100", "wide.png", () => g.png(8000, 100))]),
    ],
    input: (ids) => ({ kind: "file", selector: '#tool-body input[type=file]', payloads: ids }),
    ready: '#tool-body input[type=file]',
    done: `${ALERT} return changed();`,
    signature: `return head(q('#tool-body pre[aria-label="Base64 image code"]'), 300);`,
  },

  // ══ PDF (class B) ══
  ...(
    [
      ["compress-pdf", "Compress PDF", 500 * MB, "20-page text file"],
      ["split-pdf", "Split PDF", 2000, "50-page file"],
      ["sign-pdf", "Sign PDF", 500, "5-page file"],
      ["pdf-to-image", "PDF to image", 500, "20-page file"],
      ["merge-pdf", "Merge PDF", 500 * MB, "3 files of 10 pages"],
    ] as const
  ).map(([slug, name, top, testInput]): ToolConfig => {
    const sizes: CaseDef[] =
      slug === "compress-pdf" || slug === "merge-pdf"
        ? [1 * MB, 10 * MB, 50 * MB, 100 * MB, 500 * MB].map((s) => ({
            id: `size-${sizeLabel(s).replace(/\s/g, "")}`,
            label: sizeLabel(s),
            kind: "size" as const,
            size: s,
            payloads: [blob(`pdf-size-${s}`, `doc-${sizeLabel(s)}.pdf`, () => g.pdfOfSize(s))],
          }))
        : [20, 100, 500, 2000]
            .filter((p) => p <= top)
            .map((p) => ({ id: `pages-${p}`, label: `${p} pages`, kind: "size" as const, size: p, payloads: [blob(`pdf-pages-${p}`, `doc-${p}p.pdf`, () => g.pdf(p))] }));
    const base: CaseDef =
      slug === "merge-pdf"
        ? { id: "three-10p", label: "3 files of 10 pages", kind: "size", size: 30, payloads: [0, 1, 2].map((k) => blob(`pdf-pages-10-${k}`, `part-${k}.pdf`, () => g.pdf(10, { title: `${MARKER}-${k}` }))) }
        : { id: "pages-20", label: "20 pages", kind: "size", size: 20, payloads: [blob("pdf-pages-20", "doc-20p.pdf", () => g.pdf(20))] };
    const hardCases: CaseDef[] = [];
    if (slug === "compress-pdf") hardCases.push(hard("scanned-20", "Scanned pages (20 image pages)", 40 * MB, [blob("pdf-size-41943040", "scan.pdf", () => g.pdfOfSize(40 * MB))]));
    if (slug === "merge-pdf") hardCases.push(hard("files-50", "50 files", 50, Array.from({ length: 50 }, (_, k) => blob(`pdf-pages-10-${k}`, `part-${k}.pdf`, () => g.pdf(10, { title: `${MARKER}-${k}` })))));
    if (slug === "split-pdf") hardCases.push(hard("pages-2000", "2,000 pages", 2000, [blob("pdf-pages-2000", "doc-2000p.pdf", () => g.pdf(2000))]));
    return {
      slug,
      name,
      cls: "B",
      top,
      testInput,
      ladder: slug === "merge-pdf" || slug === "compress-pdf" ? [base, ...sizes] : sizes,
      hard: hardCases,
      skipped: [{ case: "Password-protected file", why: "pdf-lib cannot write encrypted PDFs, so the harness cannot generate one." }],
      input: (ids) => ({ kind: "file", selector: '#tool-body input[type=file]', payloads: ids }),
      ready: '#tool-body input[type=file]',
      // Ready when the document is open (and, for compress, the result is in) and nothing is still loading.
      // The ready text is checked in the first 8,000 characters and on the tool's buttons:
      // with 50 files listed, "Merge & download · N pages" sits past character 13,000.
      done: `${ALERT} const t = head(q('#tool-body'), 8000); if (/(Opening|Reading|Loading|Compressing|Working)[^…]{0,20}…/.test(t)) return false; const re = new RegExp(${esc(PDF_READY[slug])}); return re.test(t) || qa('#tool-body button').some(b => re.test(b.textContent || ''));`,
      signature: `return head(q('#tool-body'), 8000);`,
    };
  }),
  {
    slug: "image-to-pdf",
    name: "Image to PDF",
    cls: "B",
    top: 200,
    testInput: "10 photos",
    ladder: [10, 50, 200].map((n) => ({
      id: `images-${n}`,
      label: `${n} images (1 MP)`,
      kind: "size" as const,
      size: n,
      payloads: Array.from({ length: n }, (_, k) => blob(`png-1200x800-${k}`, `img-${k}.png`, () => g.png(1200, 800, { seed: 200 + k }))),
    })),
    hard: [hard("mp-50", "50-megapixel image", 50_000_000, [blob("png-7072x7072", "big.png", () => g.png(7072, 7072, { noise: 0.05 }))])],
    input: (ids) => ({ kind: "file", selector: '#tool-body input[type=file]', payloads: ids }),
    ready: '#tool-body input[type=file]',
    done: `${ALERT} const t = head(q('#tool-body'), 6000); if (/Reading|Loading|Decoding/.test(t)) return false; return changed();`,
    signature: `return head(q('#tool-body'), 6000);`,
  },
];

export function toolBySlug(slug: string): ToolConfig | undefined {
  return TOOLS.find((t) => t.slug === slug);
}

/** The eight "Most used" tools on the catalogue page (tools-catalogue/catalogue-data.ts). */
export const MOST_USED = ["json-formatter", "json-to-typescript", "diff-checker", "jwt-decoder", "image-compressor", "image-converter", "json-diff", "base64"];

/** The regression check's top 10: the eight plus the two most-used text tools after them. */
export const REGRESSION_SET = [...MOST_USED, "regex-tester", "csv-to-json"];

/** The doc's order of tools: most used, then every tool that accepts a file, then the rest. */
export function planOrder(): ToolConfig[] {
  const live = TOOLS.filter((t) => t.live !== false);
  const first = MOST_USED.map((s) => live.find((t) => t.slug === s)).filter((t): t is ToolConfig => !!t);
  const files = live.filter((t) => !MOST_USED.includes(t.slug) && t.cls === "B");
  const rest = live.filter((t) => !first.includes(t) && !files.includes(t));
  return [...first, ...files, ...rest];
}
