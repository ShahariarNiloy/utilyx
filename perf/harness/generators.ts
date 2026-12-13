/**
 * Deterministic input generators for the stress plan.
 *
 * Every generator takes a target size in bytes and returns a string (or
 * bytes) of roughly that size. The same (kind, size) always produces the
 * same content, so runs are repeatable and inputs can be cached on disk.
 * Nothing here is random in the Math.random sense: a seeded PRNG drives it.
 */
import { deflateSync } from "node:zlib";

export const KB = 1024;
export const MB = 1024 * 1024;

/** Mulberry32: tiny seeded PRNG, good enough for test data. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  "the quick brown fox jumps over lazy dog lorem ipsum dolor sit amet consectetur adipiscing elit sed do " +
  "eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation " +
  "ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse"
).split(" ");

const FIRST = ["Ada", "Grace", "Alan", "Linus", "Margaret", "Ken", "Barbara", "Dennis", "Frances", "Edsger"];
const LAST = ["Lovelace", "Hopper", "Turing", "Torvalds", "Hamilton", "Thompson", "Liskov", "Ritchie", "Allen", "Dijkstra"];

/** Marker placed at the start of generated text so a tool's output can be checked. */
export const MARKER = "perfMarker";

function words(r: () => number, n: number): string {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]);
  return out.join(" ");
}

/** Repeat `piece(i)` until the joined output reaches `size` bytes. */
function fill(size: number, piece: (i: number) => string, sep = "", head = "", tail = ""): string {
  const parts: string[] = [];
  let len = head.length + tail.length;
  for (let i = 0; len < size || i === 0; i++) {
    const p = piece(i);
    parts.push(p);
    len += p.length + sep.length;
  }
  return head + parts.join(sep) + tail;
}

function record(r: () => number, i: number): Record<string, unknown> {
  const f = FIRST[i % FIRST.length];
  const l = LAST[Math.floor(r() * LAST.length)];
  return {
    id: i + 1,
    name: `${f} ${l}`,
    email: `${f.toLowerCase()}.${l.toLowerCase()}${i}@example.com`,
    active: r() > 0.3,
    score: Math.round(r() * 10000) / 100,
    tags: [WORDS[i % WORDS.length], WORDS[(i * 7) % WORDS.length]],
    address: { city: WORDS[(i * 3) % WORDS.length], zip: String(10000 + (i % 89999)) },
    createdAt: new Date(1_700_000_000_000 + i * 3_600_000).toISOString(),
  };
}

// ─── JSON ────────────────────────────────────────────────────────────────

/** Array of user records (the doc's "array of records"). First key is the marker. */
export function jsonRecords(size: number, seed = 1): string {
  const r = prng(seed);
  return fill(size, (i) => JSON.stringify(i === 0 ? { [MARKER]: true, ...record(r, i) } : record(r, i)), ",", "[", "]");
}

/** Records with mixed value types per key. */
export function jsonMixed(size: number): string {
  const r = prng(2);
  return fill(
    size,
    (i) => {
      const v = r();
      const mixed = v < 0.25 ? i : v < 0.5 ? String(i) : v < 0.75 ? null : [i, String(i)];
      return JSON.stringify({ [MARKER]: i, value: mixed, flag: i % 2 ? true : "yes", nested: i % 3 ? { a: i } : [i] });
    },
    ",",
    "[",
    "]",
  );
}

/** Every record has different keys. */
export function jsonUniqueKeys(size: number): string {
  return fill(size, (i) => JSON.stringify({ [MARKER]: i, [`key_${i}`]: i, [`other_${i % 997}`]: `v${i}` }), ",", "[", "]");
}

/** A nested API response with many distinct keys at the top. */
export function jsonApiResponse(size: number): string {
  const r = prng(3);
  const users = JSON.parse(jsonRecords(Math.max(256, size - 512), 4)) as unknown[];
  return JSON.stringify({ [MARKER]: { ok: true }, meta: { page: 1, total: users.length, next: null, seed: r() }, data: { users } });
}

/** One object with `n` distinct keys (5,000 in the matrix). */
export function jsonDistinctKeys(n: number): string {
  const o: Record<string, unknown> = { [MARKER]: 1 };
  for (let i = 0; i < n; i++) o[`field_${i}`] = i % 3 === 0 ? i : i % 3 === 1 ? `s${i}` : [i, `m${i}`, i % 2 === 0];
  return JSON.stringify(o);
}

/** `depth` levels of nesting (10,000 in the matrix). */
export function jsonDeep(depth: number): string {
  return `{"${MARKER}":` + '{"a":'.repeat(depth) + "1" + "}".repeat(depth) + "}";
}

/** One huge string value. */
export function jsonHugeString(size: number): string {
  return JSON.stringify({ [MARKER]: true, blob: "x".repeat(size) });
}

/** One object with `n` tiny keys (1 million in the matrix). */
export function jsonTinyKeys(n: number): string {
  const parts: string[] = [`"${MARKER}":1`];
  for (let i = 0; i < n; i++) parts.push(`"k${i}":${i % 10}`);
  return "{" + parts.join(",") + "}";
}

/** A valid-looking file with an error on the last line. */
export function jsonErrorAtEnd(size: number): string {
  const s = jsonRecords(size);
  return s.slice(0, -1) + ",}\n";
}

/** Keys with characters that are awkward in YAML/XML. */
export function jsonSpecialKeys(size: number): string {
  return fill(size, (i) => JSON.stringify({ [MARKER]: i, "a key": i, "x:y": "z", "<tag>": "&amp;", "1st": i, "ünï©ødé": "✓", "": "empty" }), ",", "[", "]");
}

/** Nested objects with uneven keys, for JSON → CSV. */
export function jsonUneven(size: number): string {
  return fill(size, (i) => JSON.stringify(i % 2 ? { [MARKER]: i, a: { b: { c: i } } } : { [MARKER]: i, d: [i, i + 1], e: `v${i}` }), ",", "[", "]");
}

/** Two versions of one document. The second changes every `every`-th value. */
export function jsonPair(size: number, every: number): [string, string] {
  const a = JSON.parse(jsonRecords(size)) as Record<string, unknown>[];
  const b = a.map((rec, i) => (i % every === 0 ? { ...rec, score: (rec.score as number) + 1, name: `${rec.name}!` } : rec));
  return [JSON.stringify(a, null, 2), JSON.stringify(b, null, 2)];
}

/** Same document, arrays reordered and every value changed. */
export function jsonPairAllChanged(size: number): [string, string] {
  const a = JSON.parse(jsonRecords(size)) as Record<string, unknown>[];
  const b = a
    .map((rec) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, typeof v === "number" ? v + 1 : typeof v === "string" ? v + "~" : v])))
    .reverse();
  return [JSON.stringify(a, null, 2), JSON.stringify(b, null, 2)];
}

// ─── YAML / CSV / XML ───────────────────────────────────────────────────

export function yamlMultiDoc(size: number): string {
  const r = prng(5);
  return fill(
    size,
    (i) => {
      const rec = record(r, i);
      return `---\n${i === 0 ? `${MARKER}: true\n` : ""}id: ${rec.id}\nname: "${rec.name}"\nemail: ${rec.email}\nactive: ${rec.active}\nscore: ${rec.score}\ntags:\n  - ${(rec.tags as string[])[0]}\n  - ${(rec.tags as string[])[1]}\naddress:\n  city: ${WORDS[i % WORDS.length]}\n  zip: "${10000 + i}"\n`;
    },
  );
}

/** Anchors and aliases that expand heavily (bounded: ~`levels` of 9-way fan-out). */
export function yamlAliasBomb(levels: number): string {
  const lines = [`${MARKER}: true`, `a0: &a0 ["lol","lol","lol","lol","lol","lol","lol","lol","lol"]`];
  for (let i = 1; i <= levels; i++) {
    const refs = Array.from({ length: 9 }, () => `*a${i - 1}`).join(",");
    lines.push(`a${i}: &a${i} [${refs}]`);
  }
  return lines.join("\n") + "\n";
}

export function csvRows(size: number): string {
  const r = prng(6);
  const head = `${MARKER},name,email,active,score,city\n`;
  return fill(size, (i) => {
    const rec = record(r, i);
    return `${rec.id},${rec.name},${rec.email},${rec.active},${rec.score},${WORDS[i % WORDS.length]}`;
  }, "\n", head);
}

export function csvWide(cols: number, rows: number): string {
  const head = [MARKER, ...Array.from({ length: cols - 1 }, (_, i) => `col${i}`)].join(",");
  const lines = [head];
  for (let r = 0; r < rows; r++) lines.push(Array.from({ length: cols }, (_, c) => String(r * cols + c)).join(","));
  return lines.join("\n");
}

export function csvQuotedNewlines(size: number): string {
  return fill(size, (i) => `${i},"line one\nline two, with comma",\"he said \"\"hi\"\"\"`, "\n", `${MARKER},note,quote\n`);
}

export function xmlRecords(size: number): string {
  const r = prng(7);
  return fill(
    size,
    (i) => {
      const rec = record(r, i);
      return `<user id="${rec.id}"><name>${rec.name}</name><email>${rec.email}</email><active>${rec.active}</active><score>${rec.score}</score></user>`;
    },
    "",
    `<?xml version="1.0"?><${MARKER}>`,
    `</${MARKER}>`,
  );
}

export function xmlDeep(depth: number): string {
  return `<${MARKER}>` + "<a>".repeat(depth) + "x" + "</a>".repeat(depth) + `</${MARKER}>`;
}

export function xmlCdata(size: number): string {
  return `<?xml version="1.0"?><${MARKER}><data><![CDATA[${"<b>&x</b> ".repeat(Math.ceil(size / 10))}]]></data></${MARKER}>`;
}

/** Sitemap with `n` URLs (sized by `size` when n is not given). */
export function sitemap(size: number, malformedEnd = false): string {
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
  const s = fill(size, (i) => `<url><loc>https://example.com/${MARKER}/page-${i}</loc><lastmod>2026-11-${String((i % 28) + 1).padStart(2, "0")}</lastmod></url>`, "\n", head, "\n</urlset>\n");
  return malformedEnd ? s.replace(/<\/urlset>\n$/, "<url><loc>https://example.com/x</loc>\n") : s;
}

export function sitemapUrls(n: number): string {
  const lines = [`<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`];
  for (let i = 0; i < n; i++) lines.push(`<url><loc>https://example.com/${MARKER}/p${i}</loc></url>`);
  lines.push("</urlset>");
  return lines.join("\n");
}

export function sitemapIndex(n: number): string {
  const lines = [`<?xml version="1.0" encoding="UTF-8"?>`, `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`];
  for (let i = 0; i < n; i++) lines.push(`<sitemap><loc>https://example.com/${MARKER}/sitemap-${i}.xml</loc></sitemap>`);
  lines.push("</sitemapindex>");
  return lines.join("\n");
}

// ─── Text ───────────────────────────────────────────────────────────────

export function prose(size: number): string {
  const r = prng(8);
  return fill(size, (i) => (i === 0 ? `${MARKER} ` : "") + words(r, 12 + Math.floor(r() * 12)) + ".", " ", "", "");
}

/** Prose with paragraphs (so line-based tools see many lines). */
export function proseLines(size: number): string {
  const r = prng(9);
  return fill(size, (i) => (i === 0 ? `${MARKER} ` : "") + words(r, 8 + Math.floor(r() * 10)), "\n");
}

export function oneLongLine(size: number): string {
  return MARKER + "x".repeat(Math.max(0, size - MARKER.length));
}

export function shortLines(n: number): string {
  const lines = [MARKER];
  for (let i = 0; i < n; i++) lines.push(WORDS[i % WORDS.length]);
  return lines.join("\n");
}

export function emojiText(size: number): string {
  const units = ["héllo wörld ", "日本語のテキスト ", "مرحبا بالعالم ", "😀🚀✨👩‍💻 ", "Ελληνικά ", "हिन्दी "];
  return fill(size, (i) => units[i % units.length], "", `${MARKER} `);
}

/** Two versions of a text file; every `every`-th line differs. */
export function textPair(size: number, every: number): [string, string] {
  const a = proseLines(size).split("\n");
  const b = a.map((l, i) => (i % every === 0 ? l + " changed" : l));
  return [a.join("\n"), b.join("\n")];
}

export function markdownDoc(size: number): string {
  const r = prng(10);
  return fill(
    size,
    (i) =>
      i % 5 === 0
        ? `## Section ${i} ${MARKER}\n\n${words(r, 40)}.\n`
        : i % 5 === 1
          ? `- ${words(r, 6)}\n- **${words(r, 3)}** \`code\`\n- [link](https://example.com/${i})\n`
          : `${words(r, 60)}. *${words(r, 4)}*.\n`,
    "\n",
  );
}

export function markdownTable(rows: number): string {
  const lines = [`# ${MARKER}`, "", "| id | name | value |", "| --- | --- | --- |"];
  for (let i = 0; i < rows; i++) lines.push(`| ${i} | row ${i} | ${i * 3} |`);
  return lines.join("\n");
}

export function markdownCodeBlocks(n: number): string {
  const parts = [`# ${MARKER}`];
  for (let i = 0; i < n; i++) parts.push("```js\nconst x" + i + " = " + i + ";\nconsole.log(x" + i + ");\n```");
  return parts.join("\n\n");
}

// ─── Regex / code / SQL ─────────────────────────────────────────────────

export function logText(size: number): string {
  return fill(size, (i) => `2026-12-05T10:${String(i % 60).padStart(2, "0")}:00Z INFO user${i}@example.com logged in from 10.0.${i % 255}.${i % 200}`, "\n", `${MARKER}\n`);
}

export function jsSource(size: number): string {
  return fill(
    size,
    (i) =>
      `export function handler${i}(req, res) {\n  const { id, name } = req.body;\n  if (!id) { return res.status(400).json({ error: "missing id" }); }\n  const items = [1, 2, 3].map((x) => x * ${i});\n  return res.json({ id, name, items, ok: true });\n}\n`,
    "\n",
    `// ${MARKER}\n`,
  );
}

export function jsMinified(size: number): string {
  return fill(size, (i) => `function f${i}(a,b){return a+b*${i}}var v${i}=f${i}(1,2);`, "", `/*${MARKER}*/`);
}

export function sqlQueries(size: number): string {
  return fill(
    size,
    (i) =>
      i % 3 === 0
        ? `select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = true and u.id > ${i} group by u.id, u.name order by orders desc limit 10;`
        : i % 3 === 1
          ? `insert into events (id, kind, payload) values (${i}, 'login', '{"ok":true}');`
          : `update accounts set balance = balance - ${i} where id = ${i} and balance >= ${i};`,
    "\n",
    `-- ${MARKER}\n`,
  );
}

export function sqlBigInsert(size: number): string {
  return `-- ${MARKER}\ninsert into t (a, b, c) values ` + fill(size, (i) => `(${i}, 'name ${i}', ${i * 2})`, ", ") + ";";
}

export function sqlNested(depth: number): string {
  let q = "select 1 as x";
  for (let i = 0; i < depth; i++) q = `select x from (${q}) as t${i} where x > ${i - depth}`;
  return `-- ${MARKER}\n${q};`;
}

// ─── Encoding ───────────────────────────────────────────────────────────

export function urlQuery(size: number): string {
  return fill(size, (i) => `q${i}=hello world & more/${i}?x=ü`, "&", `${MARKER}=1&`);
}

export function urlMalformed(size: number): string {
  return fill(size, (i) => `%E0%A4%A%${i % 10}Z%%20ok%2`, "", `${MARKER}`);
}

export function htmlDoc(size: number): string {
  return fill(size, (i) => `<p class="x">Tools & tips — café "${i}" <a href="/t?a=1&b=2">link</a></p>`, "\n", `<!-- ${MARKER} -->\n`);
}

export function htmlAllEntities(size: number): string {
  return fill(size, (i) => "&#" + (65 + (i % 26)) + ";&amp;&lt;&gt;&quot;", "", `${MARKER}`);
}

export function htmlUnknownEntities(size: number): string {
  return fill(size, (i) => `&bogus${i % 10};&notanentity;&amp`, " ", `${MARKER} `);
}

export function base64Of(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

export function base64Wrapped(size: number): string {
  return (base64Of(prose(size)).match(/.{1,76}/g) ?? []).join("\n");
}

export function base64BadPadding(size: number): string {
  return base64Of(prose(size)).replace(/=+$/, "") + "===x";
}

// ─── URLs, JWT, cURL ────────────────────────────────────────────────────

export function longUrl(size: number): string {
  return `https://app.example.com/${MARKER}/path?` + fill(size, (i) => `p${i}=v${i}`, "&");
}

export function urlManyParams(n: number): string {
  const ps: string[] = [];
  for (let i = 0; i < n; i++) ps.push(`p${i}=${i}`);
  return `https://app.example.com/${MARKER}?${ps.join("&")}`;
}

export function b64url(s: string): string {
  return Buffer.from(s).toString("base64url");
}

/** An unsigned-looking HS256 token with a payload of about `size` bytes. */
export function jwt(size: number): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub: MARKER, iat: 1_765_000_000, data: "x".repeat(Math.max(0, Math.floor(size * 0.75) - 60)) }));
  return `${header}.${payload}.c2lnbmF0dXJl`;
}

export function jwtMalformed(): string {
  return `${b64url('{"alg":"HS256"')}.${b64url('{"sub":"' + MARKER)}.***`;
}

export function curlJson(size: number): string {
  const body = jsonRecords(size).replace(/'/g, "");
  return `curl -X POST 'https://api.example.com/v1/${MARKER}' -H 'Content-Type: application/json' -H 'Authorization: Bearer sk_test_123' --data-raw '${body}'`;
}

export function curlManyHeaders(n: number): string {
  const hs: string[] = [];
  for (let i = 0; i < n; i++) hs.push(`-H 'X-Header-${i}: value ${i}'`);
  return `curl 'https://api.example.com/${MARKER}' ${hs.join(" ")}`;
}

export function curlMultipart(): string {
  return `curl -X POST https://api.example.com/${MARKER} -F 'file=@photo.jpg' -F 'meta={"a":1};type=application/json' -F "name=it's \\"quoted\\"" -u user:pass --compressed -L`;
}

// ─── SEO ────────────────────────────────────────────────────────────────

export function headWithAlternates(n: number): string {
  const lines = ["<head>", `<title>${MARKER}</title>`, `<link rel="canonical" href="https://example.com/de/">`];
  for (let i = 0; i < n; i++) lines.push(`<link rel="alternate" hreflang="x${String(i).padStart(3, "0")}" href="https://example.com/l${i}/">`);
  lines.push('<link rel="alternate" hreflang="x-default" href="https://example.com/">', "</head>");
  return lines.join("\n");
}

export function pageHtml(size: number, links = 0): string {
  const head = `<!doctype html><html lang="en"><head><title>${MARKER} page</title><meta name="description" content="A test page"><link rel="canonical" href="https://example.com/a"></head><body><h1>Title</h1>`;
  const linkHtml = Array.from({ length: links }, (_, i) => `<a href="/p/${i}">Link ${i}</a>`).join("\n");
  return fill(size, (i) => `<p>${WORDS[i % WORDS.length]} paragraph ${i} <img src="/i${i}.png" alt=""></p>`, "\n", head + linkHtml, "</body></html>");
}

export function hreflangSitemapCsv(urls: number, langs: number): string {
  const codes = Array.from({ length: langs }, (_, i) => (i === 0 ? "en" : `x${String(i).padStart(2, "0")}`));
  const lines = [codes.join(",")];
  for (let u = 0; u < urls; u++) lines.push(codes.map((c) => `https://example.com/${c}/${MARKER}-${u}`).join(","));
  return lines.join("\n");
}

// ─── Binary: PNG and PDF ───────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/**
 * A PNG of `w`×`h`. `noise` controls how much of the image is random
 * (1 = incompressible, 0 = smooth gradient). `alpha` adds a transparent
 * channel with a soft edge.
 */
export function png(w: number, h: number, opts: { noise?: number; alpha?: boolean; seed?: number } = {}): Buffer {
  const { noise = 0.15, alpha = false, seed = 11 } = opts;
  const r = prng(seed);
  const ch = alpha ? 4 : 3;
  const row = w * ch + 1;
  const raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * row + 1 + x * ch;
      const n = noise > 0 ? (r() - 0.5) * 255 * noise : 0;
      raw[o] = Math.max(0, Math.min(255, (x * 255) / w + n));
      raw[o + 1] = Math.max(0, Math.min(255, (y * 255) / h + n));
      raw[o + 2] = Math.max(0, Math.min(255, 128 + Math.sin((x + y) / 40) * 100 + n));
      if (alpha) raw[o + 3] = Math.max(0, Math.min(255, 255 - Math.hypot(x - w / 2, y - h / 2) / (Math.min(w, h) / 2) * 255 + 128));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

/**
 * A text PDF with `pages` pages, optionally with one noisy image per page
 * so the file reaches a target size ("scanned pages").
 */
export async function pdf(pages: number, opts: { imageBytes?: number; title?: string } = {}): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(opts.title ?? MARKER);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let image: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (opts.imageBytes) {
    // Random RGB compresses ~1:1, so side ≈ sqrt(bytes / 3).
    const side = Math.max(64, Math.round(Math.sqrt(opts.imageBytes / 3)));
    image = await doc.embedPng(png(side, side, { noise: 1 }));
  }
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`${MARKER} page ${i + 1}`, { x: 50, y: 780, size: 18, font });
    for (let l = 0; l < 30; l++) page.drawText(WORDS.slice(l % 20, (l % 20) + 12).join(" "), { x: 50, y: 740 - l * 20, size: 11, font });
    // One embedded image is shared by reference; a fresh one per page grows the file.
    if (image) page.drawImage(image, { x: 50, y: 50, width: 495, height: 495 });
  }
  return doc.save();
}

/** A PDF of about `bytes`, built from pages that each carry their own noisy image. */
export async function pdfOfSize(bytes: number): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(MARKER);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const perPage = Math.min(bytes, 4 * MB);
  const pages = Math.max(1, Math.round(bytes / perPage));
  const side = Math.max(64, Math.round(Math.sqrt(perPage / 3)));
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`${MARKER} page ${i + 1}`, { x: 50, y: 780, size: 18, font });
    const img = await doc.embedPng(png(side, side, { noise: 1, seed: 100 + i }));
    page.drawImage(img, { x: 50, y: 150, width: 495, height: 495 });
  }
  return doc.save({ useObjectStreams: true });
}

/** An SVG drawing: many paths, circles and rects with colours, like an illustration export. */
export function svgDoc(size: number): string {
  const r = prng(31);
  const hue = () => `#${Math.floor(r() * 0xffffff).toString(16).padStart(6, "0")}`;
  const n = () => (r() * 1000).toFixed(2);
  return fill(
    size,
    (i) => {
      if (i % 3 === 0) {
        let d = `M${n()} ${n()}`;
        for (let k = 0; k < 8; k++) d += ` C${n()} ${n()} ${n()} ${n()} ${n()} ${n()}`;
        return `  <path d="${d}Z" fill="${hue()}" stroke="${hue()}" stroke-width="1.5"/>`;
      }
      if (i % 3 === 1) return `  <circle cx="${n()}" cy="${n()}" r="${(r() * 40).toFixed(2)}" fill="${hue()}"/>`;
      return `  <rect x="${n()}" y="${n()}" width="${(r() * 80).toFixed(2)}" height="${(r() * 80).toFixed(2)}" rx="4" fill="${hue()}"/>`;
    },
    "\n",
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">\n  <title>${MARKER}</title>\n`,
    "\n</svg>\n",
  );
}

/** One path whose `d` is about `size` bytes (a traced bitmap). */
export function svgOnePath(size: number): string {
  const r = prng(32);
  const n = () => (r() * 1000).toFixed(3);
  return fill(size, () => `L${n()} ${n()}`, " ", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><title>${MARKER}</title><path fill="none" stroke="#000" d="M0 0 `, `"/></svg>\n`);
}
