import { spawnSync } from "node:child_process"
import { expect, it } from "vitest"

// Builds a one-file fixture through the real plugin. The entry imports a fake
// package whose module id sits under /node_modules/heavy-pkg/, so it lands in
// the first download. Byte caps are set far too low on purpose: sizes only
// report, so only the notInitial rule may decide the exit status.
const buildFixture = (notInitial: string[]) =>
  spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
  import { build } from "vite"
  import { bundleBudget } from "./scripts/bundleBudget.ts"
  const heavy = "/fake/node_modules/heavy-pkg/index.js"
  const fixture = {
    name: "budget-fixture",
    resolveId: (id) =>
      id === "virtual:entry" ? id : id === "heavy-pkg" ? heavy : undefined,
    load: (id) =>
      id === "virtual:entry"
        ? "import { heavy } from 'heavy-pkg'; console.log(heavy)"
        : id === heavy
          ? "export const heavy = 'x'.repeat(500)"
          : undefined,
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "index.html", source: "<html>" })
    },
  }
  await build({
      configFile: false,
      logLevel: "silent",
      plugins: [
        fixture,
        bundleBudget({
          initial: { bytes: 1, gzip: 1 },
          page: { bytes: 1, gzip: 1 },
          notInitial: ${JSON.stringify(notInitial)},
          files: {},
        }),
      ],
      build: {
        write: false,
        minify: false,
        rolldownOptions: { input: "virtual:entry" },
      },
    })
  `,
    ],
    { encoding: "utf8", timeout: 20000 },
  )

it("fails the build when a notInitial package lands in the first download", () => {
  const result = buildFixture(["heavy-pkg"])
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("heavy-pkg is in")
})

it("only reports sizes over their reference figures, never fails on them", () => {
  const result = buildFixture([])
  expect(result.stderr).toBe("")
  expect(result.status).toBe(0)
  expect(result.stdout).toContain("bundle size (report only)")
})
