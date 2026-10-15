import { createServer } from "../../../../app/node_modules/vite/dist/node/index.js"
import { fileURLToPath } from "node:url"
import { cpus } from "node:os"
const server=await createServer({root:fileURLToPath(new URL("../../../../",import.meta.url)),configFile:false,server:{middlewareMode:true},appType:"custom"})
try {
 const {measureBinaryAbi}=await server.ssrLoadModule("/packages/core/src/wasm/measureAbi.ts")
 process.stdout.write(JSON.stringify({schema:1,node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,measurements:await measureBinaryAbi()},null,2)+"\n")
} finally {await server.close()}
