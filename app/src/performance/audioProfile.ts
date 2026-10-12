import {
  type AudioRenderRequest,
  type AudioRenderSettings,
  renderSeconds,
} from "../audio/audioExport"
import { workerAudioRenderer } from "../services/AudioRenderer"
import { playbackFixture, SEED } from "./fixtures"

/** Bounded coverage of supported options, deliberately not a Cartesian matrix. */
export const audioCases: AudioRenderSettings[] = [
  {
    format: "wav",
    normalize: false,
    sampleRate: 44100,
    channels: 2,
    wavBitDepth: 16,
    mp3Bitrate: 192,
    passes: 4,
    tail: 2,
  },
  {
    format: "wav",
    normalize: true,
    sampleRate: 48000,
    channels: 1,
    wavBitDepth: 24,
    mp3Bitrate: 192,
    passes: 4,
    tail: 2,
  },
  {
    format: "wav",
    normalize: false,
    sampleRate: 48000,
    channels: 2,
    wavBitDepth: 32,
    mp3Bitrate: 192,
    passes: 4,
    tail: 2,
  },
  ...([128, 192, 256, 320] as const).map((mp3Bitrate, index) => ({
    format: "mp3" as const,
    normalize: index % 2 === 1,
    sampleRate: index % 2 ? 48000 : 44100,
    channels: index % 2 ? 1 : 2,
    wavBitDepth: 24 as const,
    mp3Bitrate,
    passes: 4,
    tail: 2,
  })),
  {
    format: "wav",
    normalize: false,
    sampleRate: 44100,
    channels: 2,
    wavBitDepth: 24,
    mp3Bitrate: 192,
    passes: 32,
    tail: 2,
  },
]

/** One fresh worker/case; call separately so long profiles remain observable. */
export const measureAudioCase = async (index: number, production = false) => {
  const settings = audioCases[index]
  if (settings === undefined) throw new Error("Unknown audio profile case")
  const fetchStart = performance.now()
  const response = await fetch("/soundfonts/MuseScore_General-0.2.0.sf3")
  if (!response.ok) throw new Error(`SoundFont fetch: ${response.status}`)
  const soundFont = await response.arrayBuffer()
  const fetchMs = performance.now() - fetchStart
  const request: AudioRenderRequest = {
    patch: playbackFixture("fast", 32),
    soundFont,
    settings,
    seed: SEED,
    accentAmount: 20,
    modulationCCs: true,
  }
  const seconds = renderSeconds(request.patch, settings)
  const start = performance.now()
  let result: unknown
  if (production) {
    let bytes = 0
    let pieces = 0
    let largestPiece = 0
    let progressCount = 0
    const job = workerAudioRenderer(
      request,
      () => {
        progressCount++
      },
      async (piece) => {
        bytes += piece.length
        pieces++
        largestPiece = Math.max(largestPiece, piece.length)
      },
    )
    const timer = setTimeout(() => job.cancel(), 120000)
    try {
      await job.result
      result = { bytes, pieces, largestPiece, progressCount }
    } finally {
      clearTimeout(timer)
    }
  } else {
    const worker = new Worker(new URL("./audio.worker.ts", import.meta.url), {
      type: "module",
    })
    try {
      result = await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Audio profile exceeded 120s")),
          120000,
        )
        worker.onerror = (event) => {
          clearTimeout(timer)
          reject(new Error(event.message))
        }
        let readyMs = 0
        let postMs = 0
        worker.onmessage = ({ data }) => {
          if (data.type === "ready") {
            readyMs = performance.now() - start
            const postStart = performance.now()
            worker.postMessage(request, [request.soundFont])
            postMs = performance.now() - postStart
          } else {
            clearTimeout(timer)
            if (data.type === "error") reject(new Error(data.error))
            else resolve({ ...data, readyMs, postMs })
          }
        }
      })
    } finally {
      worker.terminate()
    }
  }
  return {
    schema: 1,
    index,
    production,
    settings,
    seconds,
    captured: new Date().toISOString(),
    userAgent: navigator.userAgent,
    fetchMs,
    roundtripMs: performance.now() - start,
    result,
    sink: production
      ? "production transferred pieces, awaited discard sink; excludes disk/Blob"
      : "profile worker discard; excludes output transfer/disk/Blob",
    engine: "default TypeScript; no backend substitution",
  }
}
