"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ConversionResult,
  ConvertTarget,
} from "@/components/tools/json-formatter/json-formatter.types";
import { flushPendingEdits } from "@/components/primitives/code-editor";
import { runConversionDetailed } from "@/components/tools/json-formatter/convert-client";
import { byteLength } from "@/components/tools/json-formatter/json-formatter.lib";
import { consumeHandoffInput } from "./handoff";
import { findLossyJsonNumbers, type LossyNumber } from "./number-precision";

/**
 * Above this byte count the converter dispatches to a Web Worker rather than
 * running on the main thread. Picked from real-world experiments: at ~50KB
 * the schema walk + emitter passes start to take long enough that a fast
 * typist sees keystroke latency on the main thread. The worker has ~5ms
 * postMessage overhead, which dominates below this threshold — so small
 * inputs stay synchronous to keep latency invisible.
 */
const WORKER_THRESHOLD = 50_000;

export interface ParseState {
  parsed: unknown;
  /**
   * True only when the input is blank. A document that *parses* to `null`
   * (`null`, `~`) is real input and still converts — don't test
   * `parsed === null` to mean "nothing to convert".
   */
  empty: boolean;
  /**
   * Numbers the parse couldn't keep exactly (integers beyond 2^53, long
   * decimals, non-finite values). The tool surfaces these as a warning —
   * see `precisionWarning`.
   */
  lossy: LossyNumber[];
  error: { message: string; line?: number; col?: number } | null;
  /** What an `offload` job sent back besides the result (a preview, say), once it has finished. */
  meta?: unknown;
  /**
   * True for a large JSON input whose parse runs in the worker (with the
   * conversion), not on the main thread: `parsed` is then undefined, and
   * `error` / `lossy` arrive with the worker's answer.
   */
  deferred?: boolean;
}

export interface UseConverterArgs {
  /**
   * Pure conversion function: parsed input → result. Runs synchronously on
   * the main thread for small inputs. The function should not have side
   * effects.
   */
  convert: (value: unknown) => ConversionResult;
  /**
   * Custom input parser. Defaults to `JSON.parse(text.trim())` for forward
   * (JSON → X) conversions. Pass `yaml.load` or a CSV parser for reverse
   * directions. The function should throw on invalid input — the error
   * surfaces in the parse status pill. Parsers that can detect precision
   * loss call `reportLossy` for each affected number (the default JSON
   * parser does this itself).
   */
  parseInput?: (text: string, reportLossy: (n: LossyNumber) => void) => unknown;
  /**
   * Target + options for the worker dispatch path. When set, large inputs
   * (above WORKER_THRESHOLD) run in the worker instead of on the main thread.
   * When omitted, the hook always runs synchronously. Disable for reverse
   * directions, where the worker doesn't know how to parse non-JSON inputs.
   */
  worker?: {
    target: ConvertTarget;
    options: unknown;
  };
  /**
   * For tools with their own parser (`parseInput`): parse and convert large
   * inputs (above WORKER_THRESHOLD) off the main thread instead. Gets the
   * text, resolves with the result and anything small the page needs
   * (`meta`, e.g. preview rows), never the parsed value. Keep it stable
   * (useCallback); a new identity re-runs the job, which is how option
   * changes take effect.
   */
  offload?: (text: string) => Promise<OffloadOutcome>;
  /**
   * Initial input value (e.g. a default sample). Bidirectional tools pass a
   * direction-dependent sample; when it changes (the direction resolved from
   * the URL after mount, or a swap with nothing to carry over) and the
   * editor still holds the untouched initial sample, the input follows —
   * so a YAML editor never ends up holding the JSON sample.
   */
  initialInput?: string;
  /**
   * Pure text transform applied to every result — sync and worker alike —
   * for options the shared emitters don't know about (e.g. "optional
   * fields"). Keep it cheap: it runs on each new result.
   */
  postProcess?: (output: string) => string;
  /**
   * Pick up JSON handed off by the JSON formatter (default true). Tools
   * whose input isn't JSON pass false so a pending JSON handoff can't land
   * in a YAML or CSV editor.
   */
  acceptHandoff?: boolean;
}

export type OffloadOutcome =
  | { ok: true; result: ConversionResult; meta?: unknown }
  | { ok: false; message: string }
  /** A newer job replaced this one. */
  | { superseded: true };

export interface UseConverterState {
  input: string;
  setInput: (v: string) => void;
  loadInput: (v: string) => void;
  clearInput: () => void;
  parse: ParseState;
  output: string;
  outputResult: ConversionResult | null;
  conversionError: string | null;
  inputBytes: number;
  outputBytes: number;
  isComputing: boolean;
}

/** Context V8 prints on each side of the offending character ("…"ctx"…"). */
const V8_CONTEXT = 10;

/**
 * Offset of the error in `source` (the exact text that was parsed), from a
 * native JSON.parse message. V8 gives "position N" for most errors, but
 * "Unexpected token" errors only quote the surrounding source — recover the
 * offset from that snippet.
 */
function errorOffset(source: string, message: string): number | undefined {
  const pos = message.match(/position (\d+)/i);
  if (pos) return Number(pos[1]);
  const m = message.match(/^Unexpected token '(.+?)', (\.\.\.)?"([\s\S]*?)"(\.\.\.)? is not valid JSON/);
  if (!m) return undefined;
  const [, token, lead, snippet, trail] = m;
  if (lead) {
    const at = source.indexOf(snippet);
    return at === -1 ? undefined : at + V8_CONTEXT;
  }
  // The snippet starts at the beginning of the source.
  if (trail) return Math.max(0, snippet.length - V8_CONTEXT);
  const at = source.lastIndexOf(token);
  return at === -1 ? undefined : at;
}

/** `source` is the text the parser saw, starting at `trimmedStart` in `input`. */
function locateParseError(input: string, message: string, source: string, trimmedStart: number) {
  // Reverse parsers report "(line L, column C)" directly.
  const lc = message.match(/line (\d+), column (\d+)/i);
  if (lc) return { line: Number(lc[1]), col: Number(lc[2]) };
  const offset = errorOffset(source, message);
  if (offset === undefined) return { line: undefined, col: undefined };
  const pos = trimmedStart + offset;
  let line = 1;
  let col = 1;
  for (let i = 0; i < pos && i < input.length; i++) {
    if (input.charCodeAt(i) === 10) { line++; col = 1; }
    else { col++; }
  }
  return { line, col };
}

export function useConverter({
  convert,
  parseInput,
  worker,
  offload,
  initialInput = "",
  postProcess,
  acceptHandoff = true,
}: UseConverterArgs): UseConverterState {
  const [input, setRawInput] = useState(initialInput);
  // True until anything (typing, a sample, a swap carry-over, a hand-off)
  // replaces the initial sample.
  const [pristine, setPristine] = useState(true);
  const setInput = useCallback((v: string) => {
    setRawInput(v);
    setPristine(false);
  }, []);

  // "Adjust state on prop change" during render (no effect, no extra paint):
  // while the editor still holds the untouched sample, it follows
  // `initialInput`. Server and first client render both use the default
  // direction's sample, so this never causes a hydration mismatch.
  const [prevInitial, setPrevInitial] = useState(initialInput);
  if (initialInput !== prevInitial) {
    setPrevInitial(initialInput);
    if (pristine) setRawInput(initialInput);
  }

  // Replacing the text: deliver any keystrokes the editor is still
  // debouncing first, so a late flush can't overwrite the new value (and a
  // clear of not-yet-reported text isn't a no-op).
  const loadInput = useCallback(
    (v: string) => {
      flushPendingEdits();
      setInput(v);
    },
    [setInput],
  );
  const clearInput = useCallback(() => loadInput(""), [loadInput]);

  useEffect(() => {
    if (!acceptHandoff) return;
    const handoff = consumeHandoffInput();
    // One-shot read on mount — intentional setState; React's strict rule
    // assumes this is wrong, but for an external-state pull (sessionStorage
    // hand-off from the JSON formatter) it's the simplest correct shape.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (handoff !== null) setInput(handoff);
    // Mount-only: the handoff is a one-shot read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Large JSON inputs are parsed in the conversion worker only: parsing 10 MB
  // on the main thread (plus the lossy-number scan) froze the page on every
  // edit. The worker sends back the output, imprecise numbers and any parse
  // error; nothing big crosses back.
  // Tools with their own parser can hand large inputs to `offload` (a worker) the same way.
  const large = input.length >= WORKER_THRESHOLD;
  const deferParse = large && ((!!worker && !parseInput) || (!!offload && /\S/.test(input)));
  const [deferred, setDeferred] = useState<{ input: string; lossy: LossyNumber[]; error: ParseState["error"]; meta?: unknown } | null>(null);

  const parse = useMemo<ParseState>(() => {
    if (deferParse) {
      const done = deferred?.input === input;
      return { parsed: undefined, empty: false, lossy: done ? deferred.lossy : [], error: done ? deferred.error : null, deferred: true, meta: done ? deferred.meta : undefined };
    }
    const trimmed = input.trim();
    if (!trimmed) return { parsed: null, empty: true, lossy: [], error: null };
    const lossy: LossyNumber[] = [];
    try {
      const parsed = parseInput
        ? parseInput(input, (n) => lossy.push(n))
        : (JSON.parse(trimmed) as unknown);
      return {
        parsed,
        empty: false,
        lossy: parseInput ? lossy : findLossyJsonNumbers(trimmed),
        error: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // The default parser parses the trimmed text; offsets are relative to it.
      const trimmedStart = parseInput ? 0 : input.length - input.trimStart().length;
      const { line, col } = locateParseError(input, message, parseInput ? input : trimmed, trimmedStart);
      return { parsed: null, empty: false, lossy: [], error: { message, line, col } };
    }
  }, [input, parseInput, deferParse, deferred]);

  // ── Synchronous path (small inputs) ──────────────────────────────────────
  const syncResult = useMemo(() => {
    if (parse.error || parse.empty) return null;
    if ((worker || offload) && large) return null;
    try {
      return convert(parse.parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { error: message } as const;
    }
  }, [parse, convert, worker, offload, large]);

  // ── Worker path (large inputs) ───────────────────────────────────────────
  const [asyncResult, setAsyncResult] = useState<
    ConversionResult | { error: string } | null
  >(null);
  const [isComputing, setIsComputing] = useState(false);
  const workerSeq = useRef(0);
  // The result on screen, carried while a worker job runs so the output
  // doesn't blank when an input first crosses into the worker path.
  const lastResult = useRef<ConversionResult | { error: string } | null>(null);
  const [carried, setCarried] = useState<ConversionResult | { error: string } | null>(null);

  // Stash worker options in a ref so changes don't break the run effect's
  // identity — the effect already depends on parse + input.length, and we
  // re-fire when the JSON-stringified options actually change.
  const workerOptionsKey = useMemo(
    () => (worker ? `${worker.target}::${JSON.stringify(worker.options)}` : ""),
    [worker],
  );

  // What the worker run depends on: whether the input can be converted, not
  // the parse object itself. In the deferred path the worker's own answer
  // updates `parse`; depending on the object re-ran the whole conversion.
  const runnable = parse.deferred ? "deferred" : parse.error || parse.empty ? "no" : "yes";

  useEffect(() => {
    if (!worker) return;
    if (runnable === "no") return;
    if (input.length < WORKER_THRESHOLD) return;
    const id = ++workerSeq.current;
    // The worker run IS the external system this effect synchronises with —
    // these setStates are the callback path the lint rule explicitly carves
    // out. Re-disable for the synchronous isComputing flip below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsComputing(true);
    setCarried(lastResult.current);
    void runConversionDetailed(worker.target, input, worker.options).then((r) => {
      if (id !== workerSeq.current) return; // superseded
      if (r.ok) {
        setAsyncResult(r.result);
        setDeferred({ input, lossy: r.lossy, error: null });
      } else if (r.parse) {
        // Locate the error only now, on the failure path (one pass over the text).
        const trimmed = input.trim();
        const { line, col } = locateParseError(input, r.message, trimmed, input.length - input.trimStart().length);
        setAsyncResult(null);
        setDeferred({ input, lossy: [], error: { message: r.message, line, col } });
      } else {
        setAsyncResult({ error: r.message });
        setDeferred({ input, lossy: [], error: null });
      }
      setIsComputing(false);
    });
    // `input` is the JSON text we send to the worker; `workerOptionsKey`
    // captures option changes; `parse` covers validity transitions. `worker`
    // itself isn't deeply compared — its target rarely changes for a given
    // tool, so identity is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, runnable, workerOptionsKey]);

  // ── Offload path (a tool's own parser, large inputs) ─────────────────────
  useEffect(() => {
    if (!offload || !deferParse) return;
    const id = ++workerSeq.current;
    // The job is the external system this effect synchronises with (see above).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsComputing(true);
    setCarried(lastResult.current);
    void offload(input).then((r) => {
      if (id !== workerSeq.current || "superseded" in r) return;
      if (r.ok) {
        setAsyncResult(r.result);
        setDeferred({ input, lossy: [], error: null, meta: r.meta });
      } else {
        const { line, col } = locateParseError(input, r.message, input, 0);
        setAsyncResult(null);
        setDeferred({ input, lossy: [], error: { message: r.message, line, col } });
      }
      setIsComputing(false);
    });
  }, [input, offload, deferParse]);

  // ── Pick the active result ───────────────────────────────────────────────
  // A worker result from an earlier (large, valid) input must not outlive it.
  const result =
    parse.error || parse.empty ? null : (syncResult ?? asyncResult ?? (isComputing ? carried : null));
  useEffect(() => {
    if (result) lastResult.current = result;
  }, [result]);

  const { output, outputResult, conversionError } = useMemo<{
    output: string;
    outputResult: ConversionResult | null;
    conversionError: string | null;
  }>(() => {
    if (!result) return { output: "", outputResult: null, conversionError: null };
    if ("error" in result) {
      return { output: "", outputResult: null, conversionError: result.error };
    }
    if (!postProcess) {
      return { output: result.output, outputResult: result, conversionError: null };
    }
    try {
      const text = postProcess(result.output);
      return {
        output: text,
        outputResult: { ...result, output: text, size: new Blob([text]).size },
        conversionError: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { output: "", outputResult: null, conversionError: message };
    }
  }, [result, postProcess]);

  // Chunked count: `new Blob([input])` encodes the whole text in one task.
  const inputBytes = useMemo(() => byteLength(input), [input]);
  const outputBytes = outputResult?.size ?? 0;

  return {
    input,
    setInput,
    loadInput,
    clearInput,
    parse,
    output,
    outputResult,
    conversionError,
    inputBytes,
    outputBytes,
    isComputing,
  };
}
