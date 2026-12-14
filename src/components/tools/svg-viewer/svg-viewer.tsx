"use client";

import {
  AlignLeft,
  ClipboardPaste,
  Download,
  FileUp,
  FlipHorizontal2,
  FlipVertical2,
  MoreHorizontal,
  RotateCcw,
  RotateCw,
  Shrink,
  Shapes,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ToolShell } from "@/components/layout/tool-shell";
import { LazyCodeEditor } from "@/components/primitives/code-editor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/primitives/resizable";
import { Tooltip } from "@/components/primitives/tooltip";
import { downloadText, FormatterStatusBar, FormatterWindow, pasteInto, type StatusTone } from "@/components/tools/code-formatter/formatter-window";
import { HIGHLIGHT_MAX_CHARS } from "@/lib/perf/thresholds";
import { cn } from "@/lib/cn";
import type { Tool } from "@/lib/tools-registry";
import { useIsMobile } from "@/lib/use-is-mobile";
import { getSvgSeo, SvgViewerContent } from "./content";
import { ColoursPopover, SizePopover } from "./svg-edit-controls";
import { boxOf, flipSvg, padBox, rotateSvg, setViewBox } from "./svg-viewer.edit";
import { deleteElement, duplicateElement, moveElement, nudgeElement, setAttribute, setPaint, setTextContent } from "./svg-viewer.element";
import { ElementPanel, type Align, type ElementAction, type PaintProp } from "./svg-element-panel";
import { EditorRail, LayersPanel } from "./svg-editor-rail";
import { formatBytes, rootAttributes, SAMPLE_SVG } from "./svg-viewer.lib";
import { OptimizePanel, PaneMessage, PngPanel, ReactPanel, UriPanel, type PngResult } from "./svg-panels";
import { Divider, IconAction, PaneHeader, tabClass, TextAction } from "./svg-parts";
import { SvgPreview, type PreviewApi, type PreviewLink } from "./svg-preview";
import { useSvgViewer, type SvgTab } from "./use-svg-viewer";

const TABS: ReadonlyArray<{ v: SvgTab; label: string }> = [
  { v: "preview", label: "Preview" },
  { v: "optimize", label: "Optimize" },
  { v: "png", label: "PNG" },
  { v: "uri", label: "Data URI" },
  { v: "react", label: "React" },
];

const HINT = { editor: "Click a shape to edit it, or add one", viewer: "Click a shape to edit it" };
const DOT: Record<StatusTone, string> = { ok: "text-success", error: "text-error", pending: "text-text-faint", idle: "text-text-faint" };
const SIZE_NOTE = { default: "no width, height or viewBox: browsers draw it at 300 × 150", viewBox: "size from the viewBox", attributes: undefined };
/** The workspace fills the window under the site header, like the JSON formatter. */
const WORKSPACE_H = "h-[max(var(--ws-min,560px),calc(100dvh-var(--chrome-top,165px)-62px))]";

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * SVG viewer: the code on the left, with actions that change the SVG
 * (prettify, optimize, rotate, flip, colours, size); on the right a
 * full-height preview and four tabs that export it (optimized SVG, PNG,
 * data URIs, React). The SEO pages (svg-optimizer, svg-to-png,
 * svg-to-react) are this tool opened on their tab.
 */
export function SvgViewer({ tool }: { tool: Tool }) {
  const s = useSvgViewer(tool.slug);
  const seo = getSvgSeo(tool.slug);
  const isMobile = useIsMobile();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pane, setPane] = useState<"code" | "result">("result");
  const [png, setPng] = useState<PngResult | null>(null);
  const onPng = useCallback((r: PngResult | null) => setPng(r), []);
  const [copied, setCopied] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const previewApi = useRef<PreviewApi | null>(null);

  const { info, analysis } = s;
  const hasInput = s.input.trim().length > 0;
  const errorText = !analysis.ok && hasInput ? `${analysis.line ? `Line ${analysis.line}: ` : ""}${analysis.message}` : null;

  let tone: StatusTone = "ok";
  let status = "Looks good";
  if (!hasInput) {
    tone = "idle";
    status = "Waiting for input";
  } else if (errorText) {
    tone = "error";
    status = "Can't read this SVG";
  }

  const notes: string[] = [];
  if (info?.hasScript) notes.push("This SVG has scripts. They don't run here: the preview draws it as an image, like an <img> tag.");
  if (info?.hasExternal) notes.push("External images and fonts don't load in the preview, the same as in an <img> tag.");

  // ── Copy / download for the tab on screen
  const copyText = async (text: string | null | undefined) => {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };
  const copyNow = async () => {
    let ok = false;
    if (s.tab === "png") {
      if (png) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": png.blob })]);
          ok = true;
        } catch {
          ok = false;
        }
      }
    } else {
      const text = { preview: s.readInput(), optimize: s.optimized, uri: s.snippets[0]?.code, react: s.react?.code }[s.tab];
      ok = await copyText(text);
    }
    if (!ok) {
      toast.error("Couldn't copy to clipboard");
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  const COPY_LABEL: Record<SvgTab, string> = { preview: "Copy SVG", optimize: "Copy optimized", png: "Copy PNG", uri: "Copy data URI", react: "Copy code" };
  const canCopy = { preview: hasInput, optimize: !!s.optimized, png: !!png, uri: s.snippets.length > 0, react: !!s.react }[s.tab];

  const summary = info ? `${round(info.width)} × ${round(info.height)} · ${formatBytes(info.bytes)}` : undefined;
  const extra = info
    ? [`${info.elements} element${info.elements === 1 ? "" : "s"}`, info.viewBox ? `viewBox ${info.viewBox}` : "no viewBox", SIZE_NOTE[info.sizeFrom]].filter(Boolean).join(" · ")
    : undefined;

  const editsOff = !info;

  const outline = s.selected ?? s.cursorEl;
  const link = useMemo<PreviewLink | undefined>(
    () => (s.linkDoc ? { doc: s.linkDoc, onHover: s.hoverElement, onPick: s.pickElement, outline } : undefined),
    [s.linkDoc, s.hoverElement, s.pickElement, outline],
  );

  // ── The selected shape's edits
  const { editElement, clearSelection, undoElement, canUndo } = s;
  const onPaint = useCallback(
    (prop: PaintProp, value: string | null, draft: boolean) => editElement((t, r) => setPaint(t, r, prop, value), { draft }),
    [editElement],
  );
  const onAction = useCallback(
    (a: ElementAction) => {
      if (a === "duplicate") editElement((t, r) => duplicateElement(t, r));
      else if (a === "delete") editElement((t, r) => deleteElement(t, r));
      else editElement((t, _r, all, k) => moveElement(t, all, k, a));
    },
    [editElement],
  );
  const onAttr = useCallback((name: string, value: string | null) => editElement((t, r) => setAttribute(t, r, name, value)), [editElement]);
  const onText = useCallback((value: string) => editElement((t, r) => setTextContent(t, r, value)), [editElement]);

  /** Move the selected shape by (dx, dy) canvas units, whatever its group's rotation or scale. */
  const moveBy = useCallback(
    (k: number, dx: number, dy: number) => {
      const [lx, ly] = previewApi.current?.toParentDelta(k, dx, dy) ?? [dx, dy];
      editElement((t, r) => nudgeElement(t, r, lx, ly));
    },
    [editElement],
  );
  const selectedK = s.selected;
  const onAlign = useCallback(
    (a: Align) => {
      const api = previewApi.current;
      const attrs = rootAttributes(s.readInput());
      if (!api || !attrs || selectedK === null) return;
      const canvas = boxOf(attrs);
      const b = api.elementBox(selectedK);
      if (!b) return;
      const dxFor: Partial<Record<Align, number>> = { left: canvas.x - b.x, hcenter: canvas.x + canvas.w / 2 - (b.x + b.w / 2), right: canvas.x + canvas.w - (b.x + b.w) };
      const dyFor: Partial<Record<Align, number>> = { top: canvas.y - b.y, vmiddle: canvas.y + canvas.h / 2 - (b.y + b.h / 2), bottom: canvas.y + canvas.h - (b.y + b.h) };
      const dx = dxFor[a] ?? 0;
      const dy = dyFor[a] ?? 0;
      if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
      moveBy(selectedK, dx, dy);
    },
    [s, selectedK, moveBy],
  );
  /** Fit the canvas (viewBox) to everything drawn, plus padding; optionally square. */
  const fitCanvas = useCallback(
    (pad: number, square: boolean) => {
      const b = previewApi.current?.contentBox();
      if (!b) {
        toast("Nothing drawn to fit to", { duration: 1600 });
        return;
      }
      s.apply(setViewBox(s.readInput(), padBox(b, pad, square)), square ? "Canvas fitted and made square" : "Canvas fitted to the drawing");
    },
    [s],
  );

  const hasSelection = s.element !== null && s.tab === "preview";
  useEffect(() => {
    if (!hasSelection) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // Typing in the code editor or a field is never a shape edit.
      if (t?.closest("input, textarea, select, [contenteditable], .cm-editor")) return;
      const step = e.shiftKey ? 10 : 1;
      const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (move[e.key]) {
        e.preventDefault();
        const [dx, dy] = move[e.key];
        if (selectedK !== null) moveBy(selectedK, dx, dy);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        editElement((text, r) => deleteElement(text, r));
      } else if (e.key === "Escape") {
        clearSelection();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey && canUndo) {
        e.preventDefault();
        undoElement();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasSelection, editElement, clearSelection, undoElement, canUndo, moveBy, selectedK]);

  // ── Editor pane
  const editor = (
    <div className="flex h-full min-w-0 flex-col">
      <PaneHeader>
        <span className="pl-2 text-[13px] font-bold text-text">SVG</span>
        <span className={cn("ml-1.5 hidden items-center gap-1.5 text-xs @[30rem]:inline-flex", DOT[tone])} aria-live="polite">
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {status}
        </span>
        <span className="grow" />
        <TextAction onClick={() => void s.prettify()} disabled={editsOff} title="Indent the code">
          <AlignLeft size={15} aria-hidden />
          <span className="hidden @[40rem]:inline">Prettify</span>
          <span className="sr-only @[40rem]:hidden">Prettify</span>
        </TextAction>
        <TextAction onClick={() => void s.optimizeNow()} disabled={editsOff} title="Shrink the SVG with SVGO (Undo in the message)">
          <Shrink size={15} aria-hidden />
          <span className="hidden @[40rem]:inline">Optimize</span>
          <span className="sr-only @[40rem]:hidden">Optimize</span>
        </TextAction>
        <Divider />
        <IconAction label="Rotate left" disabled={editsOff} onClick={() => s.edit((v) => rotateSvg(v, "ccw"), "Rotated left")}>
          <RotateCcw size={16} aria-hidden />
        </IconAction>
        <IconAction label="Rotate right" disabled={editsOff} onClick={() => s.edit((v) => rotateSvg(v, "cw"), "Rotated right")}>
          <RotateCw size={16} aria-hidden />
        </IconAction>
        <IconAction label="Flip horizontally" disabled={editsOff} onClick={() => s.edit((v) => flipSvg(v, "x"), "Flipped horizontally")}>
          <FlipHorizontal2 size={16} aria-hidden />
        </IconAction>
        <IconAction label="Flip vertically" disabled={editsOff} onClick={() => s.edit((v) => flipSvg(v, "y"), "Flipped vertically")}>
          <FlipVertical2 size={16} aria-hidden />
        </IconAction>
        <ColoursPopover svg={s.svg} read={s.readInput} replace={s.replaceInput} onDraft={s.setDraft} disabled={editsOff} />
        <SizePopover info={info} read={s.readInput} apply={s.apply} disabled={editsOff} />
        <Divider />
        <DropdownMenu>
          <Tooltip content="File, paste, sample" side="bottom">
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="More actions"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-tertiary hover:bg-white/6 hover:text-text data-[state=open]:bg-white/[.07]"
              >
                <MoreHorizontal size={16} aria-hidden />
              </button>
            </DropdownMenuTrigger>
          </Tooltip>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
              <FileUp size={14} className="mr-2 text-text-faint" aria-hidden />
              Open .svg file…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void pasteInto(s.replaceInput)}>
              <ClipboardPaste size={14} className="mr-2 text-text-faint" aria-hidden />
              Paste from clipboard
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!hasInput} onSelect={() => downloadText(s.readInput(), "image.svg", "image/svg+xml")}>
              <Download size={14} className="mr-2 text-text-faint" aria-hidden />
              Download .svg
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => s.apply(SAMPLE_SVG, "Sample loaded")}>
              <Shapes size={14} className="mr-2 text-text-faint" aria-hidden />
              Load sample
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!hasInput} onSelect={() => s.apply("", "Cleared")}>
              <Trash2 size={14} className="mr-2 text-text-faint" aria-hidden />
              Clear
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input
          ref={fileInput}
          type="file"
          accept=".svg,image/svg+xml"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void s.acceptFile(f).then(() => toast.success(`Opened ${f.name}`, { duration: 1600 }));
          }}
        />
      </PaneHeader>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 pl-3">
          <LazyCodeEditor
            value={s.input}
            onChange={s.setInput}
            language="xml"
            highlightMax={HIGHLIGHT_MAX_CHARS}
            wrap
            errorLines={!analysis.ok && analysis.line ? [analysis.line] : undefined}
            mark={s.tab === "preview" ? s.mark : null}
            onCursorChange={s.onCursor}
            placeholder="Paste SVG code, or drop a .svg file"
            ariaLabel="SVG code"
          />
        </div>
      </div>
    </div>
  );

  // ── Result pane
  const body = () => {
    if (!info) {
      return <PaneMessage text={errorText ? `${errorText}. Fix it on the left to see the SVG.` : "Paste SVG code on the left, or drop a .svg file anywhere here."} />;
    }
    switch (s.tab) {
      case "preview":
        return s.url ? (
          <SvgPreview
            src={s.url}
            width={info.width}
            height={info.height}
            alt="SVG preview"
            notes={notes}
            link={link}
            apiRef={previewApi}
            hint={s.element ? undefined : HINT[s.editMode ? "editor" : "viewer"]}
            panel={
              <>
                {s.editMode && (
                  <EditorRail
                    onAdd={s.addShape}
                    layersOpen={layersOpen}
                    onToggleLayers={() => setLayersOpen((o) => !o)}
                    onSelectParent={s.selectParent}
                    canSelectParent={s.element?.hasParent ?? false}
                    onFitCanvas={fitCanvas}
                  />
                )}
                {s.editMode && layersOpen && <LayersPanel layers={s.layers} selected={s.selected} onSelect={s.pickElement} onHover={s.hoverElement} />}
                {s.element && (
                  <ElementPanel
                    el={s.element}
                    onPaint={onPaint}
                    onAction={onAction}
                    onAttr={onAttr}
                    onText={onText}
                    onAlign={onAlign}
                    canAlign={!!s.linkDoc}
                    onUndo={undoElement}
                    canUndo={canUndo}
                    onClose={clearSelection}
                  />
                )}
              </>
            }
          />
        ) : null;
      case "optimize":
        return (
          <OptimizePanel
            svg={s.svg}
            info={info}
            output={s.optimized}
            error={s.optimizeError}
            pending={s.optimizing}
            opts={s.optOpts}
            setOpts={s.setOptOpts}
            onApply={(v) => s.apply(v, "Optimized SVG applied")}
          />
        );
      case "png":
        return <PngPanel svg={s.svg} info={info} onResult={onPng} />;
      case "uri":
        return <UriPanel snippets={s.snippets} />;
      case "react":
        return <ReactPanel opts={s.reactOpts} setOpts={s.setReactOpts} result={s.react} />;
    }
  };

  const result = (
    <div className="flex h-full min-w-0 flex-col">
      <PaneHeader>
        <div role="tablist" aria-label="View" className="flex min-w-0 gap-0.5 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.v} type="button" role="tab" aria-selected={s.tab === t.v} onClick={() => s.setTab(t.v)} className={tabClass(s.tab === t.v)}>
              {t.label}
            </button>
          ))}
        </div>
        <span className="grow" />
        {summary && <span className="hidden pr-2 font-mono text-xs text-text-faint tabular-nums @[44rem]:inline">{summary}</span>}
        <button
          type="button"
          onClick={() => void copyNow()}
          disabled={!canCopy}
          className="btn-action inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span aria-live="polite">{copied ? "Copied" : COPY_LABEL[s.tab]}</span>
        </button>
      </PaneHeader>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{body()}</div>
    </div>
  );

  return (
    <ToolShell tool={tool} titleStyle="inline" wide relatedSlugs={seo.relatedSlugs}>
      <FormatterWindow onFile={s.acceptFile} dropTitle="Drop an SVG file" dropHint="It opens here; nothing is uploaded.">
        {isMobile ? (
          <>
            <div role="tablist" aria-label="Pane" className="flex gap-1 border-b border-border-subtle bg-surface p-2">
              {(
                [
                  ["code", "Code"],
                  ["result", "Preview & export"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={pane === id}
                  onClick={() => setPane(id)}
                  className={cn("min-h-10 flex-1 basis-0 rounded-[9px] text-sm font-semibold", pane === id ? "bg-selected text-text" : "text-text-tertiary")}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="h-[max(420px,68dvh)]">{pane === "code" ? editor : result}</div>
          </>
        ) : (
          <ResizablePanelGroup direction="horizontal" className={WORKSPACE_H}>
            <ResizablePanel defaultSize={42} minSize={25}>
              {editor}
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel defaultSize={58} minSize={30}>
              {result}
            </ResizablePanel>
          </ResizablePanelGroup>
        )}
        <FormatterStatusBar tone={tone} text={errorText ?? status} detail={summary} extra={extra} />
      </FormatterWindow>

      <SvgViewerContent slug={tool.slug} />
    </ToolShell>
  );
}
