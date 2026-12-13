"use client";

import { Link2, Link2Off, Palette, Scaling } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { Tooltip } from "@/components/primitives/tooltip";
import { cn } from "@/lib/cn";
import { findColours, removeSvgSize, replaceColour, setSvgSize } from "./svg-viewer.edit";
import type { SvgInfo } from "./svg-viewer.lib";
import { MiniField } from "./svg-parts";

const triggerClass =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-tertiary transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:opacity-35 data-[state=open]:bg-white/[.07] data-[state=open]:text-text";

/**
 * Every fixed colour in the SVG as a swatch. While you drag in the picker only
 * the preview changes (once per frame); the code gets the new colour once,
 * when the picker closes. Reset puts back what was there when this opened.
 */
export function ColoursPopover({
  svg,
  read,
  replace,
  onDraft,
  disabled,
}: {
  svg: string;
  read: () => string;
  replace: (v: string) => void;
  /** Show a version in the preview only (null = back to the code). */
  onDraft: (v: string | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  /** The SVG when the popover opened, for Reset and Undo. */
  const [snapshot, setSnapshot] = useState<string | null>(null);
  /** The colour being picked for a swatch, before it's committed. */
  const [picking, setPicking] = useState<{ i: number; hex: string } | null>(null);
  const frame = useRef(0);
  const colours = useMemo(() => (open ? findColours(svg) : []), [open, svg]);

  const onOpenChange = (o: boolean) => {
    if (!o) {
      cancelAnimationFrame(frame.current);
      setPicking(null);
      onDraft(null);
    }
    if (o) {
      setSnapshot(read());
    } else if (snapshot !== null && read() !== snapshot) {
      const prev = snapshot;
      toast.success("Colours changed", { duration: 5000, action: { label: "Undo", onClick: () => replace(prev) } });
    }
    setOpen(o);
  };

  /** Dragging in the picker: preview only, at most once per frame. */
  const preview = (i: number, from: string, to: string) => {
    setPicking({ i, hex: to });
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => onDraft(replaceColour(read(), from, to)));
  };
  /** The picker closed: write the colour into the code, once. */
  const commit = (from: string, to: string) => {
    cancelAnimationFrame(frame.current);
    setPicking(null);
    onDraft(null);
    if (from !== to) replace(replaceColour(read(), from, to));
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip content="Edit colours" side="bottom">
        <PopoverTrigger asChild>
          <button type="button" aria-label="Edit colours" disabled={disabled} className={triggerClass}>
            <Palette size={16} aria-hidden />
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-80">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-text">Colours</span>
          <button
            type="button"
            disabled={snapshot === null || svg === snapshot.trim()}
            onClick={() => snapshot !== null && replace(snapshot)}
            className="rounded-md px-2 py-1 text-xs font-semibold text-text-muted hover:bg-white/6 hover:text-text disabled:opacity-35"
          >
            Reset
          </button>
        </div>
        {colours.length === 0 ? (
          <p className="m-0 text-xs text-text-faint">No fixed colours: this SVG uses none, currentColor or gradients only.</p>
        ) : (
          <ul className="m-0 grid max-h-72 list-none grid-cols-2 gap-1.5 overflow-auto p-0">
            {colours.map((c, i) => {
              const shown = picking?.i === i ? picking.hex : c.hex;
              return (
                // By position on purpose: a swatch's colour changes as you pick, and a new key would remount the open picker.
                // eslint-disable-next-line react/no-array-index-key
                <li key={i}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border-subtle px-2 py-1.5 hover:border-border-strong">
                    <span aria-hidden className="size-6 shrink-0 rounded-md border border-white/15" style={{ background: shown }} />
                    <span className="min-w-0 grow">
                      <span className="block font-mono text-xs text-text">{shown}</span>
                      <span className="block text-[11px] text-text-faint">
                        {c.count} use{c.count === 1 ? "" : "s"}
                      </span>
                    </span>
                    <input
                      type="color"
                      value={shown}
                      aria-label={`Replace ${c.hex}`}
                      className="sr-only"
                      // React's onChange is the input event (every tick); the native change event fires once, when the picker closes.
                      onChange={(e) => preview(i, c.hex, e.target.value)}
                      ref={(el) => {
                        if (el) el.onchange = () => commit(c.hex, el.value);
                      }}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2.5 mb-0 text-[11px] text-text-faint">Each colour is replaced everywhere it&apos;s used, however it&apos;s written (#abc, rgb(), a name).</p>
      </PopoverContent>
    </Popover>
  );
}

const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const r = (n: number) => String(Math.round(n * 100) / 100);

/** Width and height (ratio locked by default), or remove them and keep the viewBox. */
export function SizePopover({ info, read, apply, disabled }: { info: SvgInfo | null; read: () => string; apply: (next: string, message: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [w, setW] = useState("");
  const [h, setH] = useState("");
  const [lock, setLock] = useState(true);
  const ratio = info ? info.height / info.width : 1;

  const onOpenChange = (o: boolean) => {
    if (o && info) {
      setW(r(info.width));
      setH(r(info.height));
    }
    setOpen(o);
  };
  const width = num(w);
  const height = num(h);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip content="Change size" side="bottom">
        <PopoverTrigger asChild>
          <button type="button" aria-label="Change size" disabled={disabled || !info} className={triggerClass}>
            <Scaling size={16} aria-hidden />
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-72">
        <span className="mb-2.5 block text-[13px] font-semibold text-text">Size</span>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!width || !height) return;
            apply(setSvgSize(read(), width, height), `Size set to ${r(width)} × ${r(height)}`);
            setOpen(false);
          }}
        >
          <div className="flex items-center gap-1.5">
            <MiniField
              label="W"
              value={w}
              width="w-14"
              inputMode="numeric"
              onChange={(v) => {
                setW(v);
                const n = num(v);
                if (lock && n) setH(r(n * ratio));
              }}
            />
            <button
              type="button"
              onClick={() => setLock(!lock)}
              aria-pressed={lock}
              aria-label={lock ? "Unlock the aspect ratio" : "Lock the aspect ratio"}
              title={lock ? "Ratio locked" : "Ratio unlocked"}
              className={cn("inline-flex size-8 items-center justify-center rounded-lg", lock ? "text-clay-light" : "text-text-faint hover:text-text")}
            >
              {lock ? <Link2 size={15} aria-hidden /> : <Link2Off size={15} aria-hidden />}
            </button>
            <MiniField
              label="H"
              value={h}
              width="w-14"
              inputMode="numeric"
              onChange={(v) => {
                setH(v);
                const n = num(v);
                if (lock && n) setW(r(n / ratio));
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={!width || !height} className="btn-action inline-flex h-8 items-center rounded-lg px-3 text-xs font-bold disabled:opacity-40">
              Apply
            </button>
            <button
              type="button"
              disabled={!info?.hasWidth && !info?.hasHeight}
              onClick={() => {
                apply(removeSvgSize(read()), "Width and height removed");
                setOpen(false);
              }}
              className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-text-muted hover:bg-white/6 hover:text-text disabled:opacity-35"
            >
              Remove width & height
            </button>
          </div>
          <p className="m-0 text-[11px] text-text-faint">Without width and height the SVG fills whatever box it&apos;s put in; the viewBox keeps its shape.</p>
        </form>
      </PopoverContent>
    </Popover>
  );
}
