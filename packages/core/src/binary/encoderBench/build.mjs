import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { isAbsolute, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const repo = resolve(import.meta.dirname, "../../../../../"),
  scripts = resolve(repo, "app/src/services/batchBench")
const base = process.argv[2]
if (!base || !process.env.COLD_BENCH_OUT)
  throw Error(
    "Usage: COLD_BENCH_OUT=<external scratch> node build.mjs <exact baseline commit>",
  )
const scratch = resolve(process.env.COLD_BENCH_OUT),
  within = relative(repo, scratch)
if (!within || (!within.startsWith("..") && !isAbsolute(within)))
  throw Error("Outputs must be outside repository")
const git = (args) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim()
if (git(["status", "--porcelain"]))
  throw Error("Use a clean committed checkout")
const runtimeChanges = git([
  "diff",
  "--name-only",
  base,
  "--",
  "app/src",
  "packages/core/src",
])
  .split("\n")
  .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
  .filter(
    (f) => !f.includes(".test.") && f !== "packages/core/src/binary/values.ts",
  )
if (runtimeChanges.length)
  throw Error(
    "Other runtime changes confound writer comparison: " +
      runtimeChanges.join(", "),
  )
mkdirSync(scratch, { recursive: true })
const baseline = execFileSync(
  "git",
  ["show", `${base}:packages/core/src/binary/values.ts`],
  { cwd: repo },
)
writeFileSync(resolve(scratch, "baseline-values.ts"), baseline)
const source = {
  base,
  candidate: git(["rev-parse", "HEAD"]),
  lane: repo,
  controlMethod:
    "Main-thread values.ts only is replaced in-memory by git show exact base; both variants retain identical candidate worker bundles and the same native artifact",
  baselineValuesSHA256: createHash("sha256").update(baseline).digest("hex"),
  wasmSHA256: createHash("sha256")
    .update(readFileSync(resolve(repo, "packages/core/src/wasm/engine.wasm")))
    .digest("hex"),
}
writeFileSync(resolve(scratch, "source.json"), JSON.stringify(source, null, 2))
for (const [variant, repo] of [
  ["baseline", source.lane],
  ["candidate", source.lane],
]) {
  const require = createRequire(resolve(repo, "app/package.json")),
    { build } = await import(pathToFileURL(require.resolve("vite")).href)
  for (const backend of ["typescript"]) {
    const aliases = [
      {
        find: "__cold_probe",
        replacement: resolve(import.meta.dirname, "probe.mjs"),
      },
      {
        find: "__batch_sender",
        replacement: resolve(repo, "app/src/services/batchTransport.ts"),
      },
      {
        find: "__batch_snapshot",
        replacement: resolve(repo, "app/src/services/snapshotExportPatch.ts"),
      },
      {
        find: "@midiseq/core",
        replacement: resolve(repo, "packages/core/src/index.ts"),
      },
      ...[
        ["model", "app/src/performance/boundary/model.ts"],
        ["step", "app/src/services/StepWork.ts"],
        ["midi", "app/src/services/MidiExporter.ts"],
        ["round", "app/src/services/RoundPreviewer.ts"],
        ["audio", "app/src/services/AudioRenderer.ts"],
        ["runner", "app/src/services/stepWorkRunner.ts"],
        ["timeline", "app/src/audio/renderAudio.ts"],
        ["resident", "app/src/services/residentBatchEngine.ts"],
      ].map(([name, path]) => ({
        find: `__batch_${name}`,
        replacement: resolve(repo, path),
      })),
      { find: "__batch_probe", replacement: resolve(scripts, "probe.mjs") },
      {
        find: "__batch_factory",
        replacement: resolve(scripts, "factory-candidate.mjs"),
      },
      {
        find: /^__batch_wasm/,
        replacement: resolve(repo, "packages/core/src/wasm/engine.wasm"),
      },
    ]
    await build({
      configFile: resolve(repo, "app/vite.config.ts"),
      root: resolve(repo, "app"),
      base: `/${variant}-${backend}/edit/`,
      resolve: { alias: aliases },
      define: {
        "import.meta.env.VITE_PLAYBACK_ENGINE": JSON.stringify(""),
        "import.meta.env.VITE_BATCH_ENGINE": JSON.stringify(
          backend === "wasm" ? "wasm" : "",
        ),
        __BATCH_VARIANT__: JSON.stringify(variant),
      },
      plugins: [
        {
          name: "scratch-batch-probe-only",
          enforce: "pre",
          transform(source, id) {
            const file = id.replaceAll("\\", "/")
            if (variant === "baseline" && file.endsWith("/binary/values.ts"))
              return readFileSync(
                resolve(scratch, "baseline-values.ts"),
                "utf8",
              )

            if (
              id.replaceAll("\\", "/") !==
              resolve(repo, "app/src/index.tsx").replaceAll("\\", "/")
            )
              return
            if (!source.includes("const rootStore = new RootStore()"))
              throw Error("RootStore hook changed")
            return `import {attachColdProbe} from "__cold_probe";import {attachBatchBench} from "__batch_probe";\n${source}\nattachBatchBench(rootStore);attachColdProbe();`
          },
        },
      ],
      build: {
        outDir: resolve(scratch, `build/${variant}-${backend}/edit`),
        emptyOutDir: true,
        minify: true,
        sourcemap: false,
      },
    })
  }
}
