"use client";

import { Circle, CornerLeftUp, Crop, Egg, Layers, Minus, Square, Triangle, Type } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { MiniField, MiniSwitch } from "./svg-parts";
import { cn } from "@/lib/cn";
import type { Layer, ShapeKind } from "./svg-viewer.element";

const SHAPES: ReadonlyArray<{ kind: ShapeKind; label: string; icon: ReactNode }> = [
  { kind: "rect", label: "Add rectangle", icon: <Square size={16} aria-hidden /> },
  { kind: "circle", label: "Add circle", icon: <Circle size={16} aria-hidden /> },
  { kind: "ellipse", label: "Add ellipse", icon: <Egg size={16} className="rotate-90" aria-hidden /> },
  { kind: "line", label: "Add line", icon: <Minus size={16} aria-hidden /> },
  { kind: "path", label: "Add triangle (path)", icon: <Triangle size={16} aria-hidden /> },
  { kind: "text", label: "Add text", icon: <Type size={16} aria-hidden /> },
];

/**
 * The SVG editor's tool rail, over the preview's left edge: add a shape
 * (it lands in the middle, selected), show the layers, select the parent.
 */
export function EditorRail({
  onAdd,
  layersOpen,
  onToggleLayers,
  onSelectParent,
  canSelectParent,
  onFitCanvas,
}: {
  onAdd: (kind: ShapeKind) => void;
  /** Fit the viewBox to the drawing, with padding (canvas units), optionally square. */
  onFitCanvas: (pad: number, square: boolean) => void;
  layersOpen: boolean;
  onToggleLayers: () => void;
  onSelectParent: () => void;
  canSelectParent: boolean;
}) {
  return (
    <div
      data-no-pan
      role="toolbar"
      aria-label="Editor tools"
      aria-orientation="vertical"
      className="absolute top-1/2 left-3 z-10 flex -translate-y-1/2 cursor-default flex-col gap-0.5 rounded-xl border border-border bg-surface/95 p-1 shadow-float backdrop-blur-sm"
    >
      {SHAPES.map((s) => (
        <RailButton key={s.kind} label={s.label} onClick={() => onAdd(s.kind)}>
          {s.icon}
        </RailButton>
      ))}
      <span aria-hidden className="mx-1.5 my-0.5 h-px bg-border-subtle" />
      <RailButton label={layersOpen ? "Hide layers" : "Show layers"} onClick={onToggleLayers} pressed={layersOpen}>
        <Layers size={16} aria-hidden />
      </RailButton>
      <RailButton label="Select the parent group" onClick={onSelectParent} disabled={!canSelectParent}>
        <CornerLeftUp size={16} aria-hidden />
      </RailButton>
      <span aria-hidden className="mx-1.5 my-0.5 h-px bg-border-subtle" />
      <FitCanvas onFit={onFitCanvas} />
    </div>
  );
}

function RailButton({ label, onClick, pressed, disabled, children }: { label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-lg transition-colors disabled:opacity-35",
        pressed ? "bg-selected text-text" : "text-text-tertiary enabled:hover:bg-white/6 enabled:hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

/** Every element, nested like the code; click one to select it (also ones hidden behind others). */
export function LayersPanel({ layers, selected, onSelect, onHover }: { layers: Layer[]; selected: number | null; onSelect: (k: number) => void; onHover: (k: number | null) => void }) {
  const list = useRef<HTMLUListElement>(null);
  // Keep the selected layer in view (it changes from the preview too).
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <div
      data-no-pan
      className="absolute top-3 bottom-16 left-[60px] z-10 flex w-56 cursor-default flex-col rounded-xl border border-border bg-surface/95 shadow-float backdrop-blur-sm"
    >
      <span className="border-b border-border-subtle px-3 py-2 text-[13px] font-semibold text-text">Layers</span>
      <ul ref={list} className="m-0 min-h-0 flex-1 list-none overflow-auto p-1" onMouseLeave={() => onHover(null)}>
        {layers.map((l) => (
          <li key={l.k}>
            <button
              type="button"
              aria-current={l.k === selected}
              onClick={() => onSelect(l.k)}
              onMouseEnter={() => onHover(l.k)}
              className={cn(
                "flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left font-mono text-xs transition-colors",
                l.k === selected ? "bg-selected text-text" : "text-text-muted hover:bg-white/6 hover:text-text",
              )}
              style={{ paddingLeft: 8 + l.depth * 12 }}
            >
              <span className="text-syntax-key">{l.name}</span>
              {l.id && <span className="min-w-0 truncate text-text-faint">#{l.id}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Trim the canvas to the drawing: padding and a square option, then Fit. */
function FitCanvas({ onFit }: { onFit: (pad: number, square: boolean) => void }) {
  const [pad, setPad] = useState("0");
  const [square, setSquare] = useState(false);
  const padN = Number(pad);
  const ok = pad.trim() !== "" && Number.isFinite(padN) && padN >= 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Fit the canvas to the drawing"
          title="Fit the canvas to the drawing"
          className="inline-flex size-9 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-white/6 hover:text-text data-[state=open]:bg-selected data-[state=open]:text-text"
        >
          <Crop size={16} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-64">
        <span className="mb-1 block text-[13px] font-semibold text-text">Fit canvas to drawing</span>
        <p className="mt-0 mb-2.5 text-[11px] text-text-faint">Sets the viewBox to what&apos;s drawn, trimming empty space. Width and height change with it, so the drawing keeps its size.</p>
        <div className="flex flex-wrap items-center gap-2">
          <MiniField label="Padding" value={pad} onChange={setPad} width="w-12" inputMode="numeric" maxLength={6} />
          <MiniSwitch label="Square" checked={square} onChange={setSquare} hint="Grow the shorter side so the canvas is square (icons)" />
        </div>
        <button
          type="button"
          disabled={!ok}
          onClick={() => onFit(padN, square)}
          className="btn-action mt-3 inline-flex h-8 items-center rounded-lg px-3 text-xs font-bold disabled:opacity-40"
        >
          Fit canvas
        </button>
      </PopoverContent>
    </Popover>
  );
}
