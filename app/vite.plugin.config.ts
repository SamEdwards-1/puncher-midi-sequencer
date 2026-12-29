// The VST3 plugin editor's build (issue #425): `pnpm --dir app build:plugin`
// writes app/dist-plugin/ (gitignored), which #426 copies into the plugin
// bundle; `pnpm --dir app dev:plugin` serves it with the fake native bridge.
//
// Deliberately apart from vite.config.ts, and must stay so:
// - entry plugin.html → src/plugin/main.tsx, never index.html;
// - base "./" in the build: the webview loads the files from disk, so every
//   URL is relative (chunks, the UI font, worker files);
// - publicDir false: the browser's public/ holds the SoundFonts, icons and
//   the web manifest, most of which the editor may not ship. Only what it
//   needs is staged, by name (STAGED below): the auditions' one SoundFont
//   (#466, pluginBundleCheck's AUDITION_FILES) among them, which build:plugin
//   fetches first and the dev server serves from public/;
// - no tagManager (analytics) and analytics.ts swapped for a no-op;
// - pluginBundleCheck fails the build if audio code beyond the audition
//   synth, another SoundFont, the browser player or analytics reach the
//   page or any worker.
import { copyFileSync, createReadStream, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import {
  AUDITION_FILES,
  pluginBundleCheck,
} from "./scripts/pluginBundleCheck.ts"
import { savedThemesPlugin } from "./scripts/savedThemes.ts"
import { uiFont } from "./scripts/uiFont.ts"

declare const process: { env: Record<string, string | undefined> }

const APP = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(APP, "dist-plugin")
const ANALYTICS = resolve(APP, "src/services/analytics.ts")
const NO_ANALYTICS = resolve(APP, "src/plugin/noAnalytics.ts")

// public/ files the editor does need, copied by name into the output
const STAGED = [
  "THIRD-PARTY-NOTICES.txt",
  "fonts/Geist-LICENSE.txt",
  ...AUDITION_FILES,
]

/** Resolves every import of services/analytics.ts to the no-op module. */
const noAnalytics = (): Plugin => ({
  name: "puncher-plugin-no-analytics",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!source.includes("analytics")) return null
    const resolved = await this.resolve(source, importer, {
      ...options,
      skipSelf: true,
    })
    return resolved !== null && resolve(resolved.id) === ANALYTICS
      ? NO_ANALYTICS
      : null
  },
})

/** In dev, the server's root page is the editor, not the browser app. */
const servePluginPage = (): Plugin => ({
  name: "puncher-plugin-serve-page",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const [path, query] = (request.url ?? "/").split("?")
      if (path === "/" || path === "/index.html")
        request.url = `/plugin.html${query === undefined ? "" : `?${query}`}`
      // the staged files, as the bundle serves them beside the page
      const staged = STAGED.find((file) => path === `/${file}`)
      if (staged !== undefined) {
        createReadStream(resolve(APP, "public", staged)).pipe(response)
        return
      }
      next()
    })
  },
})

const stagePublicFiles = (): Plugin => ({
  name: "puncher-plugin-stage-files",
  apply: "build",
  closeBundle() {
    for (const file of STAGED) {
      const to = resolve(OUT_DIR, file)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(resolve(APP, "public", file), to)
    }
  },
})

export default defineConfig(({ command }) => ({
  root: APP,
  base: command === "build" ? "./" : "/",
  publicDir: false,
  plugins: [
    noAnalytics(),
    servePluginPage(),
    savedThemesPlugin(resolve(APP, "src/theme/themes")),
    react(),
    tailwindcss(),
    uiFont(),
    pluginBundleCheck(),
    stagePublicFiles(),
  ],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: true,
    // an editor read from disk: no modulepreload polyfill fetches
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: resolve(APP, "plugin.html"),
    },
  },
  worker: {
    format: "es" as const,
    plugins: () => [noAnalytics(), pluginBundleCheck()],
  },
  server: {
    port: Number(process.env.PORT ?? 3100),
    strictPort: process.env.PORT !== undefined,
  },
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  optimizeDeps: {
    // the core package is workspace source; pre-bundling serves stale copies
    exclude: ["@midiseq/core"],
    entries: ["plugin.html"],
  },
}))
