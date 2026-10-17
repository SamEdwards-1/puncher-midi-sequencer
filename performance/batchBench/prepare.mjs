import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"

const lane = process.argv[2],
  base = process.argv[3]
if (!process.env.BATCH_BENCH_OUT)
  throw Error(
    "Set BATCH_BENCH_OUT to a scratch directory outside the repository",
  )
const scratch = resolve(process.env.BATCH_BENCH_OUT)
if (!lane || !base)
  throw Error("Usage: node prepare.mjs <candidate-repo> <exact-control-commit>")
const inside = relative(resolve(lane), scratch)
if (!inside || (!inside.startsWith("..") && !isAbsolute(inside)))
  throw Error("Scratch outputs must be outside the repository")
if (
  execFileSync("git", ["status", "--porcelain"], {
    cwd: lane,
    encoding: "utf8",
  }).trim()
)
  throw Error("Candidate must be clean and committed")
mkdirSync(scratch, { recursive: true })
const source = resolve(scratch, "control-source"),
  manifest = resolve(scratch, "source.json")
if (existsSync(source)) {
  if (!existsSync(manifest) || JSON.parse(readFileSync(manifest)).base !== base)
    throw Error("Existing control source has different provenance")
} else {
  mkdirSync(source, { recursive: true })
  execFileSync(
    "git",
    [
      "archive",
      "--format=tar",
      `--output=${resolve(scratch, "control.tar")}`,
      base,
    ],
    { cwd: lane },
  )
  execFileSync("tar", ["-xf", resolve(scratch, "control.tar"), "-C", source])
}
const install = spawnSync("pnpm install", {
  cwd: source,
  stdio: "inherit",
  shell: true,
})
if (install.status !== 0) throw Error("Control install failed")
for (const file of [
  "packages/core/src/wasm/engine.wasm",
  "app/public/soundfonts/MuseScore_General-0.2.0.sf3",
]) {
  const to = resolve(source, file)
  mkdirSync(resolve(to, ".."), { recursive: true })
  copyFileSync(resolve(lane, file), to)
}
const sourceDiff = execFileSync(
  "git",
  ["diff", base, "--", "packages/core", "packages/engine-wasm"],
  { cwd: lane, encoding: "utf8" },
)
if (sourceDiff.trim()) throw Error("Control/candidate core source differs")
writeFileSync(
  manifest,
  JSON.stringify(
    {
      base,
      candidate: execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: lane,
        encoding: "utf8",
      }).trim(),
      lane,
      control: source,
      wasmSHA256: createHash("sha256")
        .update(
          readFileSync(resolve(lane, "packages/core/src/wasm/engine.wasm")),
        )
        .digest("hex"),
      preparedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
)
console.log("Control prepared at", base)
