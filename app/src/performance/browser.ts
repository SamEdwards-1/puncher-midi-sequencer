import type { AudioRenderRequest } from "../audio/audioExport"
import { OutputRouter } from "../services/OutputRouter"
import { SequencerPlayer } from "../services/SequencerPlayer"
import {
  type PlaybackKind,
  POINT_COUNTS,
  playbackFixture,
  SEED,
} from "./fixtures"
import { measureImportWorker } from "./importWorker"
import { throughput } from "./workloads"

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))
const output = document.querySelector("#output") as HTMLPreElement
const heap = () =>
  (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
    ?.usedJSHeapSize ?? null
const report = {
  schema: 1,
  captured: new Date().toISOString(),
  environment: {
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGiB:
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    viewport: [innerWidth, innerHeight],
    crossOriginIsolated,
    build: "Vite development; record commit and physical device separately",
  },
  seed: SEED,
  results: [] as unknown[],
}
const show = () => {
  output.textContent = JSON.stringify(report, null, 2)
}
const record = (value: unknown) => {
  report.results.push(value)
  show()
}

const runPlayback = async (
  kind: PlaybackKind,
  points: number,
  live = false,
  durationMs = 30000,
) => {
  if (document.visibilityState !== "visible")
    throw new Error("Keep the harness tab foreground")
  let patch = playbackFixture(kind, points)
  const router = new OutputRouter()
  let messages = 0
  router.setAssignment(
    {
      all: [
        {
          send: () => {
            messages++
          },
        },
      ],
      voices: [null, null, null, null],
    },
    performance.now(),
  )
  const start = performance.now()
  const player = new SequencerPlayer(patch, router, { seed: SEED })
  const constructionMs = performance.now() - start
  let edits = 0
  let hidden = false
  const visibility = () => {
    if (document.visibilityState !== "visible") hidden = true
  }
  document.addEventListener("visibilitychange", visibility)
  let interval: ReturnType<typeof setInterval> | undefined
  try {
    player.play()
    await sleep(2000)
    const cold = {
      scheduler: player.stats.report(),
      rounds: player.roundStats.report(),
    }
    player.stats.reset()
    player.roundStats.reset()
    messages = 0
    if (live)
      interval = setInterval(() => {
        // Replace the touched array as real commands do; exactly one edit/100ms.
        patch = {
          ...patch,
          voices: patch.voices.map((voice, index) =>
            index === 0 ? { ...voice, transposeAmt: ++edits % 12 } : voice,
          ),
        }
        player.setPatch(patch)
      }, 100)
    const warmStart = performance.now()
    await sleep(durationMs)
    const result = {
      workload: "playback",
      kind,
      points,
      live,
      edits,
      messages,
      durationMs: performance.now() - warmStart,
      constructionMs,
      cold,
      hidden,
      scheduler: player.stats.report(),
      rounds: player.roundStats.report(),
      output: "counting MIDI sink; no synth/UI/device latency",
      heapEndpointBytes: heap(),
    }
    record(result)
    return result
  } finally {
    clearInterval(interval)
    document.removeEventListener("visibilitychange", visibility)
    player.dispose()
  }
}

const runThroughput = async () => {
  await sleep(0)
  const before = heap()
  const result = throughput()
  record({
    workload: "throughput",
    heapBeforeBytes: before,
    heapAfterBytes: heap(),
    ...result,
  })
  return result
}

const runAudio = async () => {
  const fetchStart = performance.now()
  const response = await fetch("/soundfonts/MuseScore_General-0.2.0.sf3")
  if (!response.ok) throw new Error(`SoundFont fetch: ${response.status}`)
  const soundFont = await response.arrayBuffer()
  record({
    workload: "soundFontFetch",
    ms: performance.now() - fetchStart,
    bytes: soundFont.byteLength,
  })
  for (const format of ["wav", "mp3"] as const) {
    for (const normalize of [false, true]) {
      const request: AudioRenderRequest = {
        patch: playbackFixture("fast", 32),
        soundFont: soundFont.slice(0),
        seed: SEED,
        accentAmount: 20,
        modulationCCs: true,
        settings: {
          format,
          normalize,
          passes: 4,
          sampleRate: 44100,
          channels: 2,
          wavBitDepth: 24,
          mp3Bitrate: 192,
          tail: 2,
        },
      }
      const start = performance.now()
      const worker = new Worker(new URL("./audio.worker.ts", import.meta.url), {
        type: "module",
      })
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error("Audio worker exceeded 120s")),
            120000,
          )
          let readyMs = 0
          let postMs = 0
          worker.onerror = (event) => {
            clearTimeout(timer)
            reject(new Error(event.message))
          }
          worker.onmessage = ({ data }) => {
            if (data.type === "ready") {
              readyMs = performance.now() - start
              const postStart = performance.now()
              worker.postMessage(request, [request.soundFont])
              postMs = performance.now() - postStart
            } else {
              clearTimeout(timer)
              if (data.type === "error") reject(new Error(data.error))
              else {
                record({
                  workload: "audio",
                  format,
                  normalize,
                  settings: request.settings,
                  readyMs,
                  postMs,
                  roundtripMs: performance.now() - start,
                  ...data,
                  heapEndpointBytes: heap(),
                  sink: "discard in worker; excludes file I/O and encoded output transfer",
                })
                resolve()
              }
            }
          }
        })
      } finally {
        worker.terminate()
      }
    }
  }
}

const save = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  )
  const link = document.createElement("a")
  link.href = url
  link.download = "performance-baseline-v1.json"
  link.click()
  URL.revokeObjectURL(url)
}
const action = (id: string, work: () => Promise<unknown>) => {
  document.querySelector(`#${id}`)?.addEventListener("click", async () => {
    const buttons = document.querySelectorAll("button")
    for (const button of buttons) button.disabled = true
    try {
      await work()
    } catch (error) {
      record({ error: String(error) })
    } finally {
      for (const button of buttons) button.disabled = false
    }
  })
}
action("throughput", runThroughput)
action("audio", runAudio)
action("playback", async () => {
  for (const kind of ["fast", "long", "overlap"] as const)
    for (const points of POINT_COUNTS) await runPlayback(kind, points)
  for (const points of POINT_COUNTS) await runPlayback("long", points, true)
})
document.querySelector("#save")?.addEventListener("click", save)
// Explicit API lets browser automation select one case without timing a UI click.
Object.assign(window, {
  performanceBaseline: {
    report,
    runPlayback,
    runThroughput,
    runAudio,
    runImportWorker: async () => {
      const result = await measureImportWorker()
      record(result)
      return result
    },
    save,
  },
})
show()
