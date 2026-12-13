"use client";

import React, { memo, useMemo, useRef, useState } from "react";

const EMPTY_LINES: readonly number[] = [];
import { Globe, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/cn";
import { Tooltip } from "@/components/primitives/tooltip";
import { LazyJsonEditor } from "../views/json-editor-lazy";
import type { JsonFormatterState } from "../use-json-formatter";
import { keyLabel, useIsMac } from "@/lib/keyboard";

interface InputPanelProps {
  state: JsonFormatterState;
  onLoadFile: (file: File) => void;
  onOpenFetchUrl: () => void;
  /** Problems found by the repair dry run (window banner); 0 if unknown. */
  problemCount: number;
  /** Lines with problems (gutter marks them). */
  problemLines?: readonly number[];
  /** Mobile hides the header — pane tabs and the bottom bar replace it. */
  isMobile?: boolean;
  /** Lets the parent (mobile "Upload") open this pane's file picker. */
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  /** Format / Sort / Repair, at the start of the header (desktop). */
  actions?: React.ReactNode;
}

function InputPanelImpl({ state, onLoadFile, onOpenFetchUrl, problemLines, isMobile = false, fileInputRef, actions }: InputPanelProps) {
  const mac = useIsMac();
  const [isDragOver, setIsDragOver] = useState(false);
  const ownFileRef = useRef<HTMLInputElement>(null);
  const fileRef = fileInputRef ?? ownFileRef;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };
  const handleDragLeave = () => setIsDragOver(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) onLoadFile(file);
  };

  const v = state.validation;
  const errorLine = v.status === "invalid" ? v.line : undefined;
  // Stable array identity so the editor only re-marks the gutter when lines change.
  let errorKey = errorLine ? String(errorLine) : "";
  if (problemLines?.length) errorKey = problemLines.join(",");
  const editorErrorLines = useMemo(() => (errorKey ? errorKey.split(",").map(Number) : EMPTY_LINES), [errorKey]);

  return (
    <div
      className={cn(
        "relative flex h-full flex-col overflow-hidden bg-canvas",
        isDragOver && "ring-2 ring-inset ring-brand/50",
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".json,.txt,.csv"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) { onLoadFile(file); e.target.value = ""; }
        }}
      />

      {/* Header (desktop / tablet). Mobile uses pane tabs + a bottom bar. */}
      {!isMobile && (
        // One row: the transforms, then this pane's own icons. Validity is
        // in the status bar (and the error banner), so it isn't repeated.
        // A size container, so the transforms shorten as the pane narrows.
        <div role="toolbar" aria-label="Input" className="@container flex min-h-[46px] shrink-0 items-center gap-1 border-b border-border-subtle bg-toolbar pr-1.5 pl-2">
          <div className="min-w-0 flex-1 overflow-hidden">{actions}</div>
          <PaneIcon label="Upload file" onClick={() => fileRef.current?.click()}>
            <Upload size={15} />
          </PaneIcon>
          <PaneIcon label="Load from URL" onClick={onOpenFetchUrl}>
            <Globe size={15} />
          </PaneIcon>
          <PaneIcon label="Clear input" onClick={state.clear} disabled={!state.input}>
            <Trash2 size={15} />
          </PaneIcon>
        </div>
      )}

      {/* Editor */}
      <div className="flex-1 overflow-hidden">
        <LazyJsonEditor
          placeholder={`Paste JSON here, or press ${keyLabel("⌘V", mac)} anywhere…`}
          errorLines={editorErrorLines}
          value={state.input}
          onChange={state.setInput}
          indent={state.indent}
          wrap={state.wrapText}
          onCursorChange={state.setInputCursor}
          onPasteFormatted={state.formatFrom}
          formatPaste={state.formatPaste}
        />
      </div>
    </div>
  );
}

// Memoized: a panel resize re-renders the ResizablePanel subtree every drag
// frame. Props are stable during a drag (parent isn't re-rendering), so this
// bails out and the multi-MB editor never re-renders mid-resize.
export const InputPanel = memo(InputPanelImpl);

function PaneIcon({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label} side="bottom">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className="flex size-[34px] items-center justify-center rounded-lg text-text-faint transition-colors enabled:hover:bg-white/6 enabled:hover:text-text disabled:opacity-40"
      >
        {children}
      </button>
    </Tooltip>
  );
}
