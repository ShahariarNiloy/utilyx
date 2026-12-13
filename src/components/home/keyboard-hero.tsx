"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { cn } from "@/lib/cn";
import { KeyIcon, toolIcon } from "@/components/shared/key-icon";
import { QuadMark } from "@/components/layout/brand/brand-mark";
// Types only: the data module reads the whole registry, so the page passes the keys in.
import type { KeyTool } from "./landing-v3.data";

const ROWS = 4;
const COLS = 11;
/** Each row's sideways offset, like a real keyboard's stagger. */
const ROW_OFFSET = ["ml-0", "ml-6", "ml-12", "ml-3"];
/** Idle demo: the lit key moves on this often until someone touches a key. */
const DEMO_MS = 4500;
/** …starting this long after load, once the entrance has finished. */
const DEMO_START_MS = 3000;
/** The bottom-right key opens the tools page. */
const ALL_TOOLS_SLOT = `slot-${ROWS * COLS - 1}`;

function KeyGlyph({ tool, size }: { tool: KeyTool; size: number }) {
  return <KeyIcon icon={toolIcon(tool.slug)} box={size * 2} />;
}

/** One lit key: a link that opens its tool; hover or focus lights it. */
function ToolKey({ tool, lit, onLight, compact }: { tool: KeyTool; lit: boolean; onLight: () => void; compact?: boolean }) {
  return (
    <Link
      href={`/tools/${tool.slug}`}
      aria-label={tool.name}
      onMouseEnter={onLight}
      onFocus={onLight}
      className={cn(
        // The lit look moves slowly from key to key; a click still presses fast.
        "surface-key relative isolate flex flex-col justify-between rounded-2xl border text-left transition-[transform,color,border-color,box-shadow] duration-700 ease-[cubic-bezier(0.45,0,0.25,1)] active:duration-100",
        compact ? "h-16 p-1.5" : "h-24 p-3",
        lit
          ? "translate-y-1.5 border-[#e3b48a] text-on-brand shadow-[0_3px_0_#6e4a2a]"
          : "text-text-key shadow-[0_10px_0_#060605] hover:text-text active:translate-y-1.5 active:shadow-[0_3px_0_#060605]",
      )}
    >
      {/* The clay fill is a layer that fades: the keycap's gradient background can't. */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-0 -z-10 rounded-[inherit] bg-accent transition-opacity duration-700 ease-[cubic-bezier(0.45,0,0.25,1)]",
          lit ? "opacity-100" : "opacity-0",
        )}
      />
      <KeyGlyph tool={tool} size={compact ? 18 : 26} />
      <span className={cn("leading-tight font-medium", compact ? "text-[11px]" : "text-sm")}>{tool.label}</span>
    </Link>
  );
}

/** The bottom-right key: every tool, on the tools page. */
function AllToolsKey({ toolCount, compact }: { toolCount: number; compact?: boolean }) {
  return (
    <Link
      href="/tools"
      aria-label={`All ${toolCount} tools`}
      className={cn(
        "surface-key flex flex-col justify-between rounded-2xl border text-left text-text shadow-[0_10px_0_#060605] transition-[transform,border-color,box-shadow] duration-150 ease-out hover:border-border-strong active:translate-y-1.5 active:shadow-[0_3px_0_#060605]",
        compact ? "h-16 p-1.5" : "h-24 p-3",
      )}
    >
      <LayoutGrid aria-hidden="true" size={compact ? 18 : 26} strokeWidth={compact ? 2 : 1.75} className="text-clay-light" />
      <span className={cn("leading-tight font-semibold", compact ? "text-[11px]" : "text-sm")}>All tools</span>
    </Link>
  );
}

/**
 * The big "utilyx" behind the keyboard: a fade from cream to dark, with the
 * Quad mark as the dot of the i. Pass the size and `leading-none` together
 * in className (tailwind-merge drops a line height set before a font size).
 * The bottom padding gives the y's tail room: a clipped-text fade only
 * paints inside the box.
 */
function Wordmark({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pb-[0.3em] text-center font-display font-semibold tracking-[-0.03em] whitespace-nowrap select-none bg-[linear-gradient(180deg,#f6f2ea_24%,#4a453d_60%)] bg-clip-text text-transparent",
        className,
      )}
    >
      {/* A dotless ı, with the Quad mark where its dot would be. The two share one grid cell rather
          than using position:relative: Safari leaves out the text of a positioned child of a
          background-clip:text element, which made the ı vanish on iPhones. */}
      ut
      <span className="inline-grid justify-items-center">
        <span className="[grid-area:1/1]">ı</span>
        <QuadMark size={64} className="[grid-area:1/1] mt-[0.08em] size-[0.22em] self-start" />
      </span>
      lyx
    </div>
  );
}

/** The case's front face, upright under the key deck, with the headline printed on it. */
function FrontFace({ compact }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 border border-t-0 border-border bg-[linear-gradient(180deg,#1c1c1a,#0e0e0d)] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_24px_40px_-12px_rgba(0,0,0,0.8)]",
        compact ? "h-10 rounded-b-[14px] px-4 sm:px-6" : "h-11 rounded-b-[16px] px-10",
      )}
    >
      <span aria-hidden="true" className={cn("display leading-none whitespace-nowrap text-text", compact ? "text-[15px] sm:text-lg" : "text-xl")}>
        Fast and secure <span className="text-text-faint">utility tools</span>
      </span>
      <span aria-hidden="true" className={cn("text-xs text-text-muted", compact && "max-sm:hidden")}>
        JSON, PDFs, images and more. Free forever.
      </span>
    </div>
  );
}

/**
 * The hero: a keyboard whose lit keys are tools. Pressing a key opens its
 * tool; hovering or focusing one shows its name in the bar below. Desktop
 * gets the tilted 4 × 11 board, smaller screens a flat 5 × 4 grid.
 */
export function KeyboardHero({ keys, slots, toolCount }: { keys: readonly KeyTool[]; slots: readonly number[]; toolCount: number }) {
  const [lit, setLit] = useState(keys[0]);
  const section = useRef<HTMLElement>(null);
  const touched = useRef(false);
  // Screen readers hear the bar only once a person picks a key, not the demo.
  const [announce, setAnnounce] = useState(false);
  // A person chose a key: stop the demo for good.
  const choose = (tool: KeyTool) => {
    touched.current = true;
    setAnnounce(true);
    setLit(tool);
  };

  // Idle demo: until someone hovers, focuses or taps a key, the lit key moves to
  // another tool now and then, so the bar shows what the keys open. Paused while
  // the hero is off screen or the tab is hidden; off for reduced motion.
  useEffect(() => {
    const host = section.current;
    if (!host || keys.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Phones show the first 19 keys, so the demo stays among those there.
    const pool = matchMedia("(min-width: 640px)").matches ? keys : keys.slice(0, 19);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(host);
    const stop = () => (touched.current = true);
    host.addEventListener("pointerdown", stop, { once: true });
    let id = 0;
    const step = () => {
      if (touched.current) return window.clearInterval(id);
      if (!visible || document.hidden) return;
      setLit((cur) => {
        let next = cur;
        while (next === cur) next = pool[Math.floor(Math.random() * pool.length)];
        return next;
      });
    };
    const start = window.setTimeout(() => {
      step();
      id = window.setInterval(step, DEMO_MS);
    }, DEMO_START_MS);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
      io.disconnect();
      host.removeEventListener("pointerdown", stop);
    };
  }, [keys]);

  // Each cell has a stable id: a slot number, holding a tool or a blank key.
  const rows: { id: string; cells: { id: string; tool: KeyTool | null }[] }[] = [];
  for (let r = 0; r < ROWS; r++) {
    const cells = [];
    for (let c = 0; c < COLS; c++) {
      const slot = r * COLS + c;
      const t = slots.indexOf(slot);
      cells.push({ id: `slot-${slot}`, tool: t < 0 ? null : keys[t] });
    }
    rows.push({ id: `row-${r}`, cells });
  }

  return (
    <section ref={section} aria-labelledby="hero-title" className="relative flex flex-col overflow-hidden lg:min-h-[760px] lg:max-[1399px]:min-h-[700px] lg:max-[1279px]:min-h-[640px]">
      {/* Every layout prints the headline on the keyboard's front face; this copy is for search and screen readers. */}
      <div className="sr-only">
        <h1 id="hero-title" className="m-0 max-w-[620px] font-sans text-[clamp(24px,2.4vw,32px)] leading-[1.15] text-text">
          Fast and secure <span className="text-text-faint">utility tools</span>
        </h1>
        <p className="m-0 mt-2 max-w-[480px] text-xs text-text-muted">
          JSON, PDFs, images and more. Free forever.
        </p>
      </div>

      {/* The wordmark sits behind the keyboard as a quiet backdrop. Its top follows
          the font size (24vw, capped at 360px) so the letters always meet the board's
          top edge; the board shrinks below 1400px, hence the per-width offsets. */}
      <Wordmark className="wordmark-rise pointer-events-none absolute inset-x-0 top-[max(70px,calc(382px-20.8vw))] z-[1] max-[1399px]:top-[calc(350px-20.8vw)] max-[1279px]:top-[calc(342px-20.8vw)] text-[clamp(96px,24vw,360px)] leading-none max-lg:hidden" />

      {/* Desktop: tilted board */}
      {/* The whole keyboard (deck, keys, front face) comes in as one piece; the wordmark then rises out of it. */}
      <div className="hero-rise relative z-[2] mt-auto hidden justify-center pb-6 lg:flex">
        {/* A slab: the tilted key deck, and below it the case's front face, upright and facing you. */}
        <div className="flex origin-bottom flex-col max-[1399px]:scale-[0.9] max-[1279px]:scale-[0.72]">
        <div className="origin-bottom [transform:perspective(1200px)_rotateX(48deg)]">
          <div className="flex flex-col gap-3.5 rounded-t-[28px] rounded-b-none border border-border bg-surface p-[18px] pr-16">
            {rows.map((row, r) => (
              <div key={row.id} className={cn("grid grid-cols-[repeat(11,96px)] gap-3.5", ROW_OFFSET[r])}>
                {row.cells.map(({ id, tool }) => {
                  if (tool) return <ToolKey key={tool.slug} tool={tool} lit={lit.slug === tool.slug} onLight={() => choose(tool)} />;
                  if (id === ALL_TOOLS_SLOT) return <AllToolsKey key={id} toolCount={toolCount} />;
                  return <span key={id} aria-hidden="true" className="surface-key-ghost h-24 rounded-2xl shadow-[0_10px_0_#060605]" />;
                })}
              </div>
            ))}
          </div>
        </div>
        <FrontFace />
        </div>
      </div>

      {/* Phones and tablets: the same scene, smaller — a flatter deck with fewer keys */}
      <div className="relative mx-auto w-full max-w-[1200px] px-4 pt-10 pb-10 sm:px-6 lg:hidden">
        <Wordmark className="hero-rise [--hero-rise:24px] relative z-[1] -mb-[0.62em] text-[clamp(88px,27vw,240px)] leading-none" />
        <div className="hero-rise relative z-[2] [animation-delay:150ms] [perspective:900px]">
          <div className="origin-bottom rounded-t-[20px] border border-border bg-surface p-2.5 [transform:rotateX(18deg)] sm:p-3">
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-7 sm:gap-3">
              {keys.slice(0, 27).map((tool, i) => (
                <span key={tool.slug} className={i >= 19 ? "contents max-sm:hidden" : "contents"}>
                  <ToolKey tool={tool} lit={lit.slug === tool.slug} onLight={() => choose(tool)} compact />
                </span>
              ))}
              <AllToolsKey toolCount={toolCount} compact />
            </div>
          </div>
          <FrontFace compact />
        </div>
      </div>

      <div className="relative z-[3] border-t border-border-subtle bg-bg">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-6 py-4">
          <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-live={announce ? "polite" : "off"}>
            <span className="text-sm text-text-faint">This key opens</span>
            <span key={lit.slug} className="animate-in-fade font-display text-xl text-text">
              {lit.name}
            </span>
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={`/tools/${lit.slug}`} className="btn-action inline-flex min-h-11 items-center rounded-[10px] px-4 text-sm font-semibold">
              Open {lit.name}
            </Link>
            <Link
              href="/tools"
              className="inline-flex min-h-11 items-center rounded-[10px] border border-border-strong px-4 text-sm font-semibold text-text transition-colors hover:bg-surface-soft"
            >
              Browse all {toolCount} tools
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
