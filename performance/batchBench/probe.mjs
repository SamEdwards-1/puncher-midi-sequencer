import { createDefaultPatch, Engine } from "@midiseq/core"
import { workerAudioRenderer } from "__batch_audio"
import { MidiExporter } from "__batch_midi"
import { canonical } from "__batch_model"
import { createWorkerRoundPreviewer } from "__batch_round"
import { StepWork } from "__batch_step"

const deadline = (promise, ms = 20000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Batch job deadline exceeded")),
      ms,
    )
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
const fingerprint = async (value) => {
  const bytes = new TextEncoder().encode(canonical(value))
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("")
}
export const fixture = (points) => {
  const patch = createDefaultPatch()
  patch.name = `batch-64x${points}`
  patch.size = 64
  patch.tempo = 400
  patch.pace = "32ndT"
  patch.loop = { mode: "all", end: 63 }
  patch.voices = patch.voices.map((voice, index) => ({
    ...voice,
    enabled: true,
    pace: "32ndT",
    channel: index + 1,
    rule: index ? "nth" : "random",
    gate: 0.5,
  }))
  patch.steps = patch.steps.map((step, index) => ({
    ...step,
    notes: [48 + (index % 12), 60, 64, 67],
    envelopes: [
      {
        id: index + 1,
        cc: 74,
        channel: 1,
        shape: "steps",
        points: Array.from({ length: points }, (_, n) => ({
          time: n / (points - 1) / 12,
          value: (n * 37) % 128,
        })),
      },
    ],
  }))
  return patch
}
const midiOptions = {
  voices: [0, 1, 2, 3],
  ccs: [{ cc: 74, channel: 1 }],
  layout: "combined",
  passes: 1,
  seed: 17,
  accentAmount: 20,
}

function installObserver() {
  const Native = window.Worker,
    states = []
  const packet = (data) =>
    data instanceof ArrayBuffer
      ? data
      : data?.packet instanceof ArrayBuffer
        ? data.packet
        : null
  window.Worker = class extends Native {
    constructor(...args) {
      super(...args)
      this.state = {
        url: String(args[0]),
        posts: [],
        replies: [],
        handlers: [],
        errors: [],
        terminated: false,
      }
      states.push(this.state)
      this.addEventListener("message", (event) => {
        const bytes = packet(event.data)
        const fileBytes =
          event.data?.buffer instanceof ArrayBuffer
            ? event.data.buffer.byteLength
            : event.data?.bytes instanceof Uint8Array
              ? event.data.bytes.byteLength
              : 0
        this.state.replies.push({
          binaryBytes: bytes?.byteLength ?? 0,
          fileBytes,
          format: bytes ? "binary" : "object",
        })
      })
      this.addEventListener("error", (event) =>
        this.state.errors.push(event.message || "Worker error"),
      )
      this.addEventListener("messageerror", () =>
        this.state.errors.push("Worker message error"),
      )
    }
    set onmessage(handler) {
      this.handler = handler
      super.onmessage = handler
        ? (event) => {
            const start = performance.now()
            try {
              handler.call(this, event)
            } finally {
              this.state.handlers.push(performance.now() - start)
            }
          }
        : null
    }
    get onmessage() {
      return this.handler ?? null
    }
    postMessage(data, options) {
      const transfers = Array.isArray(options)
        ? options
        : (options?.transfer ?? [])
      const bytes = packet(data),
        length = bytes?.byteLength ?? 0
      const soundFontBytes =
        data?.request?.soundFont instanceof ArrayBuffer
          ? data.request.soundFont.byteLength
          : 0
      const start = performance.now()
      super.postMessage(data, options)
      this.state.posts.push({
        ms: performance.now() - start,
        binaryBytes: length,
        soundFontBytes,
        transferred: bytes ? transfers.includes(bytes) : null,
        detached: bytes ? bytes.byteLength === 0 : null,
        format: bytes ? "binary" : "object",
      })
    }
    terminate() {
      this.state.terminated = true
      super.terminate()
    }
  }
  const counters = (from) =>
    states.slice(from).map((state) => ({
      posts: state.posts.length,
      replies: state.replies.length,
      handlers: state.handlers.length,
    }))
  const summarize = (from, before = []) =>
    states.slice(from).map((state, index) => {
      const old = before[index] ?? { posts: 0, replies: 0, handlers: 0 }
      const posts = state.posts.slice(old.posts),
        replies = state.replies.slice(old.replies)
      return {
        worker: index,
        posts: posts.length,
        replies: replies.length,
        postMs: posts.reduce((n, p) => n + p.ms, 0),
        replyHandlerMs: state.handlers
          .slice(old.handlers)
          .reduce((a, b) => a + b, 0),
        binaryInputBytes: posts.reduce((n, p) => n + p.binaryBytes, 0),
        binaryOutputBytes: replies.reduce((n, p) => n + p.binaryBytes, 0),
        fileOutputBytes: replies.reduce((n, p) => n + p.fileBytes, 0),
        soundFontBytes: posts.reduce((n, p) => n + p.soundFontBytes, 0),
        transferredPackets: posts.filter((p) => p.transferred).length,
        detachedPackets: posts.filter((p) => p.detached).length,
        objectInputMessages: posts.filter((p) => p.format === "object").length,
        objectWireBytes: null,
        errors: state.errors.slice(),
      }
    })
  return { states, counters, summarize }
}

export function attachBatchBench(root) {
  const observer = installObserver()
  window.__batchInfo = {
    production: import.meta.env.PROD,
    backend: import.meta.env.VITE_BATCH_ENGINE || "typescript",
    variant: __BATCH_VARIANT__,
    case: new URL(location.href).searchParams.get("case"),
  }
  window.__batchReady = () => root.stepWork.made > 0
  window.__batchRun = async (points) => {
    root.autoSave.stop()
    root.player.stop()
    const patch = fixture(points),
      startWorkers = observer.states.length,
      rows = []
    const measure = async (task, index, call) => {
      const before = observer.counters(startWorkers),
        start = performance.now()
      const promise = call(),
        requestSyncMs = performance.now() - start
      const value = await deadline(promise),
        totalMs = performance.now() - start
      const traffic = observer.summarize(startWorkers, before)
      const hash = await fingerprint(value)
      rows.push({
        task,
        index,
        lifetime: index === 0 ? "cold" : index <= 3 ? "warmup" : "warm",
        requestSyncMs,
        totalMs,
        traffic,
        hash,
      })
    }
    for (const task of ["preview", "events", "scalar", "points"]) {
      const work = new StepWork()
      let current = patch
      try {
        for (let i = 0; i < 12; i++) {
          if (task === "scalar" && i)
            current = {
              ...current,
              voices: current.voices.map((voice, index) =>
                index ? voice : { ...voice, velocity: 64 + i },
              ),
            }
          if (task === "points" && i)
            current = {
              ...current,
              steps: current.steps.map((step, index) =>
                index
                  ? step
                  : {
                      ...step,
                      envelopes: step.envelopes.map((envelope) => ({
                        ...envelope,
                        points: envelope.points.map((point, n) =>
                          n ? point : { ...point, value: i },
                        ),
                      })),
                    },
              ),
            }
          const each = current
          await measure(task, i, () =>
            task === "preview"
              ? new Promise((resolve, reject) => {
                  const unsubscribe = work.subscribe(() => {
                    const result = work.readPreview(each, i, 20)
                    if (result.status === "unavailable") {
                      unsubscribe()
                      reject(Error("Preview failed"))
                    } else if (result.revision !== null) {
                      unsubscribe()
                      const { revision: _revision, ...content } = result
                      resolve(content)
                    }
                  })
                  work.requestPreview(each, i, 20)
                })
              : work.prepareEvents(each, 0, 20).then((events) => {
                  if (!events) throw Error("Audition failed")
                  return events
                }),
          )
        }
      } finally {
        work.dispose()
      }
    }
    {
      const source = new Engine(patch, { seed: 17 })
      source.start()
      source.render(0.01)
      const from = source.snapshot()
      let next = null,
        reply = null,
        id = 0
      const previewer = createWorkerRoundPreviewer({
        next: () => {
          const job = next
          next = null
          return job
        },
        played: (round) => {
          const { id: _id, revision: _revision, ...content } = round
          reply?.resolve(content)
        },
        lost: () => reply?.reject(Error("Round worker failed")),
      })
      try {
        for (let i = 0; i < 12; i++)
          await measure(
            "round",
            i,
            () =>
              new Promise((resolve, reject) => {
                reply = { resolve, reject }
                next = { id: ++id, revision: 1, patch, from, accentAmount: 20 }
                previewer.wake()
              }),
          )
      } finally {
        previewer.dispose()
      }
    }
    {
      const exporter = new MidiExporter()
      try {
        for (let i = 0; i < 12; i++)
          await measure("midi", i, async () => {
            let bytes
            const stream = {
              async write(value) {
                bytes = new Uint8Array(value)
              },
              async close() {
                return "memory.mid"
              },
              async abort() {
                throw Error("Unexpected MIDI abort")
              },
            }
            await exporter.save(
              { streamCopyLater: () => Promise.resolve(stream) },
              "memory.mid",
              { patch, options: midiOptions },
            )
            if (!bytes || bytes.length < 14) throw Error("Invalid MIDI output")
            return bytes
          })
      } finally {
        exporter.dispose()
      }
    }
    const traffic = observer.summarize(startWorkers)
    if (traffic.some((worker) => worker.errors.length))
      throw Error("Batch worker health failure")
    return {
      points,
      rows,
      traffic,
      visibility: document.visibilityState,
      workers: traffic.length,
    }
  }
  window.__batchPhases = async (points) => {
    const worker = new Worker(new URL("./phase.worker.mjs", import.meta.url), {
      type: "module",
    })
    try {
      return await deadline(
        new Promise((resolve, reject) => {
          worker.onmessage = ({ data }) =>
            data.error ? reject(Error(data.error)) : resolve(data)
          worker.onerror = (event) => {
            event.preventDefault()
            reject(Error(event.message))
          }
          worker.postMessage({ patch: fixture(points) })
        }),
        30000,
      )
    } finally {
      worker.terminate()
    }
  }
  window.__batchAudioSmoke = async (points) => {
    const response = await fetch(
      new URL("soundfonts/MuseScore_General-0.2.0.sf3", location.href),
    )
    if (!response.ok) throw Error("SoundFont missing")
    const font = await response.arrayBuffer(),
      patch = { ...fixture(points), size: 2, loop: { mode: "custom", end: 1 } },
      outputs = []
    for (let i = 0; i < 2; i++) {
      const chunks = [],
        request = {
          patch,
          soundFont: font.slice(0),
          settings: {
            format: "wav",
            sampleRate: 44100,
            channels: 2,
            wavBitDepth: 16,
            mp3Bitrate: 128,
            passes: 1,
            tail: 0.05,
            normalize: true,
          },
          seed: 17,
          accentAmount: 20,
          modulationCCs: true,
        }
      const start = performance.now(),
        job = workerAudioRenderer(
          request,
          () => {},
          async (bytes) => {
            chunks.push(new Uint8Array(bytes))
          },
        )
      await deadline(job.result, 30000)
      const totalMs = performance.now() - start,
        bytes = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0))
      let at = 0
      for (const chunk of chunks) {
        bytes.set(chunk, at)
        at += chunk.length
      }
      if (
        new TextDecoder().decode(bytes.slice(0, 4)) !== "RIFF" ||
        bytes.length <= 44
      )
        throw Error("Invalid rendered WAV")
      outputs.push({
        lifetime: i ? "warm" : "cold",
        totalMs,
        bytes: bytes.length,
        hash: await fingerprint(bytes),
        pieces: chunks.length,
        soundFontDetached: request.soundFont.byteLength === 0,
      })
    }
    return { points, outputs }
  }
}
