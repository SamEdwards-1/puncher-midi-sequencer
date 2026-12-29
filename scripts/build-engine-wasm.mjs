import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync } from "node:fs"
import { fileURLToPath } from "node:url"

const crate = new URL("../packages/engine-wasm/", import.meta.url)
const target = new URL("target/", crate)
const result = spawnSync("cargo", [
  "build", "--locked", "--release", "-p", "midiseq-engine",
  "--target-dir", fileURLToPath(target),
  "--target", "wasm32-unknown-unknown",
], {
  cwd: fileURLToPath(crate),
  stdio: "inherit",
  shell: false,
})
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
const destination = new URL("../packages/core/src/wasm/", import.meta.url)
mkdirSync(destination, { recursive: true })
copyFileSync(
  new URL("wasm32-unknown-unknown/release/midiseq_engine.wasm", target),
  new URL("engine.wasm", destination),
)
