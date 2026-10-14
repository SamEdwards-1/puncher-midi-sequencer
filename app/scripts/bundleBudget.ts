import { gzipSync } from "node:zlib"
import type { Plugin, Rollup } from "vite"

// Measures a production build. Two rules, deliberately different in force:
// - notInitial FAILS the build: a package only some features need (the audio
//   export's encoders and synth, see audio/audioExport.ts) must never land in
//   the first download. That is what catches real regressions.
// - Byte sizes (initial, page, files) only REPORT. The caps tripped on every
//   ordinary feature and were just bumped each time, so they blocked CI
//   without catching anything. The figures stay as a reference point printed
//   next to each size; a size past its figure is a warning, not an error.
// Do not turn the size checks back into failures without the user's say-so.

export interface BundleBudget {
  // The entry chunk and everything it imports as it loads: what is fetched,
  // parsed and run before a thing is drawn. Bytes are as minified; gzip is
  // what crosses the wire.
  initial: { bytes: number; gzip: number }
  // The page itself, index.html, which comes before any of that code and
  // preloads the UI font from its head (scripts/uiFont.ts).
  page: { bytes: number; gzip: number }
  // Packages no initial chunk may hold. Each is loaded by something the user
  // has to ask for, and is large enough that one static import would pull it
  // back into every visit.
  notInitial: string[]
  // Files built apart from the page, each by the start of its name, and the
  // most bytes it may come to.
  files: Record<string, number>
}

const kB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`

const sizeOf = (source: string | Uint8Array) =>
  typeof source === "string" ? Buffer.byteLength(source) : source.length

export interface BudgetResult {
  // notInitial violations and unmeasurable bundles: these fail the build
  problems: string[]
  // sizes past their reference figure: reported, never fatal
  oversize: string[]
  // one line of sizes against their reference figures
  report: string
}

/** Measures a bundle against a budget; only `problems` should fail a build. */
export const overBudget = (
  bundle: Rollup.OutputBundle,
  budget: BundleBudget,
): BudgetResult => {
  const problems: string[] = []
  const oversize: string[] = []
  const chunks = Object.values(bundle).filter(
    (item): item is Rollup.OutputChunk => item.type === "chunk",
  )
  const entry = chunks.find((chunk) => chunk.isEntry)
  if (entry === undefined) {
    return {
      problems: ["The bundle has no entry chunk to measure."],
      oversize: [],
      report: "",
    }
  }

  // the entry and the chunks it imports outright, not those it loads later
  const initial = new Map<string, Rollup.OutputChunk>()
  const gather = (chunk: Rollup.OutputChunk) => {
    if (!initial.has(chunk.fileName)) {
      initial.set(chunk.fileName, chunk)
      for (const name of chunk.imports) {
        const imported = bundle[name]
        if (imported?.type === "chunk") {
          gather(imported)
        }
      }
    }
  }
  gather(entry)

  const loaded = [...initial.values()]
  const bytes = loaded.reduce((sum, { code }) => sum + sizeOf(code), 0)
  const gzip = loaded.reduce((sum, { code }) => sum + gzipSync(code).length, 0)
  if (bytes > budget.initial.bytes) {
    oversize.push(
      `The first download's code is ${kB(bytes)}, over its reference ${kB(budget.initial.bytes)}.`,
    )
  }
  if (gzip > budget.initial.gzip) {
    oversize.push(
      `The first download's code is ${kB(gzip)} gzipped, over its reference ${kB(budget.initial.gzip)}.`,
    )
  }

  const html = Object.values(bundle).find(
    (item): item is Rollup.OutputAsset =>
      item.type === "asset" && item.fileName === "index.html",
  )
  if (html === undefined) {
    oversize.push("No index.html was built to measure.")
  }
  const pageBytes = html === undefined ? 0 : sizeOf(html.source)
  const pageGzip = html === undefined ? 0 : gzipSync(html.source).length
  if (pageBytes > budget.page.bytes) {
    oversize.push(
      `The page is ${kB(pageBytes)}, over its reference ${kB(budget.page.bytes)}.`,
    )
  }
  if (pageGzip > budget.page.gzip) {
    oversize.push(
      `The page is ${kB(pageGzip)} gzipped, over its reference ${kB(budget.page.gzip)}.`,
    )
  }

  for (const name of budget.notInitial) {
    const holder = loaded.find((chunk) =>
      chunk.moduleIds.some((id) =>
        id.replaceAll("\\", "/").includes(`/node_modules/${name}/`),
      ),
    )
    if (holder !== undefined) {
      problems.push(
        `${name} is in ${holder.fileName}, which loads with the page. ` +
          `Something the page imports reaches it: import type where only ` +
          `types are wanted, or load it with import() where it is used.`,
      )
    }
  }

  for (const [prefix, most] of Object.entries(budget.files)) {
    const found = Object.values(bundle).find((item) => {
      const name = item.fileName.split("/").pop() ?? ""
      return name.startsWith(prefix) && name.endsWith(".js")
    })
    if (found === undefined) {
      oversize.push(`No ${prefix} file was built to measure.`)
      continue
    }
    const size = sizeOf(found.type === "chunk" ? found.code : found.source)
    if (size > most) {
      oversize.push(
        `${found.fileName} is ${kB(size)}, over its reference ${kB(most)}.`,
      )
    }
  }

  const report =
    `bundle size (report only): first download ${kB(bytes)} (reference ${kB(budget.initial.bytes)}), ` +
    `${kB(gzip)} gzipped (reference ${kB(budget.initial.gzip)}); ` +
    `page ${kB(pageBytes)} (reference ${kB(budget.page.bytes)}), ` +
    `${kB(pageGzip)} gzipped (reference ${kB(budget.page.gzip)})`
  return { problems, oversize, report }
}

export const bundleBudget = (budget: BundleBudget): Plugin => ({
  name: "midiseq:bundle-budget",
  apply: "build",
  // after the worker plugin has put its files in the bundle
  enforce: "post",
  generateBundle: {
    // Vite adds dynamic-import preload dependencies during generateBundle.
    // Measure after that code is present, rather than the earlier chunk.
    order: "post",
    handler(_, bundle) {
      const { problems, oversize, report } = overBudget(bundle, budget)
      console.info(report)
      for (const line of oversize) {
        this.warn(`bundle size (report only): ${line}`)
      }
      if (problems.length > 0) {
        this.error(
          `Bundle budget broken (packages kept out of the first download):\n- ${problems.join("\n- ")}`,
        )
      }
    },
  },
})
