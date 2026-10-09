import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { HtmlTagDescriptor } from "vite"
import { describe, expect, it } from "vitest"
import storybook from "../../../.storybook/main"
import {
  UI_FONT_FILE,
  uiFont,
  uiFontFace,
  uiFontStyle,
} from "../../../scripts/uiFont.ts"

// Vite itself won't build in the tests' vm contexts (rolldown's native
// bindings reject the context's objects), so these check the plugin's hook
// and that the app's and Storybook's configs use it.

const font = readFileSync(UI_FONT_FILE)

// the font a rule carries, as bytes
const fontIn = (css: string) => {
  const data = css.match(/url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/)
  expect(data, "the rule has no data: URI").not.toBeNull()
  return Buffer.from(data?.[1] ?? "", "base64")
}

describe("the UI font", () => {
  it("is the whole .woff2, as a data: URI in an @font-face rule", () => {
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2")
    const css = uiFontFace()
    expect(css).toMatch(/^@font-face \{/)
    expect(css).toContain('font-family: "booksss";')
    expect(css).toContain('format("woff2")')
    expect(css).toContain("font-weight: 100 900;")
    expect(css).toContain("font-style: normal;")
    expect(css).toContain("font-display: block;")
    expect(fontIn(css).equals(font)).toBe(true)
  })

  it("goes in a <style> at the end of the page's head", () => {
    const hook = uiFont().transformIndexHtml as () => HtmlTagDescriptor[]
    expect(hook()).toEqual([
      {
        tag: "style",
        attrs: { "data-ui-font": true },
        children: uiFontFace(),
        injectTo: "head",
      },
    ])
  })

  it("is one of the app's Vite plugins", () => {
    // the config itself can't be loaded here: Tailwind's plugin won't load
    // under Vitest
    const config = readFileSync(
      resolve(import.meta.dirname, "../../../vite.config.ts"),
      "utf8",
    )
    expect(config).toContain('import { uiFont } from "./scripts/uiFont.ts"')
    expect(config).toMatch(/plugins: \[[^\]]*\buiFont\(\),/)
  })

  it("is in Storybook's preview head", () => {
    const previewHead = storybook.previewHead as (head: string) => string
    expect(previewHead("<meta />")).toBe(`<meta />${uiFontStyle()}`)
    expect(fontIn(uiFontStyle()).equals(font)).toBe(true)
    expect(uiFontStyle()).toBe(`<style data-ui-font>${uiFontFace()}</style>`)
  })
})
