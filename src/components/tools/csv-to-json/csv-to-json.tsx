"use client";

import { useCallback, useEffect, useMemo, type ClipboardEvent } from "react";
import { toast } from "sonner";
import {
  booleanCodec,
  ConverterShell,
  enumCodec,
  Segmented,
  tableSummary,
  ToggleChip,
  useConverter,
  useUrlState,
  type OffloadOutcome,
} from "@/components/json-converter";
import { createTaskRunner } from "@/components/layout/tool-perf/task-runner";
import { byteLength } from "@/components/tools/json-formatter/json-formatter.lib";
import type { ConversionResult } from "@/components/tools/json-formatter/json-formatter.types";
import { toCSV } from "@/components/tools/json-formatter/json-convert";
import { rowsFromSample } from "@/components/tools/json-to-csv/json-to-csv.lib";
import type { Tool } from "@/lib/tools-registry";
import { CsvToJsonContent, seoData } from "./content";
import { sizeOverLimit } from "@/lib/size-over-limit";
import { csvToJson, SAMPLE_CSV, type CsvConversion, type CsvToJsonResult } from "./csv-to-json.lib";
import type { CsvTask } from "./csv-to-json.worker";

const createWorker = () => new Worker(new URL("./csv-to-json.worker.ts", import.meta.url));

/** 50 MB, the JSON formatter's limit. 100 MB crashed the tab; 50 MB worked. */
const MAX_CSV_CHARS = 50 * 1024 * 1024;

function refuseTooLarge(chars: number) {
  toast.error("Too large — maximum 50 MB", {
    description: `This CSV is ${sizeOverLimit(chars, 50)}. Split it into smaller files to convert it in the browser.`,
  });
}

const DELIMS = [
  ["auto", "Auto"],
  [",", ","],
  [";", ";"],
  ["tab", "Tab"],
] as const;

const PREVIEW_ROWS = 4;

/** The worker's preview (everything in a CsvConversion but the JSON). */
type CsvPreview = Omit<CsvConversion, "output" | "bytes">;
function isPreview(v: unknown): v is CsvPreview {
  return v !== null && typeof v === "object" && "previewRows" in v && "columns" in v;
}

function isResult(v: unknown): v is CsvToJsonResult {
  return v !== null && typeof v === "object" && "records" in v && "columns" in v;
}

/**
 * CSV → JSON. Toolbar: delimiter (auto-detected by default), header row,
 * type inference, and nesting of dotted columns. The output pane previews
 * the first rows as a table under the JSON.
 */
export function CsvToJson({ tool }: { tool: Tool }) {
  const [delimiter, setDelimiter] = useUrlState(
    "delim",
    enumCodec(["auto", ",", ";", "tab"] as const, "auto"),
  );
  const [header, setHeader] = useUrlState("header", booleanCodec(true));
  const [inferTypes, setInferTypes] = useUrlState("types", booleanCodec(true));
  const [nest, setNest] = useUrlState("nest", booleanCodec(true));

  const parseInput = useCallback(
    (text: string): CsvToJsonResult =>
      csvToJson(text, { delimiter, header, inferTypes, nest }),
    [delimiter, header, inferTypes, nest],
  );

  const convert = useCallback((value: unknown): ConversionResult => {
    const records = isResult(value) ? value.records : [];
    const output = JSON.stringify(records, null, 2);
    return { output, format: "schema", size: byteLength(output) };
  }, []);

  // Large CSVs are parsed and converted in a worker: on the main thread a
  // 50 MB file froze the page for 4.6 s. Only the JSON and a few preview rows come back.
  const runner = useMemo(() => createTaskRunner<CsvTask, CsvConversion>(createWorker), []);
  useEffect(() => () => runner.dispose(), [runner]);
  const offload = useCallback(
    async (text: string): Promise<OffloadOutcome> => {
      const o = await runner.run({ text, options: { delimiter, header, inferTypes, nest }, previewRows: PREVIEW_ROWS });
      if (o.status === "superseded") return { superseded: true };
      if (o.status === "error") return { ok: false, message: o.error };
      const { output, bytes, ...meta } = o.output;
      return { ok: true, result: { output, format: "schema", size: bytes }, meta };
    },
    [runner, delimiter, header, inferTypes, nest],
  );

  const c = useConverter({ convert, parseInput, offload, initialInput: SAMPLE_CSV, acceptHandoff: false });

  // Inputs over MAX_CSV_CHARS are refused before they reach the editor or
  // the parser: 100 MB crashed the tab (cell strings + records + ~2.5× JSON).
  const { setInput } = c;
  const setInputCapped = useCallback(
    (v: string) => {
      if (v.length > MAX_CSV_CHARS) refuseTooLarge(v.length);
      else setInput(v);
    },
    [setInput],
  );
  const onPasteCapture = useCallback((e: ClipboardEvent<HTMLDivElement>) => {
    const text = e.clipboardData.getData("text/plain");
    if (text.length <= MAX_CSV_CHARS) return;
    e.preventDefault();
    e.stopPropagation();
    refuseTooLarge(text.length);
  }, []);

  // The table preview and the summary: from the parse (small input) or the worker's preview (large).
  const parsed = isResult(c.parse.parsed) ? c.parse.parsed : null;
  const fromWorker = isPreview(c.parse.meta) ? c.parse.meta : null;
  const view = useMemo(
    () =>
      parsed
        ? { columns: parsed.columns, rows: parsed.rows.slice(0, PREVIEW_ROWS), totalRows: parsed.rows.length, delimiter: parsed.delimiter }
        : fromWorker && { columns: fromWorker.columns, rows: fromWorker.previewRows, totalRows: fromWorker.totalRows, delimiter: fromWorker.delimiter },
    [parsed, fromWorker],
  );
  const preview = view ? { cols: view.columns, rows: view.rows, totalRows: view.totalRows } : null;

  const detected =
    view && delimiter === "auto"
      ? `detected ${view.delimiter === "\t" ? "tab" : `“${view.delimiter}”`}`
      : undefined;

  return (
    <div className="contents" onPasteCapture={onPasteCapture}>
      <ConverterShell
        tool={tool}
        relatedSlugs={seoData.relatedSlugs}
        input={c.input}
        onInputChange={setInputCapped}
        parseError={c.parse.error}
        onLoadSample={(s) => {
          try {
            c.loadInput(toCSV(rowsFromSample(s.value), {}).output);
          } catch {
            c.loadInput(SAMPLE_CSV);
          }
        }}
        inputLang="csv"
        inputLabel="CSV"
        output={c.output}
        outputBytes={c.outputBytes}
        outputLang="json"
        outputLabel="JSON"
        summary={view ? tableSummary(view.totalRows, view.columns.length) : ""}
        statusVerb="Converted"
        statusNote={detected}
        preview={preview}
        downloadExt="json"
        downloadMime="application/json"
        downloadName="data"
        conversionError={c.conversionError}
        content={<CsvToJsonContent />}
        toolbar={
          <>
            <Segmented label="Delimiter" value={delimiter} options={DELIMS} onChange={setDelimiter} />
            <ToggleChip label="Header row" checked={header} onChange={setHeader} hint="First row holds column names" />
            <ToggleChip label="Infer types" checked={inferTypes} onChange={setInferTypes} hint="Numbers, booleans and null instead of strings" />
            <ToggleChip label="Nest a.b columns" checked={nest} onChange={setNest} hint="stats.stars becomes { stats: { stars } }" />
          </>
        }
      />
    </div>
  );
}
