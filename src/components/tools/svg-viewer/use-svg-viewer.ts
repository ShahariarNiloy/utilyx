"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useLiveText } from "@/components/tools/code-formatter/use-live-text";
import { useHandoffInput } from "@/components/shared/use-handoff-input";
import { toast } from "sonner";
import { applyFlavor, format } from "@/components/tools/xml-formatter/xml-formatter.lib";
import { analyzeSvg, annotateSvg, byteLength, elementAt, formatBytes, parseSvgTree, SAMPLE_SVG, savings, svgToBase64Uri, uriSnippets, withSize, type SvgInfo } from "./svg-viewer.lib";
import { DEFAULT_REACT_OPTIONS, svgToReact, type ReactOptions } from "./svg-viewer.react";
import { DEFAULT_OPTIMIZE, optimizeSvg, type OptimizeOptions } from "./svg-viewer.optimize";

export type SvgTab = "preview" | "optimize" | "png" | "uri" | "react";

/** The tab each page opens on: the SEO pages are the same tool, preset. */
export const TAB_FOR_SLUG: Record<string, SvgTab> = {
  "svg-viewer": "preview",
  "svg-optimizer": "optimize",
  "svg-to-png": "png",
  "svg-to-react": "react",
};

/**
 * An <img> source for an SVG string. A data URI, not an object URL: nothing
 * to revoke, and an <img> never runs the SVG's scripts or loads its links.
 */
export const useSvgSrc = (svg: string | null) => useMemo(() => (svg ? svgToBase64Uri(svg) : null), [svg]);

interface OptimizeState {
  for: string;
  opts: OptimizeOptions;
  output?: string;
  error?: string;
}

export function useSvgViewer(slug: string) {
  const live = useLiveText(SAMPLE_SVG);
  useHandoffInput(slug, live.replace);
  const [tab, setTab] = useState<SvgTab>(TAB_FOR_SLUG[slug] ?? "preview");

  const raw = useDeferredValue(live.text);
  const svg = raw.trim();
  const analysis = useMemo(() => analyzeSvg(svg), [svg]);
  const info: SvgInfo | null = analysis.ok ? analysis : null;
  /**
   * A version shown in the preview only, while a colour is being picked: the
   * editor gets the change once, when the picker closes, not on every tick.
   */
  const [draft, setDraft] = useState<string | null>(null);
  const url = useSvgSrc(info ? (draft ?? svg) : null);

  // ── Preview ↔ code: every element tagged with where it is in the code.
  const annotated = useMemo(() => (tab === "preview" && info ? annotateSvg(raw) : null), [tab, info, raw]);
  const linkDoc = useMemo(() => (annotated && info && !draft ? withSize(annotated.tagged.trim(), info.width, info.height) : null), [annotated, info, draft]);
  const ranges = annotated?.ranges;
  /** The code range to tint: the element under the pointer, or the one clicked (also selected). */
  const [mark, setMark] = useState<{ from: number; to: number; scroll: boolean; select?: boolean } | null>(null);
  /** The element the code cursor is in, boxed in the preview. */
  const [cursorEl, setCursorEl] = useState<number | null>(null);
  const hoverElement = useCallback(
    (k: number | null) => {
      const r = k === null ? undefined : ranges?.[k];
      setMark(r ? { from: r.from, to: r.to, scroll: true } : null);
    },
    [ranges],
  );
  const pickElement = useCallback(
    (k: number) => {
      const r = ranges?.[k];
      if (r) setMark({ from: r.from, to: r.to, scroll: true, select: true });
    },
    [ranges],
  );
  const onCursor = useCallback(
    ({ ln, col }: { ln: number; col: number }) => {
      if (!ranges) return;
      const text = live.read();
      let at = 0;
      for (let i = 1; i < ln && at !== -1; i++) at = text.indexOf("\n", at) + 1 || -1;
      setCursorEl(at === -1 ? null : elementAt(ranges, at + col - 1));
    },
    [ranges, live],
  );

  // ── Optimize: runs when the tab is open, on the current input and options.
  const [optOpts, setOptOpts] = useState<OptimizeOptions>(DEFAULT_OPTIMIZE);
  const [opt, setOpt] = useState<OptimizeState | null>(null);
  const wantOptimize = tab === "optimize" && !!info;
  useEffect(() => {
    if (!wantOptimize) return;
    let alive = true;
    optimizeSvg(svg, optOpts).then(
      (output) => alive && setOpt({ for: svg, opts: optOpts, output }),
      (err: unknown) => alive && setOpt({ for: svg, opts: optOpts, error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      alive = false;
    };
  }, [wantOptimize, svg, optOpts]);
  const optCurrent = opt && opt.for === svg && opt.opts === optOpts ? opt : null;
  const optimized = optCurrent?.output ?? null;

  // ── React
  const [reactOpts, setReactOpts] = useState<ReactOptions>(DEFAULT_REACT_OPTIONS);
  const react = useMemo(() => {
    if (tab !== "react" || !info) return null;
    try {
      const tree = parseSvgTree(svg);
      return tree ? svgToReact(tree, reactOpts) : null;
    } catch {
      return null;
    }
  }, [tab, info, svg, reactOpts]);

  // ── Data URIs
  const snippets = useMemo(() => (tab === "uri" && info ? uriSnippets(svg, info) : []), [tab, info, svg]);

  const { read, replace } = live;
  const acceptFile = useCallback(
    async (file: File) => {
      replace(await file.text());
    },
    [replace],
  );

  /** Replace the SVG with an edited version; the toast can undo it. */
  const apply = useCallback(
    (next: string, message: string) => {
      const prev = read();
      if (next === prev) {
        toast(`${message}: nothing to change`, { duration: 1600 });
        return;
      }
      replace(next);
      toast.success(message, { duration: 5000, action: { label: "Undo", onClick: () => replace(prev) } });
    },
    [read, replace],
  );
  const edit = useCallback((fn: (svg: string) => string, message: string) => apply(fn(read()), message), [apply, read]);

  const prettify = useCallback(async () => {
    const r = await format(read(), applyFlavor({}, "svg"));
    if (r.ok) apply(r.output.endsWith("\n") ? r.output : `${r.output}\n`, "Prettified");
    else toast.error(`Can't prettify: ${r.error}`);
  }, [apply, read]);

  /** One-click optimize with the current options; says so when it wouldn't help. */
  const optimizeNow = useCallback(async () => {
    const before = read();
    try {
      const out = await optimizeSvg(before, optOpts);
      const a = byteLength(before);
      const b = byteLength(out);
      if (b >= a) {
        toast("Already as small as SVGO can make it", { duration: 2000 });
        return;
      }
      apply(out, `Optimized: ${formatBytes(a)} → ${formatBytes(b)} (${savings(a, b).label})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't optimize this SVG");
    }
  }, [apply, read, optOpts]);

  return {
    input: live.text,
    setInput: live.set,
    replaceInput: replace,
    readInput: read,
    acceptFile,
    setDraft,
    linkDoc,
    mark,
    cursorEl,
    hoverElement,
    pickElement,
    onCursor,
    apply,
    edit,
    prettify,
    optimizeNow,
    tab,
    setTab,
    svg,
    analysis,
    info,
    url,
    optOpts,
    setOptOpts,
    optimized,
    optimizeError: optCurrent?.error ?? null,
    optimizing: wantOptimize && !optCurrent,
    reactOpts,
    setReactOpts,
    react,
    snippets,
  };
}

export type SvgViewerState = ReturnType<typeof useSvgViewer>;
