import type { AudioRenderRequest } from "../audio/audioExport"
import { renderAudio } from "../audio/renderAudio"

self.postMessage({ type: "ready" })
self.onmessage = async ({ data }: MessageEvent<AudioRenderRequest>) => {
  const stages: Record<string, number> = {}
  let bytes = 0
  const start = performance.now()
  try {
    // Discard encoded output: isolates compute from disk, Blob and transfer.
    await renderAudio(
      data,
      async (piece) => {
        bytes += piece.length
      },
      undefined,
      (stage, ms) => {
        stages[stage] = (stages[stage] ?? 0) + ms
      },
    )
    self.postMessage({
      type: "done",
      ms: performance.now() - start,
      stages,
      bytes,
    })
  } catch (error) {
    self.postMessage({ type: "error", error: String(error) })
  }
}
