import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { HtmlTagDescriptor, Plugin } from "vite"

// The UI's font, booksss, as a file of its own: preloaded from the head, so
// it is fetched alongside the page and there for the first paint, with no
// flash of the fallback stack; the app waits for it before its first render
// (src/uiFontReady.ts). What is served is ui-font.woff2, made from
// booksss-VF.woff2 by protect-ui-font.py (subset, its names hidden, its
// embedding restricted), under a name that is only its hash. Storybook's
// preview serves and preloads it the same way (.storybook/main.ts).

export const UI_FONT_FILE = resolve(
  import.meta.dirname,
  "../src/assets/fonts/ui-font.woff2",
)

/** Where the font is served, under the base: its hash, and nothing about it. */
export const uiFontPath = (file = UI_FONT_FILE) =>
  `assets/${createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12)}.woff2`

/** The @font-face rule for booksss, its whole wght axis, from a URL. */
export const uiFontFace = (url: string) => `@font-face {
  font-family: "booksss";
  src: url(${url}) format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}`

/** The preload and the rule, for a page's head. */
export const uiFontTags = (url: string): HtmlTagDescriptor[] => [
  {
    tag: "link",
    attrs: {
      rel: "preload",
      href: url,
      as: "font",
      type: "font/woff2",
      crossorigin: "anonymous",
    },
    // first in the head, so the fetch starts before anything else is read
    injectTo: "head-prepend",
  },
  {
    tag: "style",
    attrs: { "data-ui-font": true },
    children: uiFontFace(url),
    injectTo: "head",
  },
]

/** The same tags as markup, for Storybook's preview head. */
export const uiFontHead = (url: string) =>
  `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin="anonymous" />` +
  `<style data-ui-font>${uiFontFace(url)}</style>`

// Serves the file at its path in development and writes it there in the
// build. With `html`, also puts the tags in every page's head.
export const uiFont = (
  file = UI_FONT_FILE,
  { html = true }: { html?: boolean } = {},
): Plugin => {
  let base = "/"
  return {
    name: "ui-font",
    configResolved: (config) => {
      base = config.base
    },
    configureServer: (server) => {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== `${base}${uiFontPath(file)}`) {
          next()
          return
        }
        response.setHeader("Content-Type", "font/woff2")
        response.end(readFileSync(file))
      })
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: uiFontPath(file),
        source: readFileSync(file),
      })
    },
    transformIndexHtml: () =>
      html ? uiFontTags(`${base}${uiFontPath(file)}`) : [],
  }
}
