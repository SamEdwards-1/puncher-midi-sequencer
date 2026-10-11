import { spawnSync } from "node:child_process"
import { expect, it } from "vitest"

it("rejects startup code added by a later build plugin", () => {
  // Run Vite outside Vitest's VM: Rolldown's native bindings need objects
  // from the same JavaScript realm.
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
  import { build } from "vite"
  import { bundleBudget } from "./scripts/bundleBudget.ts"
  const fixture = {
    name: "budget-fixture",
    resolveId: (id) => (id === "virtual:entry" ? id : undefined),
    load: (id) => (id === "virtual:entry" ? "console.log('ready')" : undefined),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "index.html", source: "<html>" })
    },
  }
  const lateCode = {
    name: "late-startup-code",
    enforce: "post",
    generateBundle(_, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk") item.code += "/*" + "x".repeat(200) + "*/"
      }
    },
  }
  await build({
      configFile: false,
      logLevel: "silent",
      plugins: [
        fixture,
        bundleBudget({
          initial: { bytes: 100, gzip: 1000 },
          page: { bytes: 100, gzip: 1000 },
          notInitial: [],
          files: {},
        }),
        lateCode,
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
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("Over the bundle budget")
})
