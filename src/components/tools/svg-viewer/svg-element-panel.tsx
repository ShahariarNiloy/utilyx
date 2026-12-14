"use client";

import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  CopyPlus,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { normalizeColour } from "./svg-viewer.edit";

export interface ElementView {
  name: string;
  id?: string;
  line: number;
  geometry: { name: string; value: string }[];
  text: { value: string; editable: boolean } | null;
  paint: { fill?: string; stroke?: string; strokeWidth?: string; opacity?: string };
  canUp: boolean;
  canDown: boolean;
}

export type PaintProp = "fill" | "stroke" | "stroke-width" | "opacity";
export type ElementAction = "duplicate" | "delete" | "up" | "down";
export type Align = "left" | "hcenter" | "right" | "top" | "vmiddle" | "bottom";

const ALIGNS: ReadonlyArray<{ a: Align; label: string; icon: ReactNode }> = [
  { a: "left", label: "Align left", icon: <AlignStartVertical size={15} aria-hidden /> },
  { a: "hcenter", label: "Centre horizontally", icon: <AlignCenterVertical size={15} aria-hidden /> },
  { a: "right", label: "Align right", icon: <AlignEndVertical size={15} aria-hidden /> },
  { a: "top", label: "Align top", icon: <AlignStartHorizontal size={15} aria-hidden /> },
  { a: "vmiddle", label: "Centre vertically", icon: <AlignCenterHorizontal size={15} aria-hidden /> },
  { a: "bottom", label: "Align bottom", icon: <AlignEndHorizontal size={15} aria-hidden /> },
];

const NUMBER = /^-?\d*\.?\d+(?:e-?\d+)?(?:px|%)?$/i;

/**
 * The selected shape's panel, over the preview: its fill, stroke, stroke
 * width and opacity, and duplicate / delete / drawing order. Colour and
 * opacity drags show in the preview only (`draft`), and land in the code
 * once, when you let go.
 */
export function ElementPanel({
  el,
  onPaint,
  onAction,
  onAttr,
  onText,
  onAlign,
  canAlign,
  onUndo,
  canUndo,
  onClose,
}: {
  el: ElementView;
  /** Set or remove (null) one attribute: geometry and id. */
  onAttr: (name: string, value: string | null) => void;
  onText: (value: string) => void;
  onAlign: (a: Align) => void;
  canAlign: boolean;
  /** `draft`: preview only (while dragging); otherwise written to the code. */
  onPaint: (prop: PaintProp, value: string | null, draft: boolean) => void;
  onAction: (a: ElementAction) => void;
  onUndo: () => void;
  canUndo: boolean;
  onClose: () => void;
}) {
  // A group passes its paint down to its shapes; it has no colour of its own.
  const group = el.name === "g";
  const opacity = el.paint.opacity === undefined ? 1 : Math.min(1, Math.max(0, Number(el.paint.opacity) || 0));

  return (
    <div
      data-no-pan
      role="group"
      aria-label={`Selected ${el.name}`}
      className="absolute top-3 right-3 z-10 flex max-h-[calc(100%-5rem)] w-[272px] cursor-default flex-col gap-2.5 overflow-y-auto rounded-xl border border-border bg-surface/95 p-3 shadow-float backdrop-blur-sm"
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[13px] text-syntax-key">&lt;{el.name}&gt;</span>
        {el.id && <span className="min-w-0 truncate font-mono text-xs text-text-muted">#{el.id}</span>}
        <span className="text-xs text-text-faint">line {el.line}</span>
        <span className="grow" />
        <PanelIcon label="Deselect (Esc)" onClick={onClose}>
          <X size={14} aria-hidden />
        </PanelIcon>
      </div>

      {el.text && (
        <CommitField
          key={`text-${el.line}`}
          label="Text"
          value={el.text.value}
          wide
          disabled={!el.text.editable}
          hint={el.text.editable ? undefined : "This text has styled parts (<tspan>): edit it in the code"}
          valid={() => true}
          onCommit={onText}
        />
      )}

      {el.geometry.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {el.geometry.map((g) => (
            <CommitField
              key={`${el.line}-${g.name}`}
              label={g.name}
              value={g.value}
              valid={(v) => v === "" || NUMBER.test(v)}
              onCommit={(v) => onAttr(g.name, v === "" ? null : v)}
            />
          ))}
        </div>
      )}

      <PaintRow label="Fill" value={el.paint.fill} unset={group ? "inherited" : "black (default)"} onDraft={(v) => onPaint("fill", v, true)} onCommit={(v) => onPaint("fill", v, false)} />
      <PaintRow label="Stroke" value={el.paint.stroke} unset={group ? "inherited" : "none (default)"} onDraft={(v) => onPaint("stroke", v, true)} onCommit={(v) => onPaint("stroke", v, false)} />

      <CommitField
        key={`sw-${el.line}`}
        label="Stroke width"
        value={el.paint.strokeWidth ?? ""}
        valid={(v) => v === "" || NUMBER.test(v)}
        onCommit={(v) => onPaint("stroke-width", v === "" ? null : v, false)}
      />

      <label className="flex items-center gap-2 text-xs text-text-faint">
        Opacity
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          defaultValue={opacity}
          key={`${el.line}-${opacity}`}
          aria-label="Opacity"
          className="grow accent-[var(--color-clay-light)]"
          onChange={(e) => onPaint("opacity", e.target.value, true)}
          onPointerUp={(e) => onPaint("opacity", e.currentTarget.value === "1" ? null : e.currentTarget.value, false)}
          onKeyUp={(e) => onPaint("opacity", e.currentTarget.value === "1" ? null : e.currentTarget.value, false)}
        />
        <span className="w-9 text-right font-mono tabular-nums text-text-muted">{Math.round(opacity * 100)}%</span>
      </label>

      <div role="group" aria-label="Align to the canvas" className="flex items-center gap-0.5 border-t border-border-subtle pt-2.5">
        {ALIGNS.map((x) => (
          <PanelIcon key={x.a} label={`${x.label} (on the canvas)`} onClick={() => onAlign(x.a)} disabled={!canAlign}>
            {x.icon}
          </PanelIcon>
        ))}
      </div>

      <CommitField
        key={`id-${el.line}`}
        label="ID"
        value={el.id ?? ""}
        wide
        valid={(v) => v === "" || /^[A-Za-z_][\w.-]*$/.test(v)}
        hint="Letters, digits, - _ . (starts with a letter)"
        onCommit={(v) => onAttr("id", v === "" ? null : v)}
      />

      <div className="flex items-center gap-1 border-t border-border-subtle pt-2.5">
        <PanelIcon label="Duplicate" onClick={() => onAction("duplicate")}>
          <CopyPlus size={15} aria-hidden />
        </PanelIcon>
        <PanelIcon label="Bring forward (drawn later)" onClick={() => onAction("up")} disabled={!el.canUp}>
          <ArrowUp size={15} aria-hidden />
        </PanelIcon>
        <PanelIcon label="Send backward (drawn earlier)" onClick={() => onAction("down")} disabled={!el.canDown}>
          <ArrowDown size={15} aria-hidden />
        </PanelIcon>
        <PanelIcon label="Delete (Del)" onClick={() => onAction("delete")}>
          <Trash2 size={15} aria-hidden />
        </PanelIcon>
        <span className="grow" />
        <PanelIcon label="Undo the last shape edit" onClick={onUndo} disabled={!canUndo}>
          <Undo2 size={15} aria-hidden />
        </PanelIcon>
      </div>
      <p className="m-0 text-[11px] text-text-faint">Arrow keys move it, Shift + arrows by 10.</p>
    </div>
  );
}

/** A colour row: swatch picker, the value, and a None switch. */
function PaintRow({
  label,
  value,
  unset,
  onDraft,
  onCommit,
}: {
  label: string;
  value?: string;
  /** What it means when the element doesn't set it. */
  unset: string;
  onDraft: (v: string) => void;
  onCommit: (v: string | null) => void;
}) {
  const hex = value ? normalizeColour(value) : null;
  const none = value?.trim().toLowerCase() === "none";
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-xs text-text-faint">{label}</span>
      <label className="relative inline-flex size-7 shrink-0 cursor-pointer overflow-hidden rounded-md border border-white/15" title={`Pick a ${label.toLowerCase()} colour`}>
        <span
          aria-hidden
          className={cn("absolute inset-0", !hex && "bg-[conic-gradient(#8a877f_25%,#3a3833_0_50%,#8a877f_0_75%,#3a3833_0)] bg-[length:8px_8px]")}
          style={hex ? { background: hex } : undefined}
        />
        <input
          type="color"
          value={hex ?? "#000000"}
          aria-label={`${label} colour`}
          className="sr-only"
          onChange={(e) => onDraft(e.target.value)}
          ref={(el) => {
            // The native change event fires once, when the picker closes.
            if (el) el.onchange = () => onCommit(el.value);
          }}
        />
      </label>
      <span className={cn("min-w-0 grow truncate font-mono text-xs", value ? "text-text" : "text-text-faint")}>{value ?? unset}</span>
      <button
        type="button"
        aria-pressed={none}
        onClick={() => onCommit(none ? null : "none")}
        className={cn("h-7 rounded-md px-2 text-xs font-semibold", none ? "bg-selected text-text" : "text-text-tertiary hover:bg-white/6 hover:text-text")}
      >
        None
      </button>
    </div>
  );
}

function PanelIcon({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-8 items-center justify-center rounded-lg text-text-tertiary transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:opacity-35"
    >
      {children}
    </button>
  );
}

/**
 * A field that writes on Enter or when you leave it (Esc puts the value
 * back), so typing "12" is one edit, not two. Red border while invalid.
 */
function CommitField({
  label,
  value,
  onCommit,
  valid,
  wide,
  disabled,
  hint,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  valid: (v: string) => boolean;
  wide?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const ok = valid(shown.trim());
  const commit = () => {
    if (draft === null) return;
    const v = draft.trim();
    setDraft(null);
    if (v !== value && valid(v)) onCommit(v);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setDraft(null);
      e.currentTarget.blur();
    }
  };
  return (
    <label
      htmlFor={id}
      title={hint}
      className={cn(
        "flex h-8 min-w-0 items-center gap-1.5 rounded-lg border bg-[#0d0d0c] px-2 text-xs text-text-faint",
        ok ? "border-border-subtle focus-within:border-clay-light/50" : "border-error-border",
        wide && "col-span-2",
        disabled && "opacity-50",
      )}
    >
      <span className="shrink-0">{label}</span>
      <input
        id={id}
        value={shown}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={!ok}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKey}
        className="min-w-0 grow border-0 bg-transparent font-mono text-code text-text outline-none"
      />
    </label>
  );
}
