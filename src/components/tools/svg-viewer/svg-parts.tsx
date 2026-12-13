"use client";

import { useId, type ReactNode } from "react";
import { Tooltip } from "@/components/primitives/tooltip";
import { LazyCodeEditor, type CodeLanguage } from "@/components/primitives/code-editor";
import { cn } from "@/lib/cn";

/**
 * Compact controls for the SVG viewer's slim bars: 32px tall so a tab's
 * options fit on one row above a full-height preview. Every control is a
 * real button / input with an accessible name.
 */

/** Pane header row (46px), shared by the editor and result panes. */
export function PaneHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("@container flex min-h-[46px] shrink-0 items-center gap-1 border-b border-border-subtle bg-toolbar px-2", className)}>{children}</div>;
}

/** A slim options bar under a pane header. */
export function OptionsBar({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border-subtle px-3 py-2">{children}</div>;
}

export const tabClass = (active: boolean) =>
  cn(
    "inline-flex min-h-[34px] shrink-0 items-center rounded-lg px-3 text-[13px] font-semibold whitespace-nowrap transition-colors select-none",
    active ? "bg-white/[.07] text-text" : "text-text-tertiary hover:text-text",
  );

/** Icon button with a tooltip; `label` is its accessible name. */
export function IconAction({
  label,
  onClick,
  disabled,
  children,
  className,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Tooltip content={label} side="bottom">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-tertiary transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:opacity-35",
          className,
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** A labelled text button for the editor's main actions (Prettify, Optimize). */
export function TextAction({ onClick, disabled, children, title }: { onClick: () => void; disabled?: boolean; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-text-key transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:opacity-35"
    >
      {children}
    </button>
  );
}

export const Divider = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border-subtle" />;

/** Segmented picker, 32px. */
export function MiniSeg<T extends string>({
  label,
  value,
  options,
  onChange,
  showLabel = true,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  showLabel?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      {showLabel && (
        <span aria-hidden className="text-xs text-text-faint">
          {label}
        </span>
      )}
      <span role="group" aria-label={label} className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-border-subtle bg-[#0d0d0c] p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className={cn(
              "h-full rounded-md px-2.5 font-mono text-xs font-medium transition-colors",
              v === value ? "bg-selected text-text shadow-[inset_0_1px_0_rgba(255,255,255,.08)]" : "text-text-tertiary hover:text-text",
            )}
          >
            {text}
          </button>
        ))}
      </span>
    </span>
  );
}

/** A small labelled switch. */
export function MiniSwitch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={hint}
      onClick={() => onChange(!checked)}
      className="inline-flex h-8 items-center gap-2 rounded-lg px-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text"
    >
      <span aria-hidden className={cn("relative inline-block h-4 w-7 shrink-0 rounded-full motion-safe:transition-colors", checked ? "bg-accent" : "bg-[#3a3833]")}>
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-text motion-safe:transition-[left]", checked ? "left-3.5" : "left-0.5")} />
      </span>
      {label}
    </button>
  );
}

/** A small labelled text / number field. */
export function MiniField({
  label,
  value,
  onChange,
  width = "w-16",
  inputMode,
  maxLength,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  width?: string;
  inputMode?: "numeric" | "text";
  maxLength?: number;
  suffix?: string;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-[#0d0d0c] px-2 text-xs text-text-faint focus-within:border-clay-light/50">
      {label}
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={inputMode}
        maxLength={maxLength}
        spellCheck={false}
        autoComplete="off"
        className={cn("min-w-0 border-0 bg-transparent font-mono text-code text-text outline-none", width)}
      />
      {suffix && <span>{suffix}</span>}
    </label>
  );
}

/** Read-only code that fills the rest of its pane (highlighted, virtualised, wrapped). */
export function CodeOut({ code, language, emptyText, label }: { code: string; language: CodeLanguage; emptyText: string; label: string }) {
  return (
    <div className="relative min-h-[240px] flex-1">
      <div className="absolute inset-0 pl-3">
        <LazyCodeEditor value={code} language={language} wrap emptyText={emptyText} ariaLabel={label} />
      </div>
    </div>
  );
}
