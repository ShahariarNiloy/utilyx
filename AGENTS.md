<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
# DevToolbox — agent guide

This file is for AI coding agents (Claude Code, Cursor, etc.). Humans should
start with `README.md`. The goal is to give you the smallest set of constraints
that keep new contributions feeling handcrafted instead of "AI-template-y".

## What this app is

DevToolbox is a developer-utility web app: format JSON, convert text cases,
encode/decode Base64, test regex, convert colors. The bar is **Linear / Vercel
/ Raycast polish** — typography, motion, micro-interactions all matter. Don't
ship something that looks like every other Next.js + shadcn site.

## Hard rules

1. **Tailwind v4, CSS-first config.** No `tailwind.config.js`. Tokens live in
   `@theme` inside `src/app/globals.css`. The site is **dark-only** (v2
   redesign): `<html data-theme="dark">` is fixed and there is no light theme
   or theme toggle — don't add `[data-theme="light"]` rules.
2. **Don't install shadcn/ui.** Primitives in `src/components/primitives/` wrap
   Radix directly with our own styling. Match that pattern; don't paste shadcn.
3. **TypeScript strict, no `any`, minimal `as` casts.** If you need a cast, ask
   whether you can change the type instead.
4. **Keep tool logic pure.** Anything in `src/components/tools/<slug>/*.lib.ts`
   should not import React or DOM globals beyond `TextEncoder`/`atob`. The
   `<Tool>.tsx` component is the only place state and effects live.
5. **`'use client'` only when you must.** Pages, layouts, and the app shell are
   RSC. Tools and stateful UI are client components.
6. **Cream is the action colour, clay is the one warm accent.** `--color-brand`
   (cream `#F6F2EA`, use the `.btn-action` class) is for primary buttons, focus
   rings and active indicators. Clay (`--color-clay-light` / `--color-accent`)
   is for small accents and glows — never a fill on large surfaces. Category
   tints (`--color-cat-*`, `.tint-*` cards) mark tool families. The source of
   truth for every value is the v2 "Colour palette" artboard of the redesign
   mockup; reusable surfaces (`.surface-glass`, `.surface-key`,
   `.surface-tint`) live in `globals.css`.
7. **Respect `prefers-reduced-motion`.** A global override exists; don't fight
   it with `!important`.
8. **Async params.** Next.js 16 page/layout `params` and `searchParams` are
   `Promise<>`. Always `await` them. Use `PageProps<'/path'>` when typing.

## Where things live

- `src/lib/tools-registry.ts` — every tool is registered here. The homepage,
  sidebar counts, command palette, and dynamic route all read from this list.
- `src/lib/tools/live.ts` — `LIVE_SLUGS`, the tools that are built. A
  registered tool not listed here renders the `ComingSoon` placeholder.
- `src/components/tool-loaders.tsx` — slug → `next/dynamic` loader, one code
  chunk per tool, so a tool page downloads only its own tool. Typed
  `Record<LiveSlug, …>`, so it must list exactly the slugs in `live.ts`. Never
  import tool components from a server component (that ships every tool to
  every page).
- `src/components/primitives/` — styled Radix wrappers. If a new tool needs a
  primitive that's not here yet, add it here, don't inline the Radix import in
  the tool component.
- `src/components/layout/tool-shell.tsx` — the per-tool shell. New tools should
  render inside `<ToolShell tool={tool}>`.
- `src/components/shared/key-icon.tsx` — the curated per-tool and per-category
  Lucide icons (`toolIcon`, `categoryIcon`, `iconForTool`) and `<KeyIcon>`,
  which sizes an icon to its keycap box. Add a new tool's icon to
  `TOOL_ICONS` (named import, so only used icons are bundled).
- `src/components/shared/tool-content.tsx` — `<ToolContent>` SEO block
  (intro + use cases + FAQ + related tools) rendered below each tool.
- `src/components/json-converter/` — shared converter shell + primitives
  used by every `json-to-*` tool.
- `src/lib/keyboard.ts` — `useShortcut()` for cross-platform meta-key shortcuts.

## Adding a new tool — checklist

1. Append a `Tool` entry to `src/lib/tools-registry.ts`.
2. Create `src/components/tools/<slug>/<slug>.lib.ts` — pure helpers (no React).
3. Create `src/components/tools/<slug>/<slug>.tsx` — `"use client"`,
   takes `{ tool }: { tool: Tool }`, wraps in `<ToolShell>`.
4. Create `src/components/tools/<slug>/index.ts` — `export { … } from "./<slug>";`
5. Add the slug to `LIVE_SLUGS` in `src/lib/tools/live.ts` and a loader to
   `LOADERS` in `src/components/tool-loaders.tsx`.
6. (Optional but recommended) Add a `content.tsx` exporting `seoData` so the
   tool's FAQ + use cases appear under the editor and feed JSON-LD.

`generateStaticParams` picks up the slug from the registry; no route file edits
needed. Give the tool an icon in `TOOL_ICONS` (`shared/key-icon.tsx`); without
one it falls back to its category's icon.

## Style conventions worth keeping

- Card paddings tend to be `p-3` to `p-4`; section gutters `gap-4`. Don't drift
  to bigger radii than `rounded-xl` (`12px`) on cards or `rounded-lg` (`8px`)
  on inputs.
- Type: Fredoka for every h1/h2/h3 and the "utilyx" wordmark (`.wm`), Noto
  Sans for everything else, JetBrains Mono for code. Heading weight (600) and
  tracking (-0.01em) are enforced by an unlayered rule in `globals.css` —
  don't fight it with `font-bold` / `tracking-*` on headings; set size and
  colour only. Card titles that aren't headings stay Noto Sans.
- Code panels use `font-mono text-code leading-[1.65]`. All code text
  (editors, outputs, snippets) uses `text-code`: 14px with a mouse on a wide
  screen, 16px on touch screens, where smaller text in a field makes iOS zoom
  (`--code-size` in `globals.css`). Never hard-code a code size, and never go
  below `text-code`. Small mono is for labels only.
- Toast: always go through `sonner` (`import { toast } from "sonner"`).

## Things to avoid

- Don't introduce `tailwind.config.js`. v4 doesn't need one.
- Don't add `<head>` / `<meta>` directly — use `export const metadata` or
  `generateMetadata` per page.
- Don't reach for `useEffect` for things derivable in render.
- Don't add a feature flag or environment variable for tool-level concerns.
  Tools are static-renderable client components.
- Don't break the registry-driven flow by hard-coding tools in two places.
- Don't `import * as` from `lucide-react` (it bundles all ~1,600 icons); use
  named imports or `toolIcon` / `iconForTool` from `shared/key-icon.tsx`.
- Keep heavy libraries (code generators, js-yaml, Ajv, CodeMirror…) out of a
  tool's first load: `import()` them when the feature is first used.

## UX principles (no-compromise)

These are load-bearing rules that override "ship it" instincts. Apply them
when designing any new tool surface, and don't quietly downgrade an
existing surface to violate them.

### 1. Visualization must *reveal*, not just *label*

If the UI compares two things (before/after, source/result, input/output),
the user has to actually be able to *see* the difference. Two thumbnails
side-by-side with text labels and a size badge is not a comparison — it's
two pictures with captions. For high-quality image compression, those
thumbnails will look identical and the user will conclude the tool did
nothing.

Acceptable patterns:
- **Drag-to-reveal slider** — single canvas with a draggable divider
  (Squoosh model). Differences pop the moment the divider crosses an
  edge or banded region. See `CompareCanvas` in
  `src/components/tools/image-compressor/components/FileDetail/CompareCanvas.tsx`
  for the reference implementation.
- **Click-to-zoom** — fit-to-panel rendering hides pixel-level detail.
  Always pair comparisons with a way to view at 1:1 with pan support.
- **A/B toggle** — one panel, click to swap. The eye latches onto whatever
  shifts between frames. Lo-fi but extremely effective.
- **Honest stats-forward** — when there is no visible difference (Max
  mode, lossless), don't pretend. Show one preview + the metrics
  ("Same to the eye, 31% smaller") and skip the comparison entirely.

Unacceptable:
- Two static thumbnails labeled `BEFORE` / `AFTER` with no interaction.
- "Comparison" UI where the only signal of difference is the file size.

### 2. Affordances must use *verbs*, not just icons

A row with a chevron icon doesn't tell users they can click to do
something. Label expand/disclosure triggers with a verb that names the
outcome: `Edit & Preview`, `Compare`, `Show details`. The icon is the
visual anchor; the verb is the invitation.

### 3. Honest metrics, even when they're bad

If a tool *can* produce a worse result (output larger than input, quality
target unreachable), surface that honestly — not as "0%" or a silent
fallback. The user trusts a tool that admits its limits more than one
that hides them. See `SavingsBadge` for the reference: `−71%` in success
green when smaller, `+12%` in warning with an icon when larger.

### 4. Color preservation over file size

Users tolerate quality loss but not color shifts. If a pipeline could
change perceived color (ICC profile stripping, aggressive palette
quantization, lossy chroma conversion), either preserve the source
profile through to output or warn the user explicitly. Never silently
shift colors to win on size. See `image-compressor.icc.ts` for the
ICC pass-through pattern.

### 5. Trust signals are first-class UI

For tools that touch user data, the privacy guarantee ("nothing leaves
your browser") is part of the *headline*, not a footnote. Give it visual
weight near the page title with a clear icon + verb statement
(`Stays on your device`), not a small monochrome pill in the corner.

<!-- ASTRYX:START -->
Astryx v0.7.23 · 90+ components
CLI: run every command as `pnpm dlx @astryxdesign/cli@0.7.23 <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then Tailwind utilities backed by tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded/arbitrary value (bg-[#fff], p-[13px]) with the component or a token-backed utility.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
