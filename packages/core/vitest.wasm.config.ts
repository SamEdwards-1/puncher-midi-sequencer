import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["src/engine/**/*.test.ts", "src/file/midiExport.test.ts"],
    setupFiles: ["src/wasm/engineTestSetup.ts"],
  },
})
