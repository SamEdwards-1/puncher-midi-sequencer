// Reproducible measurement runner: `node packages/core/bench/measure.mjs binary|abi`
// from the repository root; JSON goes to stdout (save as measurements.json /
// abiMeasurements.json beside this file). One runner for both reports: Vite's
// ssrLoadModule is the workspace's TS loader, resolved via app/package.json so it
// works under pnpm's non-hoisted node_modules.
import { createRequire } from "node:module"
import { cpus } from "node:os"
import { resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const repo = resolve(import.meta.dirname, "../../../")
const mode = process.argv[2]
if (mode !== "binary" && mode !== "abi")
  throw Error("Usage: node packages/core/bench/measure.mjs binary|abi")
const require = createRequire(resolve(repo, "app/package.json"))
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href)
const server = await createServer({
  root: repo,
  configFile: false,
  server: { middlewareMode: true },
  appType: "custom",
})
try {
  const host = { node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model }
  const out =
    mode === "binary"
      ? { ...host, measurements: (await server.ssrLoadModule("/packages/core/bench/measureBinary.ts")).measureBinaryProtocol() }
      : { schema: 1, ...host, measurements: await (await server.ssrLoadModule("/packages/core/bench/measureAbi.ts")).measureBinaryAbi() }
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
} finally {
  await server.close()
}
