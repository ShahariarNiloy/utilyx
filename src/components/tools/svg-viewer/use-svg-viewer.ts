"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useLiveText } from "@/components/tools/code-formatter/use-live-text";
import { useHandoffInput } from "@/components/shared/use-handoff-input";
import { toast } from "sonner";
import { applyFlavor, format } from "@/components/tools/xml-formatter/xml-formatter.lib";
import { analyzeSvg, annotateSvg, rootAttributes, byteLength, elementAt, formatBytes, parseSvgTree, SAMPLE_SVG, savings, svgToBase64Uri, uriSnippets, withSize, type SvgInfo } from "./svg-viewer.lib";
import { DEFAULT_REACT_OPTIONS, svgToReact, type ReactOptions } from "./svg-viewer.react";
import { GEOMETRY, textContentOf, firstShape, insertElement, layersOf, paintOf, parentOf, shapeMarkup, siblingsOf, startTag, type ElementEdit, type ShapeKind } from "./svg-viewer.element";
import { boxOf } from "./svg-viewer.edit";
import type { ElementRange } from "./svg-viewer.lib";
import { DEFAULT_OPTIMIZE, optimizeSvg, type OptimizeOptions } from "./svg-viewer.optimize";

export type SvgTab = "preview" | "optimize" | "png" | "uri" | "react";

/** The tab each page opens on: the SEO pages are the same tool, preset. */
export const TAB_FOR_SLUG: Record<string, SvgTab> = {
  "svg-viewer": "preview",
  "svg-editor": "preview",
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
  const { read, replace } = live;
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
  // ── The selected element (clicked in the preview), followed by where it starts.
  const [selFrom, setSelFrom] = useState<number | null>(null);
  const selected = useMemo(() => {
    if (selFrom === null || !ranges) return null;
    const k = ranges.findIndex((r) => r.from === selFrom);
    return k > 0 ? k : null; // never the root <svg>
  }, [selFrom, ranges]);
  const pickElement = useCallback(
    (k: number) => {
      const r = ranges?.[k];
      if (!r) return;
      setMark({ from: r.from, to: r.to, scroll: true, select: true });
      setSelFrom(r.from);
    },
    [ranges],
  );
  const clearSelection = useCallback(() => setSelFrom(null), []);

  /** The editor page: shape tools, layers, and a shape selected from the start. */
  const editMode = slug === "svg-editor";
  const [openedWithShape, setOpenedWithShape] = useState(false);
  if (editMode && !openedWithShape && ranges) {
    // Adjusting state during render (once): the panel is open on first paint.
    setOpenedWithShape(true);
    const k = firstShape(raw, ranges);
    if (k !== null) setSelFrom(ranges[k].from);
  }
  /** The selected element's code, tinted (the pointer's hover, when there is one, wins). */
  const selRange = selected !== null && ranges ? ranges[selected] : null;
  const editorMark = useMemo(
    () => mark ?? (selRange ? { from: selRange.from, to: selRange.to, scroll: false } : null),
    [mark, selRange],
  );

  /** What the element panel shows about the selected element. */
  const element = useMemo(() => {
    if (selected === null || !ranges) return null;
    const tag = startTag(raw, ranges[selected]);
    if (!tag) return null;
    const sibs = siblingsOf(ranges, selected);
    const i = sibs.indexOf(selected);
    return {
      k: selected,
      name: tag.name,
      id: tag.attrs.id,
      line: raw.slice(0, ranges[selected].from).split("\n").length,
      paint: paintOf(tag.attrs),
      geometry: (GEOMETRY[tag.name] ?? []).map((name) => ({ name, value: tag.attrs[name] ?? "" })),
      text: tag.name === "text" || tag.name === "tspan" ? textContentOf(raw, ranges[selected]) : null,
      canUp: i >= 0 && i < sibs.length - 1,
      canDown: i > 0,
      /** Inside a group (not directly in the root <svg>). */
      hasParent: (parentOf(ranges, selected) ?? 0) > 0,
    };
  }, [selected, ranges, raw]);

  /** Element edits since the last other change, newest last, for the panel's Undo. */
  const history = useRef<string[]>([]);
  /** The text right after the last element edit: if the code changed since, Undo would lose that work. */
  const afterEdit = useRef<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  /**
   * Apply an edit to the selected element. Positions are taken from the
   * current text (re-read, so typing that hasn't reached the preview yet
   * isn't lost); the selection follows the element.
   */
  const editElement = useCallback(
    (fn: (text: string, r: ElementRange, all: readonly ElementRange[], k: number) => ElementEdit, opts: { draft?: boolean } = {}) => {
      if (selFrom === null) return;
      const text = read();
      const all = annotateSvg(text).ranges;
      const k = all.findIndex((r) => r.from === selFrom);
      if (k <= 0) return;
      const edit = fn(text, all[k], all, k);
      if (opts.draft) {
        setDraft(edit.text);
        return;
      }
      setDraft(null);
      if (edit.text === text) return;
      if (afterEdit.current !== null && afterEdit.current !== text) history.current = [];
      history.current = [...history.current.slice(-49), text];
      afterEdit.current = edit.text;
      setCanUndo(true);
      replace(edit.text);
      setSelFrom(edit.at);
      // The old tint's positions are stale now; the selection's own tint takes over.
      setMark(null);
    },
    [selFrom, read, replace],
  );
  /** Add a new shape on top (inside the selected group, if a group is selected), and select it. */
  const addShape = useCallback(
    (kind: ShapeKind) => {
      const text = read();
      const all = annotateSvg(text).ranges;
      const attrs = rootAttributes(text);
      if (!attrs || !all.length) return;
      const sel = selFrom === null ? -1 : all.findIndex((r) => r.from === selFrom);
      // Into a group only when the group itself is selected; otherwise on top of the whole
      // drawing, so a new shape isn't rotated or scaled by a group it happens to be next to.
      const parent = sel > 0 && startTag(text, all[sel])?.name === "g" ? sel : 0;
      const edit = insertElement(text, all, parent, shapeMarkup(kind, boxOf(attrs)));
      if (edit.at === null) return;
      if (afterEdit.current !== null && afterEdit.current !== text) history.current = [];
      history.current = [...history.current.slice(-49), text];
      afterEdit.current = edit.text;
      setCanUndo(true);
      replace(edit.text);
      setSelFrom(edit.at);
      setMark(null);
    },
    [read, replace, selFrom],
  );
  const selectParent = useCallback(() => {
    if (selected === null || !ranges) return;
    const p = parentOf(ranges, selected);
    if (p !== null && p > 0) setSelFrom(ranges[p].from);
  }, [selected, ranges]);
  const layers = useMemo(() => (editMode && ranges ? layersOf(raw, ranges) : []), [editMode, ranges, raw]);

  const undoElement = useCallback(() => {
    if (afterEdit.current !== read()) {
      // The code was edited by hand since: going back would throw that away.
      history.current = [];
      afterEdit.current = null;
      setCanUndo(false);
      toast("The code changed since; use the editor's undo (⌘Z / Ctrl+Z)", { duration: 2400 });
      return;
    }
    const prev = history.current.pop();
    afterEdit.current = prev ?? null;
    setCanUndo(history.current.length > 0);
    if (prev !== undefined) replace(prev);
  }, [read, replace]);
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
    mark: editorMark,
    cursorEl,
    hoverElement,
    pickElement,
    onCursor,
    selected,
    element,
    editMode,
    addShape,
    selectParent,
    layers,
    clearSelection,
    editElement,
    undoElement,
    canUndo,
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
