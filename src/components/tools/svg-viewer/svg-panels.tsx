"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { byteLength, formatBytes, savings, withSize, type SvgInfo, type UriSnippet } from "./svg-viewer.lib";
import type { ReactOptions, ReactResult, ReactTarget } from "./svg-viewer.react";
import type { OptimizeOptions } from "./svg-viewer.optimize";
import { FloatToggle, SvgPreview } from "./svg-preview";
import { CodeOut, MiniField, MiniSeg, MiniSwitch, OptionsBar } from "./svg-parts";
import { useSvgSrc } from "./use-svg-viewer";

/** A message in place of a tab's body. */
export function PaneMessage({ text }: { text: string }) {
  return <p className="m-0 px-4 py-3.5 text-[13px] text-text-faint">{text}</p>;
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div role="alert" className="m-3 rounded-[10px] border border-error-border bg-error-bg px-3.5 py-3 text-[13px] text-error-text">
      {text}
    </div>
  );
}

/** "−34%" in green when smaller; "+12%" in amber with a warning icon when larger. */
export function SavingsBadge({ before, after }: { before: number; after: number }) {
  const s = savings(before, after);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
        s.pct > 0 && "bg-warning/15 text-warning",
        s.pct < 0 && "bg-success/15 text-success-text",
        s.pct === 0 && "bg-white/6 text-text-muted",
      )}
    >
      {s.pct > 0 && <TriangleAlert size={12} aria-hidden />}
      {s.label}
    </span>
  );
}

// ── Optimize ───────────────────────────────────────────────────────────

const PRECISIONS = [
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5"],
] as const;
type Precision = (typeof PRECISIONS)[number][0];
const OPT_VIEWS = [
  ["code", "Code"],
  ["preview", "Preview"],
] as const;
const AB = [
  ["optimized", "Optimized"],
  ["original", "Original"],
] as const;

export function OptimizePanel({
  svg,
  info,
  output,
  error,
  pending,
  opts,
  setOpts,
  onApply,
}: {
  svg: string;
  info: SvgInfo;
  output: string | null;
  error: string | null;
  pending: boolean;
  opts: OptimizeOptions;
  setOpts: (o: OptimizeOptions) => void;
  onApply: (svg: string) => void;
}) {
  const [view, setView] = useState<"code" | "preview">("code");
  const [ab, setAb] = useState<"optimized" | "original">("optimized");
  const optimizedSrc = useSvgSrc(output);
  const originalSrc = useSvgSrc(svg);
  const after = output ? byteLength(output) : 0;
  const set = <K extends keyof OptimizeOptions>(k: K, v: OptimizeOptions[K]) => setOpts({ ...opts, [k]: v });

  return (
    <>
      <OptionsBar>
        <MiniSeg<Precision> label="Decimals" value={String(opts.precision) as Precision} options={PRECISIONS} onChange={(v) => set("precision", Number(v))} />
        <MiniSwitch label="Multipass" checked={opts.multipass} onChange={(v) => set("multipass", v)} hint="Run the optimizations again until the file stops shrinking" />
        <MiniSwitch label="Remove width/height" checked={opts.removeDimensions} onChange={(v) => set("removeDimensions", v)} hint="Keep only the viewBox, so the SVG scales to its container" />
        <MiniSwitch label="Keep title" checked={opts.keepTitle} onChange={(v) => set("keepTitle", v)} hint="<title> and <desc> are read by screen readers" />
      </OptionsBar>
      <OptionsBar>
        {output ? (
          <span className="inline-flex items-center gap-2 text-[13px]">
            <span className="font-mono text-text-muted tabular-nums">
              {formatBytes(info.bytes)} → <span className="text-text">{formatBytes(after)}</span>
            </span>
            <SavingsBadge before={info.bytes} after={after} />
            {after > info.bytes && <span className="text-xs text-text-muted">Larger than the original; keep the original.</span>}
          </span>
        ) : (
          <span className="text-[13px] text-text-faint">{error ? "Couldn't optimize" : "Optimizing…"}</span>
        )}
        <span className="grow" />
        <MiniSeg label="Show" showLabel={false} value={view} options={OPT_VIEWS} onChange={setView} />
        <button
          type="button"
          disabled={!output || after >= info.bytes}
          onClick={() => output && onApply(output)}
          className="btn-action inline-flex h-8 items-center rounded-lg px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
        >
          Apply to SVG
        </button>
      </OptionsBar>
      {error && <ErrorBox text={error} />}
      {view === "code" && <CodeOut code={output ?? ""} language="xml" label="Optimized SVG" emptyText={pending ? "Optimizing…" : "The optimized SVG will appear here."} />}
      {view === "preview" &&
        (optimizedSrc && originalSrc ? (
          <SvgPreview
            src={ab === "optimized" ? optimizedSrc : originalSrc}
            width={info.width}
            height={info.height}
            alt={ab === "optimized" ? "Optimized SVG" : "Original SVG"}
            overlay={<FloatToggle label="Compare" value={ab} options={AB} onChange={setAb} />}
          />
        ) : (
          <PaneMessage text="Optimizing…" />
        ))}
    </>
  );
}

// ── PNG ────────────────────────────────────────────────────────────────

const SCALES = [
  ["1", "1×"],
  ["2", "2×"],
  ["3", "3×"],
  ["4", "4×"],
  ["custom", "Custom"],
] as const;
type Scale = (typeof SCALES)[number][0];
const BGS = [
  ["transparent", "None"],
  ["#ffffff", "White"],
  ["#000000", "Black"],
] as const;
type Bg = (typeof BGS)[number][0];

/** Chrome and Firefox refuse canvases much past this. */
const MAX_SIDE = 8192;

export interface PngResult {
  url: string;
  blob: Blob;
  width: number;
  height: number;
  bg: string;
}

/** PNG export: the settings bar, then the PNG itself in the preview. */
export function PngPanel({ svg, info, onResult }: { svg: string; info: SvgInfo; onResult: (r: PngResult | null) => void }) {
  const [scale, setScale] = useState<Scale>("2");
  const [customWidth, setCustomWidth] = useState(String(Math.round(info.width * 2)));
  const [bg, setBg] = useState<Bg>("transparent");
  const [png, setPng] = useState<PngResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const factor = scale === "custom" ? (Number(customWidth) || 0) / info.width : Number(scale);
  const width = Math.round(info.width * factor);
  const height = Math.round(info.height * factor);
  const tooBig = width > MAX_SIDE || height > MAX_SIDE;
  const valid = width >= 1 && height >= 1 && !tooBig;

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    let made: string | null = null;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setError("This browser couldn't make a canvas that size.");
        return;
      }
      if (bg !== "transparent") {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (!alive) return;
        if (!blob) {
          setError("This browser couldn't make a PNG that size.");
          return;
        }
        made = URL.createObjectURL(blob);
        setError(null);
        setPng({ url: made, blob, width, height, bg });
      }, "image/png");
    };
    img.onerror = () => alive && setError("The browser couldn't draw this SVG.");
    // An explicit size: Firefox won't draw an SVG without one, and the PNG comes out exact.
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withSize(svg, width, height))}`;
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [svg, width, height, bg, valid]);

  // Only a PNG for the current settings (an older one's URL is already revoked).
  const current = valid && png && png.width === width && png.height === height && png.bg === bg ? png : null;
  useEffect(() => {
    onResult(current);
  }, [current, onResult]);

  return (
    <>
      <OptionsBar>
        <MiniSeg<Scale> label="Scale" value={scale} options={SCALES} onChange={setScale} />
        {scale === "custom" && <MiniField label="Width" value={customWidth} onChange={(v) => setCustomWidth(v.replace(/\D/g, ""))} inputMode="numeric" maxLength={5} suffix="px" />}
        <MiniSeg<Bg> label="Background" value={bg} options={BGS} onChange={setBg} />
        <span className="grow" />
        <span className="font-mono text-xs text-text-muted tabular-nums">
          {width} × {height}
          {current ? ` · ${formatBytes(current.blob.size)}` : ""}
        </span>
        <a
          href={current?.url}
          download={current ? `image-${width}x${height}.png` : undefined}
          aria-disabled={!current}
          onClick={(e) => !current && e.preventDefault()}
          className={cn("btn-action inline-flex h-8 items-center rounded-lg px-3 text-xs font-bold", !current && "pointer-events-none opacity-50")}
        >
          Download PNG
        </a>
      </OptionsBar>
      {tooBig && <PaneMessage text={`That's over ${MAX_SIDE} px a side, more than browsers can draw. Pick a smaller size.`} />}
      {!tooBig && !valid && <PaneMessage text="Enter a width in pixels." />}
      {error && <ErrorBox text={error} />}
      {current && <SvgPreview src={current.url} width={current.width} height={current.height} alt="PNG preview" />}
    </>
  );
}

// ── Data URI ───────────────────────────────────────────────────────────

export function UriPanel({ snippets }: { snippets: UriSnippet[] }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto p-3">
      {snippets.map((s) => (
        <UriRow key={s.id} snippet={s} />
      ))}
    </div>
  );
}

function UriRow({ snippet }: { snippet: UriSnippet }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  };
  return (
    <section aria-label={snippet.label} className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-surface p-3">
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold text-text">{snippet.label}</span>
        <span className="font-mono text-xs text-text-faint">{formatBytes(byteLength(snippet.code))}</span>
        <span className="grow" />
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-text-key hover:border-border-strong"
        >
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <code className="block max-h-24 overflow-auto font-mono text-code leading-[1.6] break-all text-syntax-plain">{snippet.code}</code>
    </section>
  );
}

// ── React ──────────────────────────────────────────────────────────────

const TARGETS = [
  ["react", "React"],
  ["native", "React Native"],
  ["jsx", "JSX"],
] as const satisfies readonly (readonly [ReactTarget, string])[];

export function ReactPanel({ opts, setOpts, result }: { opts: ReactOptions; setOpts: (o: ReactOptions) => void; result: ReactResult | null }) {
  const set = <K extends keyof ReactOptions>(k: K, v: ReactOptions[K]) => setOpts({ ...opts, [k]: v });
  return (
    <>
      <OptionsBar>
        <MiniSeg<ReactTarget> label="Output" showLabel={false} value={opts.target} options={TARGETS} onChange={(v) => set("target", v)} />
        {opts.target !== "jsx" && <MiniField label="Name" value={opts.name} onChange={(v) => set("name", v)} width="w-28" maxLength={60} />}
        <MiniSwitch label="currentColor" checked={opts.currentColor} onChange={(v) => set("currentColor", v)} hint="Fills and strokes follow the CSS color instead of fixed colours" />
        <MiniSwitch label="Remove width/height" checked={opts.removeSize} onChange={(v) => set("removeSize", v)} hint="Size the icon with CSS or props instead" />
      </OptionsBar>
      {result && result.dropped.length > 0 && (
        <p className="m-0 border-b border-border-subtle bg-toolbar px-3 py-2 text-xs text-warning">
          react-native-svg has no {result.dropped.map((d) => `<${d}>`).join(", ")}, so {result.dropped.length === 1 ? "it was" : "they were"} left out.
        </p>
      )}
      <CodeOut code={result?.code ?? ""} language="typescript" label="React component" emptyText="The component will appear here." />
    </>
  );
}
