import type { PatchJSON } from "@midiseq/core"
import {
  AUDIO_UNWRITTEN_PIECES,
  type AudioBatchMessage,
  type AudioBatchReply,
} from "../audio/audioBatchProtocol"
import type {
  AudioRenderProgress,
  AudioRenderRequest,
} from "../audio/audioExport"
import { LocalizedError } from "../localize/messages"
import { BATCH_CHUNK, BatchPatchSender } from "./BatchTransport"
import { snapshotExportPatch } from "./snapshotExportPatch"

export interface AudioRenderJob {
  result: Promise<void>
  cancel(): void
}
export type AudioRenderer = (
  request: AudioRenderRequest,
  onProgress: (progress: AudioRenderProgress) => void,
  write: (bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
) => AudioRenderJob
export class AudioRenderCancelled extends Error {
  constructor() {
    super("The render was cancelled")
    this.name = "AudioRenderCancelled"
  }
}

/** At most two concurrent exports, one worker per job, resident engines between jobs.
 * Idle owners expire after 30s. Cancellation/error always destroys the affected owner. */
export const createWorkerAudioRenderer = (
  createWorker = () =>
    new Worker(new URL("../audio/renderAudio.worker.ts", import.meta.url), {
      type: "module",
    }),
) => {
  type Owner = {
    worker: Worker
    sender: BatchPatchSender
    patchSnapshot: PatchJSON | null
    active: boolean
    idle: ReturnType<typeof setTimeout> | null
    cancel?: () => void
  }
  const owners = new Set<Owner>()
  let nextJob = 0
  const drop = (owner: Owner) => {
    if (owner.idle !== null) clearTimeout(owner.idle)
    owners.delete(owner)
    owner.worker.terminate()
  }
  const render: AudioRenderer = (request, onProgress, write) => {
    let owner = [...owners].find((each) => !each.active)
    if (!owner) {
      if (owners.size >= 2)
        return {
          result: Promise.reject(new Error("Audio render workers busy")),
          cancel() {},
        }
      try {
        owner = {
          worker: createWorker(),
          sender: new BatchPatchSender(),
          patchSnapshot: null,
          active: false,
          idle: null,
        }
        owners.add(owner)
      } catch (error) {
        return { result: Promise.reject(error), cancel() {} }
      }
    }
    const leased = owner
    const worker = leased.worker
    leased.active = true
    if (leased.idle !== null) clearTimeout(leased.idle)
    leased.idle = null
    const job = ++nextJob
    const tell = (message: AudioBatchMessage, transfer: Transferable[] = []) =>
      worker.postMessage(message, { transfer })
    let over = false
    let fail: (error: Error) => void = () => {}
    const result = new Promise<void>((resolve, reject) => {
      const end = (error?: Error) => {
        if (over) return
        over = true
        worker.onmessage = null
        worker.onerror = null
        worker.onmessageerror = null
        leased.cancel = undefined
        if (error) {
          drop(leased)
          reject(error)
        } else {
          leased.active = false
          worker.onerror = (event) => {
            event.preventDefault()
            if (!leased.active && owners.has(leased)) drop(leased)
          }
          worker.onmessageerror = () => {
            if (!leased.active && owners.has(leased)) drop(leased)
          }
          leased.idle = setTimeout(() => drop(leased), 30_000)
          resolve()
        }
      }
      fail = (error) => end(error)
      leased.cancel = () => fail(new AudioRenderCancelled())
      let writing = Promise.resolve()
      let pendingPieces = 0
      let finishing = false
      worker.onmessage = ({ data }: MessageEvent<AudioBatchReply>) => {
        if (over || data.job !== job) return
        switch (data.type) {
          case "progress":
            if (!finishing) onProgress(data.progress)
            break
          case "piece":
            if (
              finishing ||
              !(data.bytes instanceof Uint8Array) ||
              ++pendingPieces > AUDIO_UNWRITTEN_PIECES
            ) {
              fail(new Error("Invalid audio render piece"))
              return
            }
            writing = writing.then(async () => {
              if (!over) {
                await write(data.bytes)
                if (!over) {
                  pendingPieces--
                  tell({ type: "written", job })
                }
              }
            })
            writing.catch(fail)
            break
          case "done":
            finishing = true
            writing.then(() => end(), fail)
            break
          case "error":
            fail(
              data.wavTooLong
                ? new LocalizedError("sequencer-wav-too-long")
                : new Error(data.message),
            )
            break
          default:
            fail(new Error("Invalid audio render reply"))
        }
      }
      worker.onerror = (event) => {
        event.preventDefault()
        fail(new Error(event.message || "The render stopped unexpectedly"))
      }
      worker.onmessageerror = () =>
        fail(new Error("Audio render reply could not be read"))
    })
    try {
      const { patch, ...settings } = request
      const patchSnapshot = snapshotExportPatch(patch, leased.patchSnapshot)
      const prepared = leased.sender.prepare(job, job, patchSnapshot, {
        kind: "export",
        options: {
          passes: settings.settings.passes,
          seed: settings.seed,
          accentAmount: settings.accentAmount,
          voices: [],
          ccs: [],
          layout: "combined",
          modulationCCs: settings.modulationCCs,
        },
        budget: BATCH_CHUNK,
      })
      const packet = prepared.buffer
      // Commit before posting: the next render's delta must build on what was
      // sent. A post that throws drops the owner, worker and sender together.
      prepared.commit()
      leased.patchSnapshot = patchSnapshot
      tell({ type: "render", job, packet, request: settings }, [
        packet,
        request.soundFont,
      ])
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)))
    }
    return { result, cancel: () => fail(new AudioRenderCancelled()) }
  }
  return {
    render,
    dispose() {
      for (const owner of [...owners]) {
        if (owner.active) owner.cancel?.()
        else drop(owner)
      }
    },
  }
}
const audioWorkers = createWorkerAudioRenderer()
export const workerAudioRenderer: AudioRenderer = audioWorkers.render
