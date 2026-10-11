import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { HtmlTagDescriptor } from "vite"
import { describe, expect, it } from "vitest"
import storybook from "../../../.storybook/main"
import {
  UI_FONT_FILE,
  uiFont,
  uiFontFace,
  uiFontHead,
  uiFontPath,
  uiFontTags,
} from "../../../scripts/uiFont.ts"

// Vite itself won't build in the tests' vm contexts (rolldown's native
// bindings reject the context's objects), so these check the plugin's hooks
// and that the app's and Storybook's configs use it.

const font = readFileSync(UI_FONT_FILE)

describe("the UI font", () => {
  it("is the protected .woff2, not the source font", () => {
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2")
    const source = readFileSync(resolve(UI_FONT_FILE, "../booksss-VF.woff2"))
    expect(font.length).toBeLessThan(source.length)
  })

  it("is served under its hash alone", () => {
    expect(uiFontPath()).toMatch(/^assets\/[0-9a-f]{12}\.woff2$/)
  })

  it("is preloaded, then named in an @font-face rule", () => {
    const css = uiFontFace("/edit/x.woff2")
    expect(css).toMatch(/^@font-face \{/)
    expect(css).toContain('font-family: "booksss";')
    expect(css).toContain('src: url(/edit/x.woff2) format("woff2");')
    expect(css).toContain("font-weight: 100 900;")
    expect(css).toContain("font-display: block;")
    const [preload, style] = uiFontTags("/edit/x.woff2")
    expect(preload.attrs).toEqual({
      rel: "preload",
      href: "/edit/x.woff2",
      as: "font",
      type: "font/woff2",
      crossorigin: "anonymous",
    })
    expect(preload.injectTo).toBe("head-prepend")
    expect(style.children).toBe(css)
  })

  it("goes in every page's head under the base", () => {
    const plugin = uiFont()
    ;(plugin.configResolved as (config: { base: string }) => void)({
      base: "/edit/",
    })
    const hook = plugin.transformIndexHtml as () => HtmlTagDescriptor[]
    expect(hook()).toEqual(uiFontTags(`/edit/${uiFontPath()}`))
  })

  it("is written into the build at its path", () => {
    const emitted: unknown[] = []
    const generate = uiFont().generateBundle as (this: unknown) => void
    generate.call({ emitFile: (file: unknown) => emitted.push(file) })
    expect(emitted).toEqual([
      { type: "asset", fileName: uiFontPath(), source: font },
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

  it("is in Storybook's preview head, served by its Vite config", async () => {
    const previewHead = storybook.previewHead as (head: string) => string
    expect(previewHead("<meta />")).toBe(`<meta />${uiFontHead(uiFontPath())}`)
    const viteFinal = storybook.viteFinal as (
      config: object,
    ) => Promise<{ plugins: { name: string }[] }>
    const { plugins } = await viteFinal({ plugins: [] })
    expect(plugins.map(({ name }) => name)).toEqual(["ui-font"])
  })
})
