import { afterEach, expect, it, vi } from "vitest"
import { observeLiveWorkers } from "./live"
import { liveSnapshotReply } from "./transportObservation.fixtures"

function packet(tags: number[], revision = 1) {
  const data = new ArrayBuffer(64 + tags.length * 16),
    view = new DataView(data)
  view.setUint32(0, 0x4251534d, true)
  view.setUint16(4, 1, true)
  view.setUint16(6, 1, true)
  view.setUint32(8, data.byteLength, true)
  view.setUint32(12, tags.length, true)
  view.setFloat64(16, 1, true)
  view.setFloat64(24, revision, true)
  view.setFloat64(40, -1, true)
  tags.forEach((tag, i) => {
    view.setUint16(64 + i * 16, tag, true)
    view.setUint32(68 + i * 16, 8, true)
  })
  return data
}
function setup() {
  const posts: { data: unknown; options: unknown }[] = []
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
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      posts.push({ data, options })
      structuredClone(data, {
        transfer: Array.isArray(options) ? options : (options?.transfer ?? []),
      })
    }
    emit(data: unknown) {
      this.listener?.({ data })
    }
  }
  vi.stubGlobal("Worker", Native)
  const audit = observeLiveWorkers()
  const worker = new Worker(
    new URL("/assets/playback.worker-test.js", location.href),
  ) as unknown as Native
  return { audit, worker, posts, Native }
}
afterEach(() => vi.unstubAllGlobals())
it("counts transferred service-live command and reply records instead of JSON-sizing detached buffers", () => {
  const { audit, worker, posts } = setup(),
    data = packet([3, 22, 18, 23, 10]),
    options = { transfer: [data] }
  worker.postMessage(data, options)
  const reply = packet([32, 41])
  new DataView(reply).setUint16(6, 2, true)
  worker.emit(reply)
  const result = audit.report()
  expect(posts).toHaveLength(1)
  expect(posts[0].options).toBe(options)
  expect(data.byteLength).toBe(0)
  expect(result).toMatchObject({
    sentMessages: 1,
    receivedMessages: 1,
    sentObjectJSONShapeBytes: 0,
    receivedObjectJSONShapeBytes: 0,
    sentArrayBufferBytes: 144,
    receivedArrayBufferBytes: 96,
    pendingRenderHighWater: 1,
    pendingAtEnd: 0,
    transport: {
      binaryPackets: 1,
      commandRecords: 5,
      patchCommands: 3,
      renderCommands: 1,
      transferredBinaryPackets: 1,
      detachedBinaryPackets: 1,
      binaryReplies: 1,
      replyRecords: 2,
    },
  })
  audit.restore()
})
it("rejects unsupported service-live packets after exactly one native dispatch", () => {
  const { audit, worker, posts } = setup(),
    data = packet([999])
  worker.postMessage(data, [data])
  expect(posts).toHaveLength(1)
  expect(data.byteLength).toBe(0)
  expect(() => audit.report()).toThrow(/Unsupported playback transport/)
  audit.restore()
})
it("does not release service-live render identity for a wrong-revision binary reply", () => {
  const { audit, worker } = setup(),
    data = packet([18, 10])
  worker.postMessage(data, [data])
  const reply = packet([41], 999)
  new DataView(reply).setUint16(6, 2, true)
  worker.emit(reply)
  expect(audit.report()).toMatchObject({
    pendingRenderHighWater: 1,
    pendingAtEnd: 1,
    transport: { identityMismatchReplies: 1 },
  })
  audit.restore()
})
it("keeps legacy object render revisions and shape surrogates separate from unrelated binary traffic", () => {
  const { audit, worker } = setup()
  const patch = {
      sequence: 1,
      revision: 1,
      run: 0,
      command: { kind: "patch", patch: { name: "legacy" } },
    },
    render = {
      sequence: 2,
      revision: 1,
      run: 0,
      command: { kind: "render", window: {} },
    }
  worker.postMessage(patch)
  worker.postMessage(render)
  worker.emit({ kind: "batch", sequence: 2, revision: 999, run: 0 })
  const other = new Worker(
      new URL("/assets/roundPreview.worker-test.js", location.href),
    ),
    data = new ArrayBuffer(32)
  other.postMessage(data, [data])
  const result = audit.report()
  expect(
    (result as unknown as Record<string, number>).sentObjectJSONShapeBytes ??
      (result as unknown as Record<string, number>).sentObjectJSONBytes,
  ).toBe(
    new TextEncoder().encode(JSON.stringify(patch)).byteLength +
      new TextEncoder().encode(JSON.stringify(render)).byteLength,
  )
  expect(result).toMatchObject({
    sentMessages: 3,
    sentArrayBufferBytes: 32,
    pendingAtEnd: 1,
    transport: {
      objectPackets: 2,
      patchCommands: 1,
      renderCommands: 1,
      identityMismatchReplies: 1,
    },
  })
  audit.restore()
})

it.each([
  0, 1, 2,
])("observes service-live MSQR mode%s pre-detachment bytes and releases exact render credit", (mode) => {
  const { audit, worker, posts } = setup(),
    request = packet([18, 10]),
    options = { transfer: [request] },
    reply = liveSnapshotReply(mode),
    bytes = reply.byteLength
  worker.postMessage(request, options)
  worker.emit(reply)
  expect(posts).toHaveLength(1)
  expect(posts[0].options).toBe(options)
  expect(audit.report()).toMatchObject({
    receivedArrayBufferBytes: bytes,
    receivedObjectJSONShapeBytes: 0,
    pendingAtEnd: 0,
    transport: {
      binaryReplies: 1,
      replyBinaryBytes: bytes,
      replySnapshotFrames: 1,
      replySnapshotRounds: 1,
    },
  })
  audit.restore()
})
it("rejects unsupported inner MSQR service replies after preserving exactly one native command dispatch", () => {
  const { audit, worker, posts } = setup(),
    request = packet([18, 10])
  worker.postMessage(request, [request])
  worker.emit(liveSnapshotReply(0, 99))
  expect(posts).toHaveLength(1)
  expect(request.byteLength).toBe(0)
  expect(() => audit.report()).toThrow(/Unsupported playback transport/)
  audit.restore()
})
