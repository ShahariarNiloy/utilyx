import type { Metadata } from "next";
import { CollectionJsonLd } from "@/components/shared/tool-jsonld";
import {
  buildCategoryView,
  categoryHref,
} from "@/components/site/category/category-data";
import { DISTINCT_LIVE_TOOL_COUNT, LIVE_CATEGORIES, LIVE_CATEGORY_COUNT } from "@/lib/implemented-tools";
import { Header } from "@/components/layout/header";
import { HomeFooter } from "@/components/layout/home-footer";
import { CategoriesIndex } from "@/components/site/category/categories-index";
import { OG_HEIGHT, OG_WIDTH, ogPagePath } from "@/lib/og/url";
import { SITE_NAME } from "@/lib/site";

// From the live categories, so the list can't miss one (it used to leave out PDF and Network).
const description = `All ${DISTINCT_LIVE_TOOL_COUNT} utilyx tools in ${LIVE_CATEGORY_COUNT} categories: ${LIVE_CATEGORIES.slice(0, -1).join(", ")} and ${LIVE_CATEGORIES.at(-1)}. No uploads.`;

export const metadata: Metadata = {
  title: "Browse by category",
  description,
  alternates: { canonical: "/tools/category" },
  openGraph: {
    type: "website",
    url: "/tools/category",
    title: `Browse by category · ${SITE_NAME}`,
    description,
    siteName: SITE_NAME,
    images: [
      {
        url: ogPagePath("categories.png"),
        width: OG_WIDTH,
        height: OG_HEIGHT,
        alt: "Browse by category",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `Browse by category · ${SITE_NAME}`,
    description,
    images: [ogPagePath("categories.png")],
  },
  robots: { index: true, follow: true },
};

export default function CategoriesRoute() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip text-base leading-[1.6]">
      <Header variant="site" />
      <CategoriesIndex />
      <HomeFooter variant="compact" />
      <CollectionJsonLd
        name="Browse by category"
        path="/tools/category"
        description={description}
        items={LIVE_CATEGORIES.map((c) => ({
          name: buildCategoryView(c).title,
          path: categoryHref(c),
        }))}
        breadcrumbs={[
          { name: "Tools", path: "/tools" },
          { name: "Categories", path: "/tools/category" },
        ]}
      />
    </div>
  );
}
