"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { recordToolTiming } from "@/lib/perf/marks";
import { PROGRESS_DELAY_MS, SYNC_MAX_CHARS } from "@/lib/perf/thresholds";
import type { TaskRequest, TaskResponse } from "@/lib/perf/worker-task";
import { useToolSlug } from "./context";

export interface WorkerTaskOptions<I, O> {
  input: I;
  /** Input size in characters; picks the path. */
  size: number;
  /** The pure computation. Runs in render for small inputs. Keep it referentially stable. */
  compute: (input: I) => O;
  /** Creates the tool's worker (a file that calls `serveTask(compute)`). Keep it stable. */
  createWorker: () => Worker;
  /** Inputs up to this size run synchronously. Default SYNC_MAX_CHARS. */
  syncMax?: number;
}

export interface WorkerTaskState<O> {
  /** The latest result; while a newer input computes, the previous result stays. */
  output: O | undefined;
  /** A newer input is computing. */
  pending: boolean;
  /** Pending for longer than PROGRESS_DELAY_MS — time to show progress. */
  showProgress: boolean;
  error: string | null;
}

const now = () => (typeof performance === "undefined" ? 0 : performance.now());

interface AsyncResult<I, O> {
  input: I;
  output?: O;
  error: string | null;
}

/**
 * The shared worker runner. Small inputs are computed synchronously in
 * render, with no debounce, so every keystroke shows its result in the same
 * frame. Large inputs go to a Web Worker:
 *
 *  - each job is tagged; a stale answer is dropped,
 *  - a job still running when the input changes is stopped by terminating
 *    the worker (a fresh one starts for the new input),
 *  - the previous output stays on screen until the new one is ready,
 *  - a worker that dies (e.g. out of memory) becomes an error message, not
 *    a crashed tab.
 */
export function useWorkerTask<I, O>({ input, size, compute, createWorker, syncMax = SYNC_MAX_CHARS }: WorkerTaskOptions<I, O>): WorkerTaskState<O> {
  const slug = useToolSlug();
  const sync = size <= syncMax;

  const syncResult = useMemo(() => {
    if (!sync) return null;
    try {
      return { output: compute(input), error: null };
    } catch (err) {
      return { output: undefined, error: err instanceof Error ? err.message : String(err) };
    }
  }, [sync, input, compute]);

  const [asyncResult, setAsyncResult] = useState<AsyncResult<I, O> | null>(null);
  const [showProgress, setShowProgress] = useState(false);
  /** The last result on screen, and a copy taken when a worker job starts. */
  const lastShown = useRef<O | undefined>(undefined);
  const [carry, setCarry] = useState<O | undefined>(undefined);
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const jobId = useRef(0);

  // When this input was committed: a layout effect runs before paint without
  // the extra render a state update would cost on every keystroke.
  const start = useRef<{ input: unknown; t: number }>({ input: undefined, t: 0 });
  useLayoutEffect(() => {
    if (start.current.input !== input) start.current = { input, t: now() };
  }, [input]);

  useEffect(() => {
    if (sync) {
      // A big job may still be running for an older input: stop it.
      if (busy.current) {
        worker.current?.terminate();
        worker.current = null;
        busy.current = false;
      }
      return;
    }
    if (busy.current) {
      worker.current?.terminate();
      worker.current = null;
    }
    // Keep the result on screen while this job runs (once per job start, not per keystroke render).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCarry(lastShown.current);
    if (!worker.current) worker.current = createWorker();
    const w = worker.current;
    const id = ++jobId.current;
    busy.current = true;
    const progress = window.setTimeout(() => setShowProgress(true), PROGRESS_DELAY_MS);
    const done = (r: AsyncResult<I, O>) => {
      if (id !== jobId.current) return;
      busy.current = false;
      window.clearTimeout(progress);
      setShowProgress(false);
      setAsyncResult(r);
    };
    w.onmessage = (e: MessageEvent<TaskResponse<O>>) => {
      const m = e.data;
      if (m.id !== id || "partial" in m) return;
      done(m.ok ? { input, output: m.output, error: null } : { input, error: m.error });
    };
    w.onerror = (e) => {
      e.preventDefault();
      // A dead worker can't be reused.
      worker.current?.terminate();
      worker.current = null;
      done({ input, error: "This input is too large to process in a browser tab (the background worker ran out of memory)." });
    };
    w.postMessage({ id, input } satisfies TaskRequest<I>);
    return () => window.clearTimeout(progress);
  }, [sync, input, createWorker]);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  const pending = !sync && asyncResult?.input !== input;
  const current = sync ? (syncResult?.output ?? undefined) : asyncResult?.output;
  // While a worker job runs, keep showing the last result — including one the
  // synchronous path produced — instead of an empty output. `carry` is set by
  // the effect above, one render late: on the first render of a worker job,
  // the last result comes straight from the ref, or the output would flash
  // empty (stats at 0) for a frame.
  // eslint-disable-next-line react-hooks/refs
  const output = pending && current === undefined ? (carry ?? lastShown.current) : current;
  useEffect(() => {
    if (output !== undefined) lastShown.current = output;
  }, [output]);
  let error: string | null = null;
  if (sync) error = syncResult?.error ?? null;
  else if (!pending) error = asyncResult?.error ?? null;

  // Timing mark once the result for this input is committed to the screen.
  const reported = useRef<I | undefined>(undefined);
  useEffect(() => {
    if (pending || start.current.input !== input || reported.current === input) return;
    reported.current = input;
    recordToolTiming(slug, start.current.t, size, sync ? "sync" : "worker");
  }, [pending, input, slug, size, sync]);

  return { output, pending, showProgress: pending && showProgress, error };
}
