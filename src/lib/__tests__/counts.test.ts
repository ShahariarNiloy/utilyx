/**
 * Tool and category counts: every list and count a reader sees agrees.
 * Run: npx tsx src/lib/__tests__/counts.test.ts
 */

/* eslint-disable no-console */

import {
  DISTINCT_LIVE_TOOL_COUNT,
  IMPLEMENTED_TOOL_SLUGS,
  LIVE_CATEGORIES,
  LIVE_CATEGORY_COUNT,
} from "../implemented-tools";
import { TOOLS } from "../tools/data";
import { DIRECTORY } from "../../components/home/landing-v3.data";
import { JSON_SECTION, LIVE, OTHER_SECTIONS } from "../../components/tools-catalogue/catalogue-data";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, hint?: string) {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}`);
    if (hint) console.error(`      ${hint}`);
  }
}

const liveTools = TOOLS.filter((t) => t.showcase && IMPLEMENTED_TOOL_SLUGS.has(t.slug));

check("the tool count is the live showcase tools", DISTINCT_LIVE_TOOL_COUNT === liveTools.length);
check("the category count is the categories of live tools", LIVE_CATEGORY_COUNT === new Set(liveTools.map((t) => t.category)).size);
check("every live category has a live tool", LIVE_CATEGORIES.every((c) => liveTools.some((t) => t.category === c)));

const homeTools = DIRECTORY.reduce((n, g) => n + g.tools.length, 0);
check("home directory: same tools", homeTools === DISTINCT_LIVE_TOOL_COUNT, `${homeTools} vs ${DISTINCT_LIVE_TOOL_COUNT}`);
check("home directory: same categories", DIRECTORY.length === LIVE_CATEGORY_COUNT, `${DIRECTORY.length} vs ${LIVE_CATEGORY_COUNT}`);

const sections = [JSON_SECTION, ...OTHER_SECTIONS];
const catalogueLive = sections.reduce((n, s) => n + s.rows.filter((r) => r.live).length, 0);
check("/tools: same count", LIVE === DISTINCT_LIVE_TOOL_COUNT);
check("/tools: same tools in its sections", catalogueLive === DISTINCT_LIVE_TOOL_COUNT, `${catalogueLive} vs ${DISTINCT_LIVE_TOOL_COUNT}`);
check("/tools: same categories", sections.length === LIVE_CATEGORY_COUNT, `${sections.length} vs ${LIVE_CATEGORY_COUNT}`);

console.log(`\n${pass + fail} checks, ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
