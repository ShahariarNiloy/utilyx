"use client";

import { ChevronDown, CircleCheck, CircleX, ExternalLink, FileCheck, Minimize, MoreHorizontal, Search, Share2, Wrench } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { SchemaCheckResult } from "../schema-check";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { Tooltip } from "@/components/primitives/tooltip";
import { cn } from "@/lib/cn";
import { useHandoff } from "../hooks/use-handoff";
import type { ConvertTarget, SortOrder, ValidationState } from "../json-formatter.types";
import type { JsonProblem, ProblemReport } from "../json-problems";
import type { JsonFormatterState } from "../use-json-formatter";
import { KeyCombo } from "@/components/shared/mod-key";

type Mode = "format" | "minify" | "sort";

/** Label while a large-document job for that action runs in the worker. */
const BUSY_LABEL: Record<Mode, string> = { format: "Formatting…", minify: "Minifying…", sort: "Sorting…" };

/** Which transform produced the current output (none after a conversion). */
function activeMode(state: JsonFormatterState): Mode | null {
  if (state.conversionResult) return null;
  if (state.minifyStats) return "minify";
  if (state.sortOrder !== "none") return "sort";
  return "format";
}

/**
 * Format / Sort keys and Repair. On desktop they sit in the Input
 * pane's header (one row per pane, no separate toolbar); the pane is a size
 * container, so labels shorten as it narrows. Minify isn't a button any
 * more: it's in the output ⋯ menu, the mobile More sheet and ⌘⇧M.
 */
export function TransformControls({ state, isMobile, report }: { state: JsonFormatterState; isMobile: boolean; report?: ProblemReport | null }) {
  const hasInput = state.input.trim().length > 0;
  const invalid = state.validation.status === "invalid";
  const mode = activeMode(state);
  const sortDir: SortOrder = state.sortOrder === "none" ? "asc" : state.sortOrder;
  const busy = state.busyAction;

  const pick = (m: "format" | "sort") => {
    if (m === "format") state.formatWith("none");
    else {
      // Clicking the active Sort segment flips its direction.
      const flipped: SortOrder = sortDir === "asc" ? "desc" : "asc";
      state.formatWith(mode === "sort" ? flipped : "asc");
    }
  };

  // Mobile: Sort keys lives in the More sheet, so Format stands alone.
  const modes = isMobile ? ([["format", "Format"]] as const) : ([["format", "Format"], ["sort", "Sort keys"]] as const);
  const segments = (
    <div
      role="group"
      aria-label="Transform"
      className={cn(
        "flex shrink-0 gap-0.5 border border-border-subtle bg-[#0d0d0c] p-[3px]",
        isMobile ? "min-h-11 flex-1 basis-0 rounded-[10px]" : "rounded-[10px]",
      )}
    >
      {modes.map(([m, label]) => {
        const on = mode === m && hasInput && !invalid;
        const working = busy === m;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={on}
            aria-busy={working || undefined}
            disabled={!hasInput || invalid}
            onClick={() => pick(m)}
            title={m === "sort" ? `Sort keys ${sortDir === "asc" ? "A → Z" : "Z → A"} (click again to flip)` : undefined}
            className={cn(
              "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              isMobile ? "flex-1 rounded-[7px] text-sm" : "min-h-7 rounded-[7px] px-2.5 text-[13px]",
              on
                ? "bg-selected text-text shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"
                : "text-text-tertiary enabled:hover:bg-white/6 enabled:hover:text-text",
            )}
          >
            {working ? <span className="animate-pulse">{BUSY_LABEL[m]}</span> : <ModeLabel mode={m} label={label} />}
            {m === "format" && !isMobile && <span className="hidden font-mono text-[10px] text-text-faint @2xl:inline"><KeyCombo keys="⌘↵" /></span>}
            {m === "sort" && on && <span className="font-mono text-[10px] text-text-faint">{sortDir === "asc" ? "A–Z" : "Z–A"}</span>}
          </button>
        );
      })}
    </div>
  );

  const problems = invalid ? (report?.problems ?? []) : [];
  const repairButton = (
    <button
      type="button"
      onClick={state.repair}
      disabled={!hasInput}
      aria-busy={busy === "repair" || undefined}
      aria-label={isMobile ? "Repair" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 border font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        isMobile ? "min-h-11 rounded-[10px] px-3 text-sm" : "min-h-[34px] rounded-[9px] px-2.5 text-[13px]",
        invalid
          ? "border-error-border bg-[rgba(224,121,95,.14)] text-error-text"
          : "border-border text-text-tertiary enabled:hover:bg-white/6 enabled:hover:text-text",
      )}
    >
      <Wrench size={isMobile ? 15 : 14} aria-hidden className={busy === "repair" ? "animate-pulse" : undefined} />
      <span className={cn(!isMobile && "hidden @lg:inline", isMobile && !invalid && "sr-only")}>{busy === "repair" ? "Repairing…" : "Repair"}</span>
      {problems.length > 0 && (
        <span className="rounded-full bg-error-text/20 px-1.5 font-mono text-[11px] leading-[18px]">
          {problems.length}
          <span className="sr-only"> problem{problems.length === 1 ? "" : "s"}</span>
        </span>
      )}
    </button>
  );
  // Invalid input: the problems show on hover / focus of Repair (the error
  // also stays in the status bar, and the gutter marks the lines). Not open
  // by default: input is invalid on most keystrokes while typing.
  const repair = invalid && !isMobile ? (
    <Tooltip content={<ProblemList problems={problems} validation={state.validation} repairable={report?.repairable ?? true} />} side="bottom">
      {repairButton}
    </Tooltip>
  ) : (
    repairButton
  );

  return (
    <div aria-busy={state.actionPending ? true : undefined} className={cn("flex min-w-0 items-center", isMobile ? "w-full gap-2" : "gap-1.5")}>
      {segments}
      {repair}
    </div>
  );
}

/** The tooltip on an invalid input's Repair button. */
function ProblemList({ problems, validation, repairable }: { problems: readonly JsonProblem[]; validation: ValidationState; repairable: boolean }) {
  const shown = problems.slice(0, 5);
  return (
    <span className="flex max-w-[340px] flex-col gap-1 py-0.5 text-left">
      <span className="font-semibold text-error-text">
        {problems.length > 0 ? `${problems.length} problem${problems.length === 1 ? "" : "s"} found` : "Invalid JSON"}
      </span>
      {shown.length > 0
        ? shown.map((p) => (
            <span key={`${p.line}:${p.col}`} className="text-text-muted">
              <span className="font-mono text-text-faint">Line {p.line}</span> {p.text}
            </span>
          ))
        : validation.status === "invalid" && (
            <span className="text-text-muted">
              <span className="font-mono text-text-faint">Line {validation.line}</span> {validation.message}
            </span>
          )}
      {problems.length > shown.length && <span className="text-text-faint">+{problems.length - shown.length} more</span>}
      <span className="mt-0.5 text-text-faint">{repairable ? "Click to fix them." : "Repair can't fix all of these; edit them by hand."}</span>
    </span>
  );
}

/** "Sort keys" shortens to "Sort" in a narrow pane. */
function ModeLabel({ mode, label }: { mode: "format" | "sort"; label: string }) {
  if (mode !== "sort") return <>{label}</>;
  return (
    <>
      <span className="hidden @md:inline">Sort keys</span>
      <span className="@md:hidden">Sort</span>
    </>
  );
}

/**
 * Mobile: one row above the panes (Format · Repair · More). Share,
 * Sort keys and Minify are in the More sheet.
 */
export function MobileToolbar({ state, report, onOpenMore }: { state: JsonFormatterState; report: ProblemReport | null; onOpenMore: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-border-subtle bg-toolbar p-2.5">
      <div className="min-w-0 flex-1">
        <TransformControls state={state} isMobile report={report} />
      </div>
      <IconSquare label="More actions" onClick={onOpenMore}>
        <MoreHorizontal size={16} aria-hidden />
      </IconSquare>
    </div>
  );
}

interface OutputActionsProps {
  state: JsonFormatterState;
  onShare: () => void;
  sharing: boolean;
  onToggleSearch: () => void;
  onOpenSchema: () => void;
  schemaActive: boolean;
  /** Result of the schema check; undefined when no schema has been entered. */
  schemaResult: SchemaCheckResult | null | undefined;
}

/**
 * Items for the output pane's ⋯ menu: Find (fuzzy / JSONPath), Schema,
 * Share and Minify — used, but not every time, so they don't take a row.
 */
export function OutputMenuItems({ state, onShare, sharing, onToggleSearch, onOpenSchema }: OutputActionsProps) {
  const hasInput = state.input.trim().length > 0;
  const invalid = state.validation.status === "invalid";
  return (
    <>
      <DropdownMenuItem disabled={!hasInput} onClick={onToggleSearch}>
        <Search size={14} className="mr-2 text-text-faint" aria-hidden />
        Find keys &amp; values
        <span className="ml-auto pl-3 font-mono text-[10px] text-text-faint"><KeyCombo keys="⌘/" /></span>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onOpenSchema}>
        <FileCheck size={14} className="mr-2 text-text-faint" aria-hidden />
        Validate against a schema
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!hasInput || sharing} onClick={onShare}>
        <Share2 size={14} className="mr-2 text-text-faint" aria-hidden />
        {sharing ? "Sharing…" : "Share via link"}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!hasInput || invalid} onClick={state.minify}>
        <Minimize size={14} className="mr-2 text-text-faint" aria-hidden />
        Minify
        <span className="ml-auto pl-3 font-mono text-[10px] text-text-faint"><KeyCombo keys="⌘⇧M" /></span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}

/** Schema stays a visible button once a schema is entered, so its result shows. */
export function SchemaButton({ onOpenSchema, schemaActive, schemaResult }: Pick<OutputActionsProps, "onOpenSchema" | "schemaActive" | "schemaResult">) {
  if (schemaResult === undefined && !schemaActive) return null;
  return (
    <Tooltip content="Validate against a JSON Schema" side="bottom">
      <button type="button" onClick={onOpenSchema} aria-pressed={schemaActive} className={cn(ghostBtn, "px-2", schemaActive && "bg-white/6 text-text")}>
        <FileCheck size={14} aria-hidden />
        <span className="hidden @2xl:inline">Schema</span>
        <SchemaBadge result={schemaResult} />
      </button>
    </Tooltip>
  );
}

/** The conversions shown as tabs; the rest are in the ▾ menu after them. */
interface Target { target: ConvertTarget; slug: string; label: string; group: number }
const MAIN_TARGETS: Target[] = [
  { target: "typescript", slug: "json-to-typescript", label: "TypeScript", group: -1 },
  { target: "yaml", slug: "json-to-yaml", label: "YAML", group: -1 },
  { target: "csv", slug: "json-to-csv", label: "CSV", group: -1 },
];
const MORE_TARGETS: Target[] = [
  { target: "zod", slug: "json-to-zod", label: "Zod", group: 0 },
  { target: "schema", slug: "json-schema", label: "JSON Schema", group: 0 },
  { target: "go", slug: "json-to-go", label: "Go", group: 1 },
  { target: "python", slug: "json-to-python", label: "Python", group: 1 },
  { target: "rust", slug: "json-to-rust", label: "Rust", group: 1 },
  { target: "xml", slug: "json-to-xml", label: "XML", group: 2 },
];

// Header widths (px) at which TypeScript, YAML and CSV get their own tab;
// below that they're in the ▾ menu.
const TAB_MIN_WIDTH = [672, 768, 800];

/** How many of MAIN_TARGETS fit as tabs in the header around `el`. */
function useTabsThatFit(el: HTMLElement | null) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const header = el?.parentElement?.parentElement;
    if (!header) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setCount(TAB_MIN_WIDTH.filter((min) => w >= min).length);
    });
    ro.observe(header);
    return () => ro.disconnect();
  }, [el]);
  return count;
}

export const outputTabClass = (active: boolean) =>
  cn(
    "inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-3 text-[13px] font-semibold whitespace-nowrap transition-colors select-none disabled:cursor-not-allowed disabled:opacity-40",
    active ? "bg-white/[.07] text-text" : "text-text-tertiary enabled:hover:text-text",
  );

/**
 * Conversions as tabs after Code / Tree / Table / Path: the three most used
 * ones, then a ▾ menu with the rest. The tab of the current conversion is
 * the selected one; the ▾ shows its name when it's one from the menu.
 */
export function ConvertTabs({ state }: { state: JsonFormatterState }) {
  const hasInput = state.input.trim().length > 0;
  const disabled = !hasInput || state.validation.status === "invalid";
  const handoff = useHandoff(state);
  const current = state.conversionResult?.format ?? null;
  const [divider, setDivider] = useState<HTMLSpanElement | null>(null);
  const fit = useTabsThatFit(divider);
  const tabs = MAIN_TARGETS.slice(0, fit);
  const inMenu = [...MAIN_TARGETS.slice(fit), ...MORE_TARGETS];
  const fromMenu = inMenu.find((t) => t.target === current);
  return (
    <>
      <span ref={setDivider} aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border-subtle" />
      {tabs.map(({ target, label }) => (
        <button
          key={target}
          type="button"
          role="tab"
          aria-selected={current === target}
          disabled={disabled}
          title={`Convert to ${label}`}
          onClick={() => state.convert(target)}
          className={outputTabClass(current === target)}
        >
          {label}
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={fromMenu ? `${fromMenu.label}, more conversions` : "More conversions"}
            title="More conversions"
            className={cn(outputTabClass(Boolean(fromMenu)), "px-2")}
          >
            {fromMenu?.label}
            <ChevronDown size={14} strokeWidth={2.2} aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {inMenu.map((t, i) => (
            <span key={t.target} className="contents">
              {i > 0 && inMenu[i - 1].group !== t.group && <DropdownMenuSeparator />}
              <ConvertItem state={state} handoff={handoff} target={t.target} slug={t.slug} label={t.label} />
            </span>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

const ghostBtn =
  "inline-flex min-h-[34px] items-center gap-[7px] rounded-[9px] px-3 text-[13px] font-semibold text-text-tertiary transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:cursor-not-allowed disabled:opacity-40";

/** Live schema outcome on the Schema button (nothing until a schema is entered). */
function SchemaBadge({ result }: { result: SchemaCheckResult | null | undefined }) {
  if (result === undefined) return null;
  if (result === null) return <span className="size-1.5 animate-pulse rounded-full bg-text-faint" aria-label="checking" />;
  if (result.status === "valid")
    return <CircleCheck size={13} className="text-success" aria-label="matches the schema" />;
  if (result.status === "schema-error")
    return <span className="rounded-[5px] bg-error-bg px-1.5 text-[11px] text-error-text">schema error</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-[5px] bg-error-bg px-1.5 text-[11px] text-error-text">
      <CircleX size={11} aria-hidden />
      {result.total} issue{result.total === 1 ? "" : "s"}
    </span>
  );
}

function IconSquare({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-border text-text-tertiary disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * Menu row with two affordances: the row converts in place; the ↗ button
 * opens the dedicated tool with this input handed off (no re-paste).
 */
type Handoff = ReturnType<typeof useHandoff>;

function ConvertItem({ state, handoff, target, slug, label }: { state: JsonFormatterState; handoff: Handoff; target: ConvertTarget; slug: string; label: string }) {
  const openDedicated = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handoff.open(slug);
  };
  const busy = handoff.busySlug === slug;
  return (
    <DropdownMenuItem onClick={() => state.convert(target)} className="group flex items-center justify-between gap-2 pr-1">
      <span>{label}</span>
      <button
        type="button"
        onClick={openDedicated}
        aria-label={`Open the ${label} tool with this input`}
        aria-busy={handoff.pendingSlug === slug || undefined}
        title={busy ? "Preparing the input…" : `Open the ${label} tool with this input`}
        className="inline-flex size-6 items-center justify-center rounded text-text-faint transition-colors hover:bg-surface-soft hover:text-text"
      >
        <ExternalLink size={12} aria-hidden className={busy ? "animate-pulse" : undefined} />
      </button>
    </DropdownMenuItem>
  );
}
