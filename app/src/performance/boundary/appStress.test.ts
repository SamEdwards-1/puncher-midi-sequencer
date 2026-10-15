import { createDemoPatch } from "@midiseq/core"
import { afterEach, expect, it, vi } from "vitest"
import type RootStore from "../../stores/RootStore"
import { attachAppStress } from "./appStress"
import { liveSnapshotReply } from "./transportObservation.fixtures"

function packet(tags = [18], revision = 1, run = 0, sequence = revision) {
  const buffer = new ArrayBuffer(64 + tags.length * 16),
    view = new DataView(buffer)
  view.setUint32(0, 0x4251534d, true)
  view.setUint16(4, 1, true)
  view.setUint16(6, 1, true)
  view.setUint32(8, buffer.byteLength, true)
  view.setUint32(12, tags.length, true)
  for (const [at, value] of [
    [16, sequence],
    [24, revision],
    [32, run],
    [40, -1],
    [48, 0],
  ])
    view.setFloat64(at, value, true)
  tags.forEach((tag, i) => {
    view.setUint16(64 + i * 16, tag, true)
    view.setUint32(68 + i * 16, 8, true)
  })
  return buffer
}
type Result = {
  traffic: {
    playbackMessages: number
    revisionLagHighWater: number
    staleReplies: number
    transport: Record<string, unknown>
  }
}
async function capture(
  send: (worker: Worker, edit: number) => void,
  edits = 1,
  reply?: (emit: (data: unknown) => void, posted: number) => void,
  startupSend?: (worker: Worker) => void,
) {
  vi.useFakeTimers()
  const posted: { data: unknown; options: unknown }[] = []
  class Native {
    private listener: ((event: { data: unknown }) => void) | undefined
    addEventListener(
      _type: string,
      listener: (event: { data: unknown }) => void,
    ) {
      this.listener = listener
    }
    postMessage(
      data: unknown,
      options?: Transferable[] | StructuredSerializeOptions,
    ) {
      posted.push({ data, options })
      structuredClone(data, {
        transfer: Array.isArray(options) ? options : (options?.transfer ?? []),
      })
      const count = posted.length
      queueMicrotask(() => reply?.((data) => this.listener?.({ data }), count))
    }
  }
  vi.stubGlobal("Worker", Native)
  let worker: Worker,
    patch = createDemoPatch(),
    edit = 0
  const store = {
    get patch() {
      return patch
    },
    set patch(value) {
      patch = value
      if (worker) send(worker, ++edit)
    },
  }
  const metrics = { batches: 0, dropped: 0, failures: 0, backend: "typescript" }
  const stats = { reset() {}, report: () => ({ failures: 0, ticks: 0 }) }
  const root = {
    autoSave: { stop() {} },
    sequencerStore: store,
    player: {
      seed: 17,
      stats,
      roundStats: stats,
      workerMetrics: metrics,
      workerError: null,
      isPlaying: true,
      isPaused: false,
      stop() {},
      play() {
        worker = new Worker(
          new URL("/assets/playback.worker-test.js", location.href),
        )
        startupSend?.(worker)
        metrics.batches++
      },
    },
  } as unknown as RootStore
  attachAppStress(root)
  const run = (
    window as unknown as {
      boundaryAppStress: {
        run(points: number, edits: number, cadence: number): Promise<Result>
      }
    }
  ).boundaryAppStress.run(2, edits, 1)
  const result = run.then(
    (value) => ({ value }),
    (error) => ({ error }),
  )
  await vi.advanceTimersByTimeAsync(2000)
  return { outcome: await result, posted }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it.each([
  false,
  true,
])("counts binary patch packets before detachment and preserves native dispatch (unsupported=%s)", async (unsupported) => {
  const { outcome, posted } = await capture((worker) => {
    const buffer = packet([unsupported ? 999 : 18])
    worker.postMessage(buffer, [buffer])
  })
  expect(posted).toHaveLength(1)
  expect((posted[0].data as ArrayBuffer).byteLength).toBe(0)
  if (unsupported)
    expect("error" in outcome ? String(outcome.error) : "").toMatch(
      /Unsupported playback transport/,
    )
  else
    expect(
      "value" in outcome ? outcome.value.traffic : undefined,
    ).toMatchObject({
      playbackMessages: 1,
      transport: {
        binaryPackets: 1,
        binaryBytes: 80,
        detachedBinaryPackets: 1,
      },
    })
})
it("counts mixed binary command records once per packet with structured transfer options", async () => {
  let options: StructuredSerializeOptions | undefined
  const { outcome, posted } = await capture((worker) => {
    const buffer = packet([3, 22, 18, 23, 10])
    options = { transfer: [buffer] }
    worker.postMessage(buffer, options)
  })
  expect(posted).toHaveLength(1)
  expect(posted[0].options).toBe(options)
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    playbackMessages: 1,
    transport: {
      binaryPackets: 1,
      commandRecords: 5,
      patchCommands: 3,
      renderCommands: 1,
      binaryBytes: 144,
      detachedBinaryPackets: 1,
      commandTags: { 3: 1, 22: 1, 18: 1, 23: 1, 10: 1 },
    },
  })
})
it("uses matching control acknowledgements for binary revision lag", async () => {
  const { outcome } = await capture(
    (worker, edit) => {
      const buffer = packet([22], edit)
      worker.postMessage(buffer, [buffer])
    },
    3,
    (emit, edit) =>
      emit({ kind: "ack", sequence: edit, revision: edit, run: 0 }),
  )
  expect(
    "value" in outcome ? outcome.value.traffic.revisionLagHighWater : undefined,
  ).toBe(1)
})
it("keeps obsolete-run replies from poisoning current revision lag", async () => {
  const { outcome } = await capture(
    (worker, edit) => {
      const buffer = packet([22], edit, edit === 1 ? 0 : 1)
      worker.postMessage(buffer, [buffer])
    },
    3,
    (emit, edit) => {
      if (edit === 2)
        emit({ kind: "batch", sequence: 1, revision: 999, run: 0 })
    },
  )
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    revisionLagHighWater: 3,
    transport: { runMismatchReplies: 1 },
  })
})
it("retains the last object patch size surrogate across later control and render packets", async () => {
  const patch = {
    version: 1,
    sequence: 1,
    revision: 1,
    run: 0,
    command: { kind: "patch", patch: { name: "kept patch surrogate" } },
  }
  const { outcome } = await capture((worker) => {
    worker.postMessage(patch)
    worker.postMessage({
      version: 1,
      sequence: 2,
      revision: 1,
      run: 0,
      command: { kind: "actions", actions: { hold: true } },
    })
    worker.postMessage({
      version: 1,
      sequence: 3,
      revision: 1,
      run: 0,
      command: { kind: "render", window: {} },
    })
  })
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    playbackMessages: 3,
    transport: {
      objectPackets: 3,
      commandRecords: 3,
      patchCommands: 1,
      renderCommands: 1,
      lastObjectPatchPacketJSONShapeBytes: new TextEncoder().encode(
        JSON.stringify(patch),
      ).byteLength,
    },
  })
})

it("observes binary reply records with their own bytes and matching identity", async () => {
  const { outcome } = await capture(
    (worker) => {
      const buffer = packet([18])
      worker.postMessage(buffer, [buffer])
    },
    1,
    (emit) => {
      const reply = packet([32, 41])
      new DataView(reply).setUint16(6, 2, true)
      emit(reply)
    },
  )
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    transport: {
      binaryPackets: 1,
      binaryReplies: 1,
      replyRecords: 2,
      replyBinaryBytes: 96,
      replyTags: { 32: 1, 41: 1 },
    },
  })
})
it.each([
  "magic",
  "length",
  "count",
  "identity",
  "padding",
  "reply-tag",
])("rejects malformed %s observation after forwarding the original packet", async (corruption) => {
  const { outcome, posted } = await capture(
    (worker) => {
      const buffer = packet([18]),
        view = new DataView(buffer)
      if (corruption === "magic") view.setUint32(0, 0, true)
      if (corruption === "length") view.setUint32(68, 999, true)
      if (corruption === "count") view.setUint32(12, 513, true)
      if (corruption === "identity") view.setFloat64(16, Infinity, true)
      if (corruption === "padding") {
        view.setUint32(68, 7, true)
        view.setUint8(79, 1)
      }
      worker.postMessage(buffer, [buffer])
    },
    1,
    (emit) => {
      if (corruption === "reply-tag") {
        const reply = packet([999])
        new DataView(reply).setUint16(6, 2, true)
        emit(reply)
      }
    },
  )
  expect(posted).toHaveLength(1)
  expect((posted[0].data as ArrayBuffer).byteLength).toBe(0)
  expect("error" in outcome ? String(outcome.error) : "").toMatch(
    /Unsupported playback transport/,
  )
})
it("does not evaluate accessor transport metadata ahead of native clone", async () => {
  let reads = 0
  const { outcome, posted } = await capture((worker) => {
    worker.postMessage({
      sequence: 1,
      revision: 1,
      run: 0,
      command: {
        get kind() {
          reads++
          return "patch"
        },
        patch: {},
      },
    })
  })
  expect(posted).toHaveLength(1)
  expect(reads).toBe(1)
  expect("error" in outcome ? String(outcome.error) : "").toMatch(
    /Unsupported playback transport/,
  )
})

it("rejects unsupported startup traffic even when active edits are supported", async () => {
  const { outcome, posted } = await capture(
    (worker) => {
      const buffer = packet([18])
      worker.postMessage(buffer, [buffer])
    },
    1,
    undefined,
    (worker) => {
      const buffer = packet([999])
      worker.postMessage(buffer, [buffer])
    },
  )
  expect(posted).toHaveLength(2)
  expect("error" in outcome ? String(outcome.error) : "").toMatch(
    /Unsupported playback transport/,
  )
})
it("rejects a wrong-revision acknowledgement without hiding lag or releasing pending identity", async () => {
  const { outcome } = await capture(
    (worker, edit) => {
      const buffer = packet([22], edit)
      worker.postMessage(buffer, [buffer])
    },
    3,
    (emit, edit) => {
      if (edit === 2) emit({ kind: "ack", sequence: 1, revision: 999, run: 0 })
    },
  )
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    revisionLagHighWater: 3,
    transport: { pendingBinaryPacketHighWater: 3, identityMismatchReplies: 1 },
  })
})

it.each([
  0, 1, 2,
])("observes app-stress MSQR mode%s frames without snapshot graph materialization", async (mode) => {
  const reply = liveSnapshotReply(mode),
    bytes = reply.byteLength,
    { outcome, posted } = await capture(
      (worker) => {
        const request = packet([18, 10])
        worker.postMessage(request, [request])
      },
      1,
      (emit) => emit(reply),
    )
  expect(posted).toHaveLength(1)
  expect("value" in outcome ? outcome.value.traffic : undefined).toMatchObject({
    transport: {
      binaryReplies: 1,
      replyBinaryBytes: bytes,
      replySnapshotFrames: 1,
      replySnapshotRounds: 1,
    },
  })
})
it("fails app capture on an unsupported inner MSQR version while preserving original command transfer", async () => {
  const { outcome, posted } = await capture(
    (worker) => {
      const request = packet([18, 10])
      worker.postMessage(request, [request])
    },
    1,
    (emit) => emit(liveSnapshotReply(0, 99)),
  )
  expect(posted).toHaveLength(1)
  expect((posted[0].data as ArrayBuffer).byteLength).toBe(0)
  expect("error" in outcome ? String(outcome.error) : "").toMatch(
    /Unsupported playback transport/,
  )
})
