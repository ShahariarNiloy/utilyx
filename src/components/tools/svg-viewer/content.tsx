import { ToolContent, type ToolContentProps } from "@/components/shared/tool-content";

/**
 * Copy for the SVG viewer and the three pages that open it on one tab
 * (svg-optimizer, svg-to-png, svg-to-react). Each page leads with its own
 * job. Only claim what the tool does: it runs in the browser (SVGO for
 * optimizing, a canvas for PNG), PNG up to 8192 px a side, URL-encoded and
 * Base64 data URIs, React / React Native / JSX output.
 */
const PRIVACY = {
  question: "Is my SVG uploaded?",
  answer:
    "No. Everything runs in your browser tab: the preview, SVGO, the PNG export and the React conversion. Nothing is sent to a server, so it's fine for unreleased logos and client artwork.",
};

const SCRIPTS = {
  question: "Is it safe to open an SVG from someone else?",
  answer:
    "The preview draws the SVG as an image, the way an <img> tag does, so scripts and event handlers inside it never run and external files aren't fetched. The viewer tells you when a file has scripts or external links, so you know what it would do on a page that inlines it.",
};

export const SVG_SEO: Record<string, ToolContentProps> = {
  "svg-editor": {
    intro:
      "Edit SVG files in your browser. Click any shape to change its colours, stroke and opacity, its position and size, or its text; align it to the canvas, nudge it with the arrow keys, duplicate, delete or reorder it. Add rectangles, circles, lines and text, browse every element in Layers, trim the canvas to the drawing, rotate, flip or recolour the whole thing, or edit the code directly: the preview and the code stay in step. Nothing is uploaded.",
    usesNote: "Fix an SVG without opening a design app.",
    useCases: [
      { title: "Recolour an icon", description: "Change one shape's fill, or every use of a colour at once from Colours, and see it live while you pick." },
      { title: "Remove or rearrange parts", description: "Delete a stray shape, duplicate one, or bring it in front of another, then copy or download the result." },
      { title: "Fix an export", description: "Trim the empty space around an icon (and make it square), rotate or flip it, set its size, and optimize it before it goes into your project." },
      { title: "Change a label", description: "Click a text element and type the new words; centre it on the canvas with one click." },
      { title: "Learn what each line draws", description: "Hover a shape to see its code, or put the cursor in the code to see its shape outlined." },
    ],
    faqs: [
      PRIVACY,
      {
        question: "Can I draw new shapes?",
        answer:
          "Not with a pen or shape tools: this editor changes SVGs you already have. Duplicate a shape to get a new one, or type new elements into the code; the preview updates as you type. For drawing from scratch, a design app such as Figma or Inkscape is the better fit.",
      },
      {
        question: "Why didn't a colour change?",
        answer:
          "When a shape gets its colour from a CSS class or a gradient, its own fill or stroke can be overridden or isn't the colour you see. The panel edits the shape's style or attribute; Colours in the editor's header replaces a colour everywhere, including in <style>.",
      },
      {
        question: "How do I move a shape?",
        answer:
          "Click it, then use the arrow keys (Shift for steps of 10). The tool adds or updates a translate() at the start of its transform, in the shape's own units, so it moves the same way in every app.",
      },
      {
        question: "Can I undo?",
        answer:
          "Yes. The shape panel has its own Undo (or ⌘Z / Ctrl+Z when you are not typing in the code), every whole-drawing edit has Undo in its message, and the code editor keeps its own history.",
      },
      SCRIPTS,
    ],
    relatedSlugs: ["svg-viewer", "svg-optimizer", "svg-to-png", "svg-to-react"],
  },
  "svg-viewer": {
    intro:
      "View, edit and convert SVG files in your browser. Paste SVG code or drop a .svg file and see it drawn as you type, with zoom, pan and light, dark or grid backgrounds. Then optimize it with SVGO, export a PNG at any size, copy it as a data URI or CSS background, or turn it into a React or React Native component. Nothing is uploaded.",
    usesNote: "One SVG, every format you need it in.",
    useCases: [
      { title: "Check an icon before it ships", description: "See the real size, the viewBox and how it looks on light and dark backgrounds, at 100% or zoomed in to the pixel." },
      { title: "Shrink an export from a design tool", description: "Figma and Illustrator exports carry editor metadata and long decimals. The Optimize tab removes them and shows the size before and after." },
      { title: "Get a PNG for a place that won't take SVG", description: "App stores, email and some CMSs want PNG. Export at 1× to 4× or an exact width, on a transparent or solid background." },
      { title: "Drop an icon into a React app", description: "A typed component with props spread on the root, camelCase attributes and optional currentColor, ready to paste." },
    ],
    faqs: [
      PRIVACY,
      SCRIPTS,
      {
        question: "Why does my SVG show at 300 × 150?",
        answer:
          "It has no width, height or viewBox, and that is the size browsers give it. Add a viewBox (for example viewBox=\"0 0 24 24\") so it scales properly; the status bar tells you where the size comes from.",
      },
      {
        question: "What's the difference between the two data URIs?",
        answer:
          "The URL-encoded one keeps the SVG readable and is usually smaller, because Base64 adds about a third. Base64 is safer in places that mangle quotes or special characters. Both work in CSS url() and in an <img> src.",
      },
      {
        question: "Can I edit the SVG here?",
        answer:
          "Yes. Click a shape in the preview to change its fill, stroke and opacity, move, duplicate or delete it; rotate, flip, resize or recolour the whole drawing from the editor's header; or edit the code, which has XML highlighting. Download .svg in the ⋯ menu saves your version.",
      },
      {
        question: "Does Optimize change how it looks?",
        answer:
          "It shouldn't: SVGO's default plugins only remove what doesn't draw (metadata, comments, hidden elements) and shorten numbers and paths. Fewer decimal places can shift tiny details, so check with the Preview toggle, which swaps between the original and the optimized file in the same frame.",
      },
    ],
    relatedSlugs: ["svg-editor", "image-converter", "xml-formatter", "image-compressor"],
  },
  "svg-optimizer": {
    intro:
      "Optimize SVG files with SVGO in your browser. Paste SVG code or drop a file and get a smaller SVG with editor metadata, comments and extra decimals removed, with the size before and after. Choose how many decimal places to keep, run several passes, and keep or drop width, height and title. Nothing is uploaded.",
    usesNote: "Smaller SVGs, without sending them anywhere.",
    useCases: [
      { title: "Clean up a Figma or Illustrator export", description: "Editor namespaces, metadata and 6-decimal coordinates go; what draws stays." },
      { title: "Make an icon set lighter", description: "Optimize each icon before it goes into a sprite or a component library, and see exactly how much each one saves." },
      { title: "Inline an SVG in HTML or CSS", description: "A smaller file means a shorter inline SVG or data URI. The Data URI tab gives you the encoded version of the result." },
    ],
    faqs: [
      PRIVACY,
      {
        question: "Which optimizations run?",
        answer:
          "SVGO's default preset: it removes metadata, comments, editor data, empty and hidden elements, merges styles, shortens colours, numbers, transforms and path data, and removes unused IDs. The viewBox is always kept, so the SVG still scales.",
      },
      {
        question: "What does decimal places do?",
        answer:
          "It sets how many digits after the decimal point are kept in numbers and path data. 3 is safe for most icons and illustrations; 1 or 2 saves more on large drawings but can move small details, so compare with the Preview toggle.",
      },
      {
        question: "What if the optimized file is bigger?",
        answer:
          "It happens with files that are already optimized. The tool shows the increase in amber instead of hiding it; keep the original in that case.",
      },
      {
        question: "Should I remove width and height?",
        answer:
          "Remove them when the SVG should scale to its container, like icons sized with CSS. Keep them when the SVG must have a fixed default size, for example in an <img> tag without CSS.",
      },
      SCRIPTS,
    ],
    relatedSlugs: ["svg-viewer", "svg-to-png", "image-compressor", "xml-formatter"],
  },
  "svg-to-png": {
    intro:
      "Convert SVG to PNG in your browser. Paste SVG code or drop a file, pick 1× to 4× or an exact width, choose a transparent, white or black background, and download a PNG of up to 8192 pixels a side. The SVG is drawn by your browser on a canvas, so nothing is uploaded.",
    usesNote: "A sharp PNG from any SVG, at the size you need.",
    useCases: [
      { title: "App store and favicon assets", description: "Export one SVG at every size an app listing or icon set needs, with a transparent background." },
      { title: "Images for email and documents", description: "Email clients and office documents often don't show SVG. A 2× PNG stays sharp on high-density screens." },
      { title: "Social and CMS uploads", description: "Upload forms that only take PNG or JPG get a PNG on a solid background at exactly the width you set." },
    ],
    faqs: [
      PRIVACY,
      {
        question: "How big can the PNG be?",
        answer:
          "Up to 8192 pixels on each side. Browsers can't draw canvases much larger than that, so the tool says so instead of failing silently.",
      },
      {
        question: "Why are fonts or images missing in the PNG?",
        answer:
          "The browser draws the SVG as an image, which doesn't load external files: linked images and web fonts are left out. Embed images as data URIs and convert text to paths in your design tool for an exact PNG.",
      },
      {
        question: "What size is 1×?",
        answer:
          "The SVG's own size: its width and height, or its viewBox when it has no width and height. 2× doubles both sides, which is what high-density screens need.",
      },
      {
        question: "Can I copy the PNG instead of downloading it?",
        answer: "Yes. Copy in the output header puts the PNG on your clipboard, ready to paste into a chat, document or design tool.",
      },
    ],
    relatedSlugs: ["svg-viewer", "image-converter", "image-compressor", "svg-optimizer"],
  },
  "svg-to-react": {
    intro:
      "Convert SVG to a React component in your browser. Paste SVG code or drop a file and get a typed React component, a React Native component for react-native-svg, or plain JSX. Attributes become camelCase, inline styles become objects, props are spread on the root, and fills and strokes can follow currentColor. Nothing is uploaded.",
    usesNote: "Paste an SVG, get a component you can drop in.",
    useCases: [
      { title: "Icons that follow the text colour", description: "Turn on currentColor and the icon takes the CSS color of where it's used, including hover and dark mode." },
      { title: "React Native apps", description: "Components for react-native-svg (Svg, Path, G…) with the imports written for you; parts it can't draw are listed." },
      { title: "A quick JSX snippet", description: "Just the element with React's attribute names, to paste inside an existing component." },
    ],
    faqs: [
      PRIVACY,
      {
        question: "What changes in the conversion?",
        answer:
          "class becomes className, hyphenated attributes become camelCase (stroke-width → strokeWidth), xlink:href becomes xlinkHref, style strings become style objects, and comments are dropped. CSS inside <style> is kept as a template string.",
      },
      {
        question: "What does React Native leave out?",
        answer:
          "react-native-svg has no DOM or CSS, so <title>, <desc>, <style>, class and style attributes are dropped, and any element it has no component for is listed above the code.",
      },
      {
        question: "Should I optimize first?",
        answer:
          "Usually, yes: run the SVG through the Optimize tab and click Use as input. The component comes out shorter, without editor metadata.",
      },
      {
        question: "How do I size the icon?",
        answer:
          "Turn on Remove width/height and pass width and height as props, or size it with CSS. The viewBox stays, so it scales cleanly.",
      },
    ],
    relatedSlugs: ["svg-viewer", "svg-optimizer", "json-to-typescript", "xml-formatter"],
  },
};

export const getSvgSeo = (slug: string): ToolContentProps => SVG_SEO[slug] ?? SVG_SEO["svg-viewer"];

export function SvgViewerContent({ slug }: { slug: string }) {
  return <ToolContent {...getSvgSeo(slug)} />;
}
