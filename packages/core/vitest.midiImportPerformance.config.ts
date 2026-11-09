import { defineConfig } from "vitest/config"

// Reuse the full integration case and its original measurement window.
export default defineConfig({
  test: {
    include: ["src/file/midiImport.test.ts"],
    testNamePattern: "reads and deals a file of 150,000 notes",
    env: { MIDISEQ_MIDI_IMPORT_PERFORMANCE: "1" },
  },
})
