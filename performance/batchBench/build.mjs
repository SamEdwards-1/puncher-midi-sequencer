import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

if (!process.env.BATCH_BENCH_OUT)
  throw Error("Set BATCH_BENCH_OUT to the prepared scratch directory")
const scripts = import.meta.dirname,
  scratch = resolve(process.env.BATCH_BENCH_OUT),
  source = JSON.parse(readFileSync(resolve(scratch, "source.json")))
for (const [variant, repo] of [
  ["control", source.control],
  ["candidate", source.lane],
]) {
  const require = createRequire(resolve(repo, "app/package.json")),
    { build } = await import(pathToFileURL(require.resolve("vite")).href)
  for (const backend of ["typescript", "wasm"]) {
    const aliases = [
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
        replacement: resolve(scripts, `factory-${variant}.mjs`),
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
            if (
              id.replaceAll("\\", "/") !==
              resolve(repo, "app/src/index.tsx").replaceAll("\\", "/")
            )
              return
            if (!source.includes("const rootStore = new RootStore()"))
              throw Error("RootStore hook changed")
            return `import {attachBatchBench} from "__batch_probe";\n${source}\nattachBatchBench(rootStore);`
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
