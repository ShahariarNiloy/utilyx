import { TOOLS } from "@/lib/tools-registry";
import { DISTINCT_LIVE_TOOL_COUNT, IMPLEMENTED_TOOL_SLUGS, LIVE_CATEGORY_COUNT } from "@/lib/implemented-tools";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * llms.txt — emerging convention for AI-agent-readable site descriptions.
 * One Markdown document at /llms.txt that summarises the site and lists
 * the live tools with one-line descriptions and canonical URLs. Easier
 * for an assistant to summarise than scraping HTML, and direct evidence
 * of our posture toward AI integrations.
 *
 * Spec: https://llmstxt.org/
 */
export const dynamic = "force-static";

export function GET(): Response {
  const live = TOOLS.filter((t) => IMPLEMENTED_TOOL_SLUGS.has(t.slug));

  // Group live tools by category so the document mirrors the catalogue's
  // mental model rather than dumping a flat slug list.
  const byCategory = new Map<string, typeof live>();
  for (const t of live) {
    const arr = byCategory.get(t.category) ?? [];
    arr.push(t);
    byCategory.set(t.category, arr);
  }

  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    "> Tools that don't upload your files — JSON, PDF, image, SEO, text, encoding and more.",
    "> Files and pasted text are processed in your browser and never reach our servers. Exception: the SEO checker and Load from URL send the address you enter.",
    "",
    "## About",
    "",
    `- Canonical origin: ${SITE_URL}`,
    `- Tool catalogue: ${SITE_URL}/tools`,
    // The same counts as the site; the list below also has the unit and
    // image-format pages, which are extra pages of one tool.
    `- Live tools: ${DISTINCT_LIVE_TOOL_COUNT}, in ${LIVE_CATEGORY_COUNT} categories (${live.length} pages, counting the unit and image-format variants)`,
    "- Stack: Next.js 16, React 19, TypeScript, Tailwind v4",
    "- Privacy: all conversions are local; no payload data leaves the browser.",
    "",
    "## Tools",
    "",
  ];

  for (const [category, tools] of byCategory) {
    lines.push(`### ${category}`, "");
    for (const t of tools) {
      lines.push(`- [${t.name}](${SITE_URL}/tools/${t.slug}): ${t.description}`);
    }
    lines.push("");
  }

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      // 1 hour cache + serve-stale-while-revalidate to keep edges warm.
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}
