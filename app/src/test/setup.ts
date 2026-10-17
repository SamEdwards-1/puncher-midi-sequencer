import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { configure } from "mobx"
import { afterEach, beforeAll, vi } from "vitest"
import { cacheComputedStyles } from "./computedStyles"

vi.mock("../services/PlaybackWorker", async (original) => ({
  ...(await original<object>()),
  createPlaybackWorker: (await import("./playbackWorker"))
    .createTestPlaybackWorker,
}))

// Match the app's MobX configuration in src/index.tsx
configure({
  enforceActions: "never",
})

beforeAll(() => {
  Object.defineProperty(globalThis.navigator, "language", {
    value: "en",
    writable: true,
  })
})

// jsdom has no canvas: drawing is skipped, as it is when a context can't be
// had, rather than jsdom saying so on every render
HTMLCanvasElement.prototype.getContext = () => null

cacheComputedStyles()

// Testing Library unmounts after each test only when it sees a global
// afterEach at import time, which vmThreads on CI did not give it: rendered
// trees then piled up across tests. Unmount explicitly.
afterEach(cleanup)
