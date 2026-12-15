/// <reference lib="webworker" />

/**
 * CSV → JSON off the main thread, for large inputs: parsing, type inference
 * and the pretty-print of a 50 MB file froze the page for seconds. Only the
 * JSON text and a few preview rows go back.
 */

import { serveTask } from "@/lib/perf/worker-task";
import { convertCsv, type CsvToJsonOptions } from "./csv-to-json.lib";

export interface CsvTask {
  text: string;
  options: CsvToJsonOptions;
  previewRows: number;
}

serveTask((t: CsvTask) => convertCsv(t.text, t.options, t.previewRows));
