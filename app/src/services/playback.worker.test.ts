import {
  type BinaryCommand,
  createDefaultPatch,
  createEngine,
  encodeBinaryMessage,
} from "@midiseq/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  type PlaybackCommand,
  type PlaybackMessage,
  type PlaybackReply,
} from "./playbackProtocol"
import { playbackRecord } from "./playbackWire"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.doUnmock("@midiseq/core")
  vi.resetModules()
})
describe("playback worker initialization ordering", () => {
  for (const backend of ["typescript", "wasm"] as const) {
    it(`${backend} serializes startup, edits, pause/resume and render while ignoring the batch flag`, async () => {
      vi.stubEnv("VITE_BATCH_ENGINE", "wasm")
      vi.stubEnv("VITE_PLAYBACK_ENGINE", backend === "wasm" ? "wasm" : "")
      let initialized: (value: { createEngine: typeof createEngine }) => void =
        () => {}
      const load = vi.fn(
        () =>
          new Promise<{ createEngine: typeof createEngine }>((resolve) => {
            initialized = resolve
          }),
      )
      vi.doMock("@midiseq/core", async (original) => ({
        ...(await original<object>()),
        loadWasmRuntime: load,
      }))
      const replies: PlaybackReply[] = []
      const worker = {
        onmessage: (_event: { data: PlaybackMessage }) => {},
        postMessage: (reply: PlaybackReply) => replies.push(reply),
      }
      vi.stubGlobal("self", worker)
      await import("./playback.worker")
      const patch = createDefaultPatch()
      patch.steps[0].notes = [60]
      const commands: (
        | PlaybackCommand
        | {
            kind: "render"
            window: {
              now: number
              anchorTime: number
              anchorBeat: number
              tempo: number
              lookaheadMs: number
              budget: number
            }
          }
      )[] = [
        { kind: "init", patch, seed: 3 },
        { kind: "start", from: null },
        { kind: "actions", actions: { hold: true } },
        { kind: "pause" },
        { kind: "resume" },
        {
          kind: "render",
          window: {
            now: 1000,
            anchorTime: 1000,
            anchorBeat: 0,
            tempo: 120,
            lookaheadMs: 100,
            budget: 1024,
          },
        },
      ]
      const records: BinaryCommand[] = commands.map((command) =>
        command.kind === "render"
          ? { kind: "window", ...command.window }
          : playbackRecord(command),
      )
      worker.onmessage({
        data: encodeBinaryMessage({
          kind: "commands",
          sequence: 1,
          revision: 1,
          run: 0,
          job: null,
          engine: 0,
          records,
        }),
      })
      if (backend === "wasm") {
        expect(replies).toEqual([])
        initialized({ createEngine })
      }
      await vi.waitFor(() =>
        expect(replies.some((reply) => reply.kind === "batch")).toBe(true),
      )
      expect(load).toHaveBeenCalledTimes(backend === "wasm" ? 1 : 0)
      expect(replies[0]).toMatchObject({ kind: "ready", backend })
      const batch = replies.find((reply) => reply.kind === "batch")
      expect(batch).toMatchObject({
        sequence: 1,
        revision: 1,
        run: 0,
        batch: { toBeat: 0.2, rounds: [{ from: { actions: { hold: true } } }] },
      })
    })
  }
  it("rejects oversized record batches before constructing a resident engine", async () => {
    const factory = vi.fn(createEngine)
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      createEngine: factory,
    }))
    const replies: PlaybackReply[] = []
    const worker = {
      onmessage: (_event: { data: PlaybackMessage }) => {},
      postMessage: (reply: PlaybackReply) => replies.push(reply),
    }
    vi.stubGlobal("self", worker)
    await import("./playback.worker")
    worker.onmessage({
      data: encodeBinaryMessage({
        kind: "commands",
        sequence: 1,
        revision: 1,
        run: 0,
        job: null,
        engine: 0,
        records: [
          { kind: "create", patch: createDefaultPatch(), options: { seed: 1 } },
          ...Array.from(
            { length: 512 },
            (): BinaryCommand => ({ kind: "controls" }),
          ),
        ],
      }),
    })
    await vi.waitFor(() =>
      expect(replies.some((reply) => reply.kind === "error")).toBe(true),
    )
    expect(factory).not.toHaveBeenCalled()
  })
  it("reports opted-in initialization failure without replaying queued commands", async () => {
    vi.stubEnv("VITE_PLAYBACK_ENGINE", "wasm")
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => {
        throw new Error("initialization failed")
      },
    }))
    const postMessage = vi.fn()
    vi.stubGlobal("self", { postMessage })
    await import("./playback.worker")
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith({
        kind: "error",
        message: "initialization failed",
      }),
    )
  })
})
