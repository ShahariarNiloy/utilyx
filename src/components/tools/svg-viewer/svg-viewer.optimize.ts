/**
 * SVGO in the browser. The ~300 KB library is imported on the first
 * optimize, not with the tool. Pure apart from the dynamic import.
 */

import type { Config, optimize as Optimize } from "svgo/browser";

export interface OptimizeOptions {
  /** Decimal places kept in numbers and path data. */
  precision: number;
  /** Run the plugins again until the output stops shrinking. */
  multipass: boolean;
  /** Drop width / height and keep the viewBox, so the SVG scales to its box. */
  removeDimensions: boolean;
  /** Keep <title> and <desc> (screen readers use them). */
  keepTitle: boolean;
}

export const DEFAULT_OPTIMIZE: OptimizeOptions = { precision: 3, multipass: true, removeDimensions: false, keepTitle: true };

let svgo: Promise<{ optimize: typeof Optimize }> | null = null;
const loadSvgo = () => (svgo ??= import("svgo/browser"));

/** Optimized SVG text. Throws with SVGO's message when the input doesn't parse. */
export async function optimizeSvg(svg: string, o: OptimizeOptions): Promise<string> {
  const { optimize } = await loadSvgo();
  const plugins: NonNullable<Config["plugins"]> = [
    {
      name: "preset-default",
      params: {
        overrides: {
          cleanupNumericValues: { floatPrecision: o.precision },
          convertPathData: { floatPrecision: o.precision },
          convertTransform: { floatPrecision: o.precision },
          ...(o.keepTitle ? { removeDesc: false } : {}),
        },
      },
    },
  ];
  if (!o.keepTitle) plugins.push("removeTitle");
  if (o.removeDimensions) plugins.push("removeDimensions");
  return optimize(svg, { multipass: o.multipass, plugins }).data;
}
