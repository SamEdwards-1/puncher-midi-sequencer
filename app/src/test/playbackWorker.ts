import type { createPlaybackWorker } from "../services/PlaybackWorker"
import { PlaybackRunner } from "../services/playbackRunner"

// Synchronous wire for timeline tests only. Production never imports this
// module and never falls back to rendering on the page's thread.
export const createTestPlaybackWorker: typeof createPlaybackWorker = (
  patch,
  seed,
) => {
  const runner = new PlaybackRunner()
  runner.command({ kind: "init", patch, seed })
  return {
    command: (command) => runner.command(command),
    render: (window, received) => received(runner.window(window)),
    cancel: () => false,
    dispose: () => runner.dispose(),
  }
}
