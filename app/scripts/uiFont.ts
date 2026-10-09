import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Plugin } from "vite"

// The UI's font, booksss, in the page itself: its @font-face rule, with the
// font as a data: URI, in a <style> in the head. It is there for the first
// paint, with no request of its own and no flash of the fallback stack. The
// .woff2 beside the other app fonts is the source; the rule is made from it
// whenever a page is, so there is no base64 to keep up to date by hand.
// Storybook's preview puts the same rule in its head (.storybook/main.ts).

export const UI_FONT_FILE = resolve(
  import.meta.dirname,
  "../src/assets/fonts/booksss-VF.woff2",
)

/** The @font-face rule for booksss, its whole wght axis, from the .woff2. */
export const uiFontFace = (file = UI_FONT_FILE) => {
  const base64 = readFileSync(file).toString("base64")
  return `@font-face {
  font-family: "booksss";
  src: url(data:font/woff2;base64,${base64}) format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}`
}

/** The rule as a <style> element, for a page's head. */
export const uiFontStyle = (file = UI_FONT_FILE) =>
  `<style data-ui-font>${uiFontFace(file)}</style>`

// At the end of the head, not its start: the charset is declared in the
// first 1024 bytes of the page, and the font is some 290 kB.
export const uiFont = (file = UI_FONT_FILE): Plugin => ({
  name: "ui-font",
  transformIndexHtml: () => [
    {
      tag: "style",
      attrs: { "data-ui-font": true },
      children: uiFontFace(file),
      injectTo: "head",
    },
  ],
})
