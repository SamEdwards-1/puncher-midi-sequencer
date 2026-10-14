// Run from the repository root; Vite supplies the existing workspace TS loader.
import { createServer } from "../../../../app/node_modules/vite/dist/node/index.js"
import { fileURLToPath } from "node:url"
import { cpus } from "node:os"
const server = await createServer({
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  configFile: false, server: { middlewareMode: true }, appType: "custom",
})
try {
  const { measureBinaryProtocol } = await server.ssrLoadModule("/packages/core/src/binary/measure.ts")
  process.stdout.write(JSON.stringify({ node: process.version, platform: process.platform,
    arch: process.arch, cpu: cpus()[0]?.model, measurements: measureBinaryProtocol() }, null, 2) + "\n")
} finally { await server.close() }
