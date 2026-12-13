import type { MetadataRoute } from "next";
import {
  SITE_DESCRIPTION,
  SITE_TITLE_DEFAULT,
  SITE_WORDMARK,
} from "@/lib/site";

/**
 * Web App Manifest. Lets the browser install the site as an app (Chrome /
 * Edge / Safari "Add to Dock", Android / iOS home screen) with the right
 * name, icons and colours.
 *
 * Icons: the 192 and 512 px PNGs in `public/` are the app icon in the dock,
 * taskbar and launcher; without them the browser blows up the 32 px favicon.
 * The mark sits inside the middle 80%, so the 512 also serves as the
 * maskable icon Android crops to a circle or rounded square.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_TITLE_DEFAULT,
    short_name: SITE_WORDMARK,
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#0b0b0a",
    theme_color: "#0b0b0a",
    orientation: "portrait-primary",
    categories: ["developer", "utilities", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/favicon.ico", sizes: "16x16 32x32", type: "image/x-icon" },
    ],
  };
}
