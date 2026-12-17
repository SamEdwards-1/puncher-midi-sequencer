import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

type Processor = {
  process(inputs: unknown[], outputs: Float32Array[][]): boolean
}

const SAMPLE_RATE = 48000

// Runs the worklet's source against a stand-in for the audio thread's
// globals, then registers a processor through it as spessasynth does.
const setup = () => {
  const postMessage = vi.fn()
  const rendered = vi.fn(() => true)
  let Wrapped: (new () => Processor) | null = null
  vi.stubGlobal("sampleRate", SAMPLE_RATE)
  vi.stubGlobal("currentFrame", 4800)
  vi.stubGlobal(
    "registerProcessor",
    (_: string, wrapped: new () => Processor) => {
      Wrapped = wrapped
    },
  )
  new Function(
    readFileSync(join(import.meta.dirname, "missedBlocks.worklet.js"), "utf8"),
  )()
  const register = (
    globalThis as unknown as {
      registerProcessor: (name: string, processor: unknown) => void
    }
  ).registerProcessor
  register(
    "synth",
    class {
      port = { postMessage }
      process() {
        return rendered()
      }
    },
  )
  const processor = new (Wrapped as unknown as new () => Processor)()
  const block = (frame: number) => {
    vi.stubGlobal("currentFrame", frame)
    return processor.process([], [[new Float32Array(128)]])
  }
  return { block, postMessage, rendered }
}

afterEach(() => vi.unstubAllGlobals())

describe("missedBlocks.worklet", () => {
  it("says nothing while no audio is missed", () => {
    const { block, postMessage, rendered } = setup()
    for (let i = 0; i < 4; i++) {
      expect(block(4800 + i * 128)).toBe(true)
    }
    expect(rendered).toHaveBeenCalledTimes(4)
    expect(postMessage).not.toHaveBeenCalled()
  })

  it("adds up the audio skipped after a slow first block and a later stall", () => {
    const { block, postMessage } = setup()
    block(4800)
    // 4800 frames, 100 ms, gone while the first block rendered
    block(4928 + 4800)
    block(4928 + 4800 + 128)
    // and 480 more, 10 ms, later on
    block(4928 + 4800 + 256 + 480)

    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "missedBlocks", seconds: 0.1 },
      { type: "missedBlocks", seconds: 0.11 },
    ])
  })
})
