import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const repo = fileURLToPath(new URL("../../", import.meta.url))
const root = fileURLToPath(new URL("./", import.meta.url))
const out = process.argv[process.argv.indexOf("--out") + 1]
if (!process.argv.includes("--out") || !out)
  throw new Error(
    "Usage: node performance/boundary/build.mjs --out <scratch-directory>",
  )
const result = spawnSync(process.execPath, ["scripts/build-engine-wasm.mjs"], {
  cwd: repo,
  stdio: "inherit",
})
if (result.status !== 0) process.exit(result.status ?? 1)
const require = createRequire(
  new URL("../../app/package.json", import.meta.url),
)
const { build } = await import(pathToFileURL(require.resolve("vite")).href)
for (const backend of ["typescript", "wasm"]) {
  await build({
    configFile: false,
    base: "./",
    root,
    publicDir: false,
    resolve: {
      alias: { "@midiseq/core": resolve(repo, "packages/core/src/index.ts") },
    },
    define: {
      "import.meta.env.VITE_PLAYBACK_ENGINE": JSON.stringify(backend),
      "import.meta.env.VITE_BATCH_ENGINE": JSON.stringify(backend),
    },
    worker: { format: "es" },
    build: {
      outDir: resolve(out, backend),
      emptyOutDir: true,
      minify: true,
      sourcemap: false,
    },
  })
}

if (process.argv.includes("--app"))
  for (const backend of ["typescript", "wasm"]) {
    await build({
      configFile: resolve(repo, "app/vite.config.ts"),
      root: resolve(repo, "app"),
      base: `/app-${backend}/edit/`,
      define: {
        "import.meta.env.VITE_PLAYBACK_ENGINE": JSON.stringify(backend),
        "import.meta.env.VITE_BATCH_ENGINE": JSON.stringify(backend),
      },
      plugins: [
        {
          name: "boundary-app-stress-only",
          enforce: "pre",
          transform(source, id) {
            if (
              id.replaceAll("\\", "/") !==
              resolve(repo, "app/src/index.tsx").replaceAll("\\", "/")
            )
              return
            if (!source.includes("const rootStore = new RootStore()"))
              throw new Error("App store benchmark hook changed")
            return `import { attachAppStress } from "./performance/boundary/appStress";\n${source}\nattachAppStress(rootStore)\n`
          },
        },
      ],
      build: {
        outDir: resolve(out, `app-${backend}/edit`),
        emptyOutDir: true,
        sourcemap: false,
        minify: true,
      },
    })
  }
