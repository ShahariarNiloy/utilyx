/**
 * CSV → JSON: delimiters, headers, types, nesting, and the worker's
 * convertCsv (JSON text, byte size and a preview, never the records).
 * Run: npx tsx src/components/tools/csv-to-json/__tests__/csv-to-json.test.ts
 */

/* eslint-disable no-console */

import { convertCsv, csvToJson, detectDelimiter } from "../csv-to-json.lib";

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
const opts = { delimiter: "auto", header: true, inferTypes: true, nest: true } as const;

check("detects ; and tab", detectDelimiter("a;b;c\n1;2;3") === ";" && detectDelimiter("a\tb\n1\t2") === "\t");
const r = csvToJson('id,name,stats.stars,ok\n1,"Ada, L",5,true\n2,Bob,,null', opts);
check("columns and rows", r.columns.join() === "id,name,stats.stars,ok" && r.rows.length === 2);
check("quoted comma", (r.records[0] as { name: string }).name === "Ada, L");
check("types inferred; an empty cell is null, the word null stays text", r.records[0].id === 1 && r.records[0].ok === true && JSON.stringify(r.records[1].stats) === '{"stars":null}' && r.records[1].ok === "null");
check("dotted columns nest", JSON.stringify(r.records[0].stats) === '{"stars":5}');
const raw = csvToJson("a,b\n1,2", { ...opts, inferTypes: false, nest: false });
check("no inference keeps strings", raw.records[0].a === "1");
const noHeader = csvToJson("1,2\n3,4", { ...opts, header: false });
check("no header: every line is data", noHeader.rows.length === 2);

const rows = Array.from({ length: 10 }, (_, i) => `${i},name${i}`).join("\n");
const c = convertCsv(`id,name\n${rows}`, opts, 3);
check("convertCsv: pretty JSON of every record", JSON.parse(c.output).length === 10 && c.output.startsWith("[\n  {"));
check("convertCsv: preview is only the first rows", c.previewRows.length === 3 && c.totalRows === 10);
check("convertCsv: bytes are UTF-8 bytes", convertCsv("é\nü", opts).bytes === new TextEncoder().encode(convertCsv("é\nü", opts).output).length);
check("convertCsv: no records in the result", !("records" in c));

console.log(`\n${pass + fail} checks, ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
