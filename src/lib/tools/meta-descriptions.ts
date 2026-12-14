/**
 * Longer search-result descriptions (≈120–155 chars) for tools whose
 * registry `description` is short. The registry text stays < 100 chars
 * (social cards, integrity test); this is only the `<meta name="description">`.
 * Describe only what each tool actually does.
 */
export const META_DESCRIPTIONS: Record<string, string> = {
  base64:
    "Encode and decode Base64 in your browser: text or files, URL-safe and MIME variants, data URIs, and clear errors for invalid input. Free, no sign-up.",
  "color-converter":
    "Convert colours between HEX, RGB, HSL, HSB and OKLCH with a live preview, contrast checks and a full tint-and-shade scale. Free and in your browser.",
  "cron-parser":
    "Paste a cron expression to read it in plain English and see its next run times. Explains each field, ranges, steps and lists. Free, in your browser.",
  "html-entity":
    "Escape text for HTML or turn entities back into characters: named, decimal and hex references, as you type. Free, no sign-up, runs in your browser.",
  "image-compressor":
    "Compress JPEG, PNG, WebP and AVIF in your browser with real output sizes, size budgets, side-by-side comparison and colour-profile handling. Free.",
  "json-to-zod":
    "Turn a sample JSON payload into a Zod schema with inferred TypeScript types. Handles nested objects, arrays and optional fields. Free, in your browser.",
  "jwt-decoder":
    "Decode a JWT's header and payload, check expiry, audience and issuer, and verify HS, RS, PS and ES signatures with Web Crypto, in your browser. Free.",
  "url-encoder":
    "Percent-encode text for URLs or decode it back: component or full-URL mode, + or %20 for spaces, and the position of any bad escape. Free, in your browser.",
  "url-parser":
    "Break a URL into protocol, host, port, path, query parameters and fragment, and strip tracking parameters like utm_source. Free, runs in your browser.",
  "yaml-to-json":
    "Convert YAML to JSON (and back) with multi-document support and clear errors that point at bad indentation. Free, no sign-up, runs in your browser.",
  "hreflang-generator":
    "Build hreflang tags for every language and region, with x-default and return links, as HTML, HTTP headers or sitemap entries. Free, in your browser.",
  "hreflang-validator":
    "Paste a page's head to find hreflang mistakes: invalid codes, missing self-references and return links, x-default issues. Free, in your browser.",
  "hreflang-sitemap":
    "Turn a page × locale table into an XML sitemap with xhtml:link hreflang alternates for every URL, ready to upload. Free, runs in your browser.",
  "canonical-generator":
    "Clean any URL into a consistent canonical (protocol, host, trailing slash, tracking parameters) and copy the rel=canonical tag. Free, in your browser.",
  "robots-txt-generator":
    "Build robots.txt rules for any crawler, then test a path against them to see whether it is allowed or blocked, and why. Free, no sign-up.",
  "sitemap-validator":
    "Paste an XML sitemap to catch format, URL, date and limit errors, with line numbers and counts. Handles large sitemaps. Free, no sign-up.",
  "open-graph-generator":
    "Write Open Graph and Twitter card tags and preview how your link will look when shared on social sites and chat apps. Free, no sign-up.",
  "curl-to-code":
    "Paste a curl command and get fetch, axios, Python requests, Go or PHP code. Secrets become env variables; browser headers are dropped. In your browser.",
  "curl-generator":
    "Build a request in a form and copy a correctly quoted curl command for bash, Windows cmd or PowerShell. Import and edit existing commands. Free.",
  "curl-to-fetch":
    "Convert a curl command to JavaScript fetch() for the browser or Node 18+: headers, JSON, forms, uploads, auth and timeouts. Free, runs in your browser.",
  "curl-to-axios":
    "Convert a curl command to an axios request with params, data, auth and timeout options. Secrets become env variables. Free, runs in your browser.",
  "curl-to-python":
    "Convert a curl command to Python requests code: params, headers, json=, files=, auth= and timeout=. Secrets stay out of the code. Free, in your browser.",
  "curl-to-go":
    "Convert a curl command to Go net/http code that compiles: headers, JSON and form bodies, multipart uploads, basic auth and timeouts. Free, in your browser.",
  "curl-to-php":
    "Convert a curl command to PHP Guzzle code: headers, query, json, form_params, multipart, auth and timeout options. Free, runs in your browser.",
  "merge-pdf":
    "Merge PDF files in your browser: reorder, rotate or delete pages, then download one PDF. No upload, no daily cap. Free, no sign-up.",
  "sign-pdf":
    "Sign a PDF in your browser: draw, type or upload your signature, add initials, dates and text, and download. Nothing is uploaded. Free, no account.",
  "split-pdf":
    "Split a PDF in your browser: pick pages, save every page as its own file, or cut it into ranges. Pages keep full quality. No upload, free.",
  "compress-pdf":
    "Compress a PDF in your browser: photos and scans shrink, text stays sharp, colours stay true. Compare pages before you download. No upload.",
  "seo-checker":
    "Free SEO checker: see if a page can be indexed, how it looks in Google and when shared, and fix canonical, robots, hreflang and structured data.",
  "image-to-pdf":
    "Convert JPG, PNG, WebP and iPhone HEIC images to one PDF in your browser. Reorder, rotate, A4 or Letter, no watermark, no upload. Free.",
  "pdf-to-image":
    "Convert PDF pages to PNG, JPG or WebP at 72, 150 or 300 DPI, with transparent backgrounds and ZIP download. Runs in your browser, no upload.",
  "svg-viewer":
    "View and edit SVG code with a live preview, zoom and backgrounds, then optimize it with SVGO or export PNG, data URI or a React component. No upload.",
  "svg-editor":
    "Edit SVG in your browser: click a shape to change its fill, stroke and opacity, move, duplicate or delete it, rotate or resize, or edit the code. No upload.",
  "svg-optimizer":
    "Optimize SVG files with SVGO in your browser: remove metadata, round decimals and see the size before and after. Free, no upload, no sign-up.",
  "svg-to-png":
    "Convert SVG to PNG in your browser at 1× to 4× or an exact width, on a transparent, white or black background. Up to 8192 px. Free, no upload.",
  "svg-to-react":
    "Convert SVG to a typed React component, a React Native (react-native-svg) component or JSX, with currentColor and camelCase attributes. No upload.",
  "image-converter":
    "Convert images between JPG, PNG, WebP and AVIF, and turn iPhone HEIC photos into JPG or PNG. Batch convert with real file sizes, in your browser. No upload.",
  "png-to-jpg":
    "Convert PNG to JPG (JPEG) in your browser to shrink photos and pass “JPG only” upload limits. Transparent areas become white. Batch, ZIP download, no upload.",
  "png-to-webp":
    "Convert PNG to WebP and keep transparent backgrounds while cutting file size for faster pages. Batch convert with real before/after sizes. Free, no upload.",
  "png-to-avif":
    "Convert PNG to AVIF for the smallest web images that keep transparency. Three quality levels, batch conversion and ZIP download. Runs in your browser, free.",
  "jpg-to-png":
    "Convert JPG (JPEG) to PNG for a lossless copy to edit, or for PNG-only uploads. Photos come out upright, real sizes are shown. Free, runs in your browser.",
  "jpg-to-webp":
    "Convert JPG (JPEG) photos to WebP for lighter, faster web pages. GPS and camera data are left out. Batch convert, download as ZIP. Free, nothing uploaded.",
  "jpg-to-avif":
    "Convert JPG (JPEG) photos to AVIF, the smallest photo format browsers support. Choose Best, High or Smaller quality and batch convert. Free, no upload.",
  "webp-to-png":
    "Convert WebP to PNG so images saved from websites open in any editor. Transparency is kept; animated WebP gives its first frame. Free, runs in your browser.",
  "webp-to-jpg":
    "Convert WebP to JPG (JPEG) for upload forms, older CMSs and email that reject WebP. Batch convert with real before/after sizes. Free, no upload, no sign-up.",
  "avif-to-png":
    "Convert AVIF to PNG to open and edit AVIF images in any app. Keeps transparency and colour profiles, batch converts, downloads as ZIP. Free, in your browser.",
  "avif-to-jpg":
    "Convert AVIF to JPG (JPEG) for email, upload forms and older software. Colours stay true, transparency becomes white. Batch convert, free, nothing uploaded.",
  "heic-to-jpg":
    "Convert iPhone HEIC photos to JPG (JPEG) for Windows, email and upload forms. Photos stay upright, GPS is removed, nothing is uploaded. Free batch converter.",
  "heic-to-png":
    "Convert iPhone HEIC photos to lossless PNG for editing and design work. Photos stay upright with accurate colour; GPS is left out. Free, runs in your browser.",
  "meta-preview":
    "See how your page title and meta description will look in search results, with pixel-width checks for truncation. Free, runs in your browser.",
};
