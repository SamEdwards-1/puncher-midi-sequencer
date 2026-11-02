/**
 * A step audition's sound for the VST3 plug-in (#466): the step's MIDI
 * played through the browser app's built-in sound (spessasynth_core and
 * MuseScore_General, the browser's SoundFont) at the host's sample rate, a
 * chunk at a time, interleaved stereo, for native to play on the plug-in's
 * output (plugin/AuditionSound.h). Runs in audition.worker.ts; the editor
 * hands the chunks to native (plugin/auditionStream.ts).
 *
 * The first chunk is short, so the sound can start before the rest is made
 * (the issue's 100 ms target); each next one is twice as long, up to a slot,
 * so it is made in less time than what came before it takes to play, at any
 * render speed over about real time (no underrun natively). The clip's last
 * END_FADE_SECONDS fade to 0, so its end never clicks however much is still
 * ringing. Shared with the plug-in bundle: imports no render, export or
 * encoder module (app/scripts/pluginBundleCheck.ts).
 */
import type { SpessaSynthProcessor } from "spessasynth_core"
import { BLOCK, play, TimedMessage } from "./synthPlay"

/** What the editor asks the worker to render. */
export interface AuditionRenderRequest {
  /** the audition, rising; a newer one supersedes it */
  id: number
  sampleRate: number
  /** the clip's length, samples */
  frames: number
  /** in time order; seconds from the step's start */
  messages: TimedMessage[]
  /** the most frames one chunk holds (after the first) */
  chunkFrames: number
}

/** The first chunk's frames: ~43 ms at 48 kHz, made in a few ms. */
export const FIRST_CHUNK_FRAMES = 2048
/** The clip's end fades over this long. */
export const END_FADE_SECONDS = 0.01

/** A voice's instrument, as the synth picks its preset. */
export interface AuditionInstrument {
  program: number
  /** on channel 10, where GM plays the drum kit */
  drums: boolean
}

/** Main thread → worker. */
export type AuditionWorkerRequest =
  | { type: "load"; url: string }
  /** decode these instruments' samples ahead of the first audition */
  | { type: "warm"; instruments: AuditionInstrument[] }
  | { type: "render"; request: AuditionRenderRequest }
  | { type: "cancel" }

/** Worker → main thread. */
export type AuditionWorkerReply =
  | { type: "loaded" }
  | { type: "failed"; message: string }
  /** `samples` interleaved stereo, frames `at` on of audition `id` */
  | {
      type: "chunk"
      id: number
      at: number
      samples: Float32Array
      done: boolean
    }

/**
 * Plays `request.messages` through `synth` and hands each chunk to `take`,
 * interleaved stereo, starting at frame `at`. `take` returning false stops
 * the render (a newer audition, or native refused a chunk). Each message
 * lands on its own sample; between them the synth runs a block at a time,
 * as playThrough (renderAudio.ts) does.
 */
export const renderAudition = async (
  synth: SpessaSynthProcessor,
  request: AuditionRenderRequest,
  take: (
    samples: Float32Array,
    at: number,
    done: boolean,
  ) => boolean | Promise<boolean>,
): Promise<void> => {
  const { frames, sampleRate, messages } = request
  const fadeFrames = Math.min(
    frames,
    Math.max(1, Math.round(END_FADE_SECONDS * sampleRate)),
  )
  const chunkFrames = Math.max(BLOCK, request.chunkFrames)
  // room for a block past a chunk, so a block is never cut short at one
  const left = new Float32Array(chunkFrames + BLOCK)
  const right = new Float32Array(chunkFrames + BLOCK)
  const due = ({ time }: TimedMessage) => Math.round(time * sampleRate)
  let next = 0
  let chunk = Math.min(FIRST_CHUNK_FRAMES, chunkFrames)
  for (let at = 0; at < frames; chunk = Math.min(chunk * 2, chunkFrames)) {
    const size = Math.min(frames - at, chunk)
    left.fill(0)
    right.fill(0)
    for (let filled = 0; filled < size; ) {
      const now = at + filled
      while (next < messages.length && due(messages[next]) <= now) {
        play(synth, messages[next].data)
        next++
      }
      const until = next < messages.length ? due(messages[next]) : frames
      const count = Math.min(BLOCK, size - filled, Math.max(1, until - now))
      synth.process(left, right, filled, count)
      filled += count
    }
    const samples = new Float32Array(size * 2)
    for (let index = 0; index < size; index++) {
      // the last fadeFrames of the clip go linearly to 0
      const fromEnd = frames - (at + index)
      const gain = fromEnd <= fadeFrames ? (fromEnd - 1) / fadeFrames : 1
      samples[2 * index] = left[index] * gain
      samples[2 * index + 1] = right[index] * gain
    }
    at += size
    if (!(await take(samples, at - size, at === frames))) return
  }
}
