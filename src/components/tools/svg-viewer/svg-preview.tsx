"use client";

import { Maximize, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";
import { ELEMENT_ATTR } from "./svg-viewer.lib";

export type PreviewBg = "checker" | "light" | "dark";

const CHECKER = "bg-[conic-gradient(#262624_25%,#1a1a18_0_50%,#262624_0_75%,#1a1a18_0)] bg-[length:16px_16px]";
const BG: Record<PreviewBg, string> = { checker: CHECKER, light: "bg-white", dark: "bg-canvas" };
const BG_LABEL: Record<PreviewBg, string> = { checker: "Transparency grid", light: "Light background", dark: "Dark background" };
const SWATCH: Record<PreviewBg, string> = {
  checker: "bg-[conic-gradient(#8a877f_25%,#3a3833_0_50%,#8a877f_0_75%,#3a3833_0)] bg-[length:8px_8px]",
  light: "bg-white",
  dark: "bg-[#0b0b0a]",
};

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 64;
const STEP = 1.25;
/** Space kept around the drawing when it's fitted to the box. */
const FIT_PAD = 40;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * The linked preview's frame. Its colour scheme matches the frame element's
 * (dark), or the browser paints an opaque white backdrop behind it.
 * Sandboxed without allow-scripts, so nothing
 * in the SVG runs (inline handlers included), and a CSP that blocks every
 * network request, so external images and fonts never load. Same-origin
 * only so this page can ask which element is under the pointer.
 */
function frameDoc(svg: string): string {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><meta name="color-scheme" content="dark"><style>:root{color-scheme:dark}html,body{margin:0;height:100%;overflow:hidden;background:transparent}body>svg{display:block;width:100%;height:100%}</style></head><body>${svg}</body></html>`;
}

/** Hover and click → element index; `outline` is the element to box (from the code cursor). */
export interface PreviewLink {
  /** The SVG with `data-uxi` on every element, sized to width × height. */
  doc: string;
  onHover: (k: number | null) => void;
  onPick: (k: number) => void;
  outline: number | null;
}

/** A box in the drawing's own units (the root viewBox). */
export interface CanvasBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Measurements from the live preview, in the drawing's units: what aligning
 * a shape and fitting the canvas need, and what an arrow-key move becomes
 * inside a rotated or scaled group.
 */
export interface PreviewApi {
  /** Everything drawn, as one box. */
  contentBox(): CanvasBox | null;
  /** Element k's box (its transforms applied). */
  elementBox(k: number): CanvasBox | null;
  /** A move of (dx, dy) in canvas units, as a translate() for element k (in its parent's units). */
  toParentDelta(k: number, dx: number, dy: number): [number, number] | null;
}

/** An element the browser can measure (getBBox / getScreenCTM), from the frame's own realm. */
function graphics(el: Element | null | undefined): SVGGraphicsElement | null {
  return el && "getBBox" in el && "getScreenCTM" in el ? (el as SVGGraphicsElement) : null;
}

interface Box4 {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The SVG drawn as an image (so its scripts never run), fitted to the pane.
 * Zoom with the floating bar, ⌘/Ctrl + wheel or a pinch; drag to pan;
 * double-click to fit again. `overlay` adds controls to the floating bar.
 */
export function SvgPreview({
  src,
  width,
  height,
  alt,
  overlay,
  notes,
  link,
  panel,
  hint,
  apiRef,
}: {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Extra controls at the start of the floating bar (e.g. Original / Optimized). */
  overlay?: ReactNode;
  /** Short notes at the top (scripts don't run, links don't load). */
  notes?: string[];
  /** Link the drawing to the code: hover marks an element's lines, click selects them. */
  link?: PreviewLink;
  /** A panel over the preview (the selected shape's editor). */
  panel?: ReactNode;
  /** A short hint at the top left (e.g. "Click a shape to edit it"). */
  hint?: string;
  /** Filled with measuring functions while the linked preview is shown. */
  apiRef?: RefObject<PreviewApi | null>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [bg, setBg] = useState<PreviewBg>("checker");
  /** null = fit to the box. */
  const [zoom, setZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [hoverBox, setHoverBox] = useState<Box4 | null>(null);
  const [outlineBox, setOutlineBox] = useState<Box4 | null>(null);
  const hoverK = useRef<number | null>(null);
  const raf = useRef(0);

  // Measure before the first paint (a ResizeObserver reports a frame or more
  // later, and until then the drawing would sit at the top-left), then follow resizes.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // The first layout measurement, before paint.
    setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Nothing is drawn until the box has a size, so it never flashes in the corner. */
  const measured = size.w > 0 && size.h > 0;

  const fit = size.w && width && height ? clampZoom(Math.min((size.w - FIT_PAD * 2) / width, (size.h - FIT_PAD * 2 - 48) / height)) : 1;
  const scale = zoom ?? fit;
  const setScale = useCallback((next: number | null) => {
    setZoom(next === null ? null : clampZoom(next));
    if (next === null) setPan({ x: 0, y: 0 });
  }, []);

  // ⌘/Ctrl + wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms.
  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(clampZoom(scaleRef.current * Math.exp(-e.deltaY / 300)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /** A box (in the frame's coordinates) as a box in the preview's. */
  const toLocal = useCallback((r: DOMRect): Box4 | null => {
    const f = frame.current?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (!f || !b || (!r.width && !r.height)) return null;
    return { left: f.left - b.left + r.left, top: f.top - b.top + r.top, width: r.width, height: r.height };
  }, []);

  /** The tagged element under a point (not the root <svg>), and its index. */
  const hit = useCallback((clientX: number, clientY: number): { k: number; el: Element } | null => {
    const f = frame.current;
    const doc = f?.contentDocument;
    if (!f || !doc) return null;
    const r = f.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
    const el = doc.elementFromPoint(x, y)?.closest(`[${ELEMENT_ATTR}]`);
    if (!el || el === doc.body.firstElementChild) return null;
    const k = Number(el.getAttribute(ELEMENT_ATTR));
    return Number.isInteger(k) ? { k, el } : null;
  }, []);

  const setHover = (h: { k: number; el: Element } | null) => {
    const k = h?.k ?? null;
    setHoverBox(h ? toLocal(h.el.getBoundingClientRect()) : null);
    if (k === hoverK.current) return;
    hoverK.current = k;
    link?.onHover(k);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,[data-no-pan]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d) {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
      setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
      return;
    }
    if (!link || (e.target as HTMLElement).closest("button,[data-no-pan]")) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => setHover(hit(clientX, clientY)));
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    // A click (no drag) on an element selects its code.
    if (d && !d.moved && link) {
      const h = hit(e.clientX, e.clientY);
      if (h) link.onPick(h.k);
    }
  };
  const onLeave = () => {
    cancelAnimationFrame(raf.current);
    if (!drag.current && link) setHover(null);
  };

  const w = width * scale;
  const h = height * scale;
  const pct = Math.round(scale * 100);
  const left = size.w / 2 - w / 2 + pan.x;
  const top = (size.h - 48) / 2 - h / 2 + pan.y;

  // Boxes are in screen space: drop the hover box when the view moves, and
  // re-measure the code cursor's element.
  const outlineK = link?.outline ?? null;
  const measureOutline = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const el = outlineK === null ? null : doc?.querySelector(`[${ELEMENT_ATTR}="${outlineK}"]`);
    setOutlineBox(el && el !== doc?.body.firstElementChild ? toLocal(el.getBoundingClientRect()) : null);
  }, [outlineK, toLocal]);
  // Measuring for align / fit / nudge, through the frame's DOM.
  useEffect(() => {
    if (!apiRef) return;
    const parts = () => {
      const doc = frame.current?.contentDocument;
      const root = graphics(doc?.body.firstElementChild);
      const toRoot = root?.getScreenCTM()?.inverse();
      return doc && root && toRoot ? { doc, root, toRoot } : null;
    };
    const el = (doc: Document, k: number) => graphics(doc.querySelector(`[${ELEMENT_ATTR}="${k}"]`));
    apiRef.current = {
      contentBox() {
        const p = parts();
        if (!p) return null;
        const b = p.root.getBBox();
        return b.width || b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
      },
      elementBox(k) {
        const p = parts();
        const e = p && el(p.doc, k);
        const m = e?.getScreenCTM();
        if (!p || !e || !m) return null;
        const b = e.getBBox();
        const toCanvas = p.toRoot.multiply(m);
        const pts = [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x, b.y + b.height],
          [b.x + b.width, b.y + b.height],
        ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(toCanvas));
        const xs = pts.map((q) => q.x);
        const ys = pts.map((q) => q.y);
        return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      },
      toParentDelta(k, dx, dy) {
        const p = parts();
        const e = p && el(p.doc, k);
        const parent = graphics(e?.parentElement);
        const pm = parent?.getScreenCTM();
        if (!p || !pm) return null;
        // The parent's units → canvas units; undo its linear part (rotation, scale, skew).
        const { a, b, c, d } = p.toRoot.multiply(pm);
        const det = a * d - b * c;
        if (!det) return null;
        return [(d * dx - c * dy) / det, (-b * dx + a * dy) / det];
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  const linkedDoc = link?.doc;
  useLayoutEffect(() => {
    if (linkedDoc === undefined) return;
    // Screen-space boxes are stale once the view moves; re-measuring the DOM is what this effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHoverBox(null);
    measureOutline();
  }, [linkedDoc, measureOutline, scale, left, top]);

  return (
    <div
      ref={box}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerLeave={onLeave}
      onDoubleClick={(e) => !(e.target as HTMLElement).closest("button,[data-no-pan]") && setScale(null)}
      className={cn("relative min-h-[320px] flex-1 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing", BG[bg])}
    >
      {measured && link && (
        <iframe
          ref={frame}
          title={alt}
          srcDoc={frameDoc(link.doc)}
          sandbox="allow-same-origin"
          onLoad={measureOutline}
          width={Math.max(1, Math.round(w))}
          height={Math.max(1, Math.round(h))}
          className="pointer-events-none absolute border-0 [color-scheme:dark]"
          style={{ left, top }}
        />
      )}
      {measured && !link && (
        /* eslint-disable-next-line @next/next/no-img-element -- a data URI of the user's SVG, nothing for next/image to optimise */
        <img
          src={src}
          alt={alt}
          draggable={false}
          width={Math.max(1, Math.round(w))}
          height={Math.max(1, Math.round(h))}
          className="pointer-events-none absolute max-w-none"
          style={{ left, top }}
        />
      )}
      {outlineBox && <span aria-hidden className="pointer-events-none absolute rounded-[2px] border border-dashed border-clay-light/80" style={outlineBox} />}
      {hoverBox && <span aria-hidden className="pointer-events-none absolute rounded-[2px] border-[1.5px] border-clay-light bg-clay-light/10" style={hoverBox} />}

      {notes && notes.length > 0 && (
        <ul className="absolute inset-x-3 top-3 m-0 flex list-none flex-col gap-1 rounded-lg border border-border bg-surface/95 px-3 py-2 text-xs text-text-muted shadow-float">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {hint && !notes?.length && (
        <span className="pointer-events-none absolute top-3 left-3 rounded-lg border border-border bg-surface/90 px-2.5 py-1 text-xs text-text-muted">{hint}</span>
      )}
      {panel}

      {/* Floating bar: backgrounds and zoom, over the drawing, out of its way. */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 cursor-default items-center gap-1 rounded-xl border border-border bg-surface/95 p-1 shadow-float backdrop-blur-sm">
        {overlay}
        {overlay && <span aria-hidden className="mx-0.5 h-5 w-px bg-border-subtle" />}
        <span role="group" aria-label="Background" className="flex items-center gap-1 px-1">
          {(Object.keys(BG) as PreviewBg[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-label={BG_LABEL[k]}
              title={BG_LABEL[k]}
              aria-pressed={bg === k}
              onClick={() => setBg(k)}
              className={cn(
                "size-6 rounded-full border transition-[box-shadow,border-color]",
                SWATCH[k],
                bg === k ? "border-clay-light shadow-[0_0_0_2px_rgba(224,160,114,.35)]" : "border-white/20 hover:border-white/40",
              )}
            />
          ))}
        </span>
        <span aria-hidden className="mx-0.5 h-5 w-px bg-border-subtle" />
        <FloatButton label="Zoom out" onClick={() => setScale(scale / STEP)}>
          <Minus size={15} aria-hidden />
        </FloatButton>
        <button
          type="button"
          onClick={() => setScale(1)}
          title="Show at actual size (100%)"
          aria-label={`Zoom ${pct}%. Show at actual size`}
          className="h-8 min-w-14 rounded-lg px-1.5 font-mono text-xs text-text-muted tabular-nums hover:bg-white/6 hover:text-text"
        >
          {pct}%
        </button>
        <FloatButton label="Zoom in" onClick={() => setScale(scale * STEP)}>
          <Plus size={15} aria-hidden />
        </FloatButton>
        <FloatButton label="Fit to the pane" onClick={() => setScale(null)} pressed={zoom === null}>
          <Maximize size={14} aria-hidden />
        </FloatButton>
      </div>
    </div>
  );
}

function FloatButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "flex size-8 items-center justify-center rounded-lg transition-colors",
        pressed ? "bg-selected text-text" : "text-text-tertiary hover:bg-white/6 hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

/** A compact two-way toggle for the floating bar (Original / Optimized). */
export function FloatToggle<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <span role="group" aria-label={label} className="flex items-center gap-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn("h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors", v === value ? "bg-selected text-text" : "text-text-tertiary hover:text-text")}
        >
          {text}
        </button>
      ))}
    </span>
  );
}
