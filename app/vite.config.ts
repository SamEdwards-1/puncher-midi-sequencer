import { createServer } from "node:net"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { bundleBudget } from "./scripts/bundleBudget.ts"
import { savedThemesPlugin } from "./scripts/savedThemes.ts"
import { tagManager } from "./scripts/tagManager.ts"
import { themeEditor } from "./scripts/themeEditor.ts"
import { uiFont } from "./scripts/uiFont.ts"

// the app's own types are the browser's; the dev server needs PORT
declare const process: { env: Record<string, string | undefined> }

const DEFAULT_PORT = 3000
const PORTS_TO_TRY = 50

/**
 * Whether a port is free on one address.
 *
 * Windows keeps the two address families apart: a server on the IPv6
 * wildcard doesn't stop a bind on IPv4. Vite checks one of them, so a port
 * another program already answers on can look free, and two servers end up
 * claiming it — with the browser reaching whichever one localhost resolves
 * to. A port only counts as free here when it is free on both.
 */
const isFree = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const probe = createServer()
    probe.once("error", () => resolve(false))
    probe.once("listening", () => probe.close(() => resolve(true)))
    probe.listen({ port, host, exclusive: true })
  })

const findPort = async (from: number): Promise<number> => {
  for (let port = from; port < from + PORTS_TO_TRY; port++) {
    if ((await isFree(port, "0.0.0.0")) && (await isFree(port, "::"))) {
      return port
    }
  }
  return from
}

export default defineConfig(async ({ command }) => {
  // A port handed to us is used exactly as given: whatever set it is about to
  // open a browser there. Ours is only a preference.
  const chosen = process.env.PORT
  const port =
    chosen === undefined ? await findPort(DEFAULT_PORT) : Number(chosen)

  return {
    base: command === "build" ? "/edit/" : "/",
    plugins: [
      themeEditor(),
      savedThemesPlugin(
        fileURLToPath(new URL("src/theme/themes", import.meta.url)),
      ),
      react(),
      tailwindcss(),
      uiFont(),
      tagManager("GTM-TGX7SPN4"),
      // Sizes are reference figures, reported but never fatal; only
      // notInitial fails the build (see scripts/bundleBudget.ts).
      // a few percent over the build of 2026-10-11, with the pattern editor
      // overhaul (#167) in: 758.4 kB of first-download code, up from 722.1
      // kB on 2026-10-01, 229.4 kB gzipped
      bundleBudget({
        initial: { bytes: 780_000, gzip: 236_000 },
        // a few percent over the page once booksss was served as a file of
        // its own again and only preloaded from the head (#240): 1.8 kB,
        // 0.9 kB gzipped
        page: { bytes: 1_900, gzip: 1_000 },
        notInitial: [
          "@breezystack/lamejs",
          "wav-encoder",
          "spessasynth_core",
          "spessasynth_lib",
          "stb-vorbis",
        ],
        files: { "renderAudio.worker": 480_000 },
      }),
    ],
    build: {
      sourcemap: true,
      rolldownOptions: {
        output: {
          // Keep startup code together instead of duplicating chunk wrappers
          // and preload tags for shared modules. Deferred features stay apart.
          codeSplitting: {
            groups: [{ name: "initial", tags: ["$initial" as const] }],
          },
        },
      },
    },
    worker: {
      // an ES module worker can split off the code only some renders need,
      // which an IIFE one, the default, inlines back into itself
      format: "es" as const,
    },
    server: {
      port,
      strictPort: chosen !== undefined,
      watch: {
        // the watcher gives every file its own handle, and on Windows setting
        // those up holds the server up while the first page loads. Tests and
        // stories are never served here: Vitest and Storybook watch their own.
        ignored: [
          "**/*.test.ts",
          "**/*.test.tsx",
          "**/*.stories.tsx",
          "**/src/test/**",
        ],
      },
    },
    resolve: {
      dedupe: ["react", "react-dom"],
    },
    optimizeDeps: {
      // the core package is workspace source; pre-bundling it serves stale
      // copies after it changes
      exclude: ["@midiseq/core"],
      // only the render worker and what it loads import these, and the
      // dependency scan doesn't follow workers: left to be found when the
      // first render starts, they're optimized then and the page reloaded
      // under it.
      include: ["spessasynth_core", "wav-encoder", "@breezystack/lamejs"],
    },
  }
})
