/**
 * The plug-in editor's handle on its audition synth (#466): starts the
 * worker (audition.worker.ts) and its SoundFont load when the editor opens,
 * says whether it is ready, and renders one audition at a time, a newer one
 * cancelling the last. Until it is ready (or if the SoundFont fails), the
 * editor auditions as MIDI only (plugin/BridgePlayer.ts).
 *
 * The SoundFont is the browser's factory one, MuseScore_General 0.2.0
 * (scripts/fetch-soundfont.mjs; stores/SoundFontStore.ts names the same
 * file), shipped in the plug-in bundle beside the editor (vite.plugin.config.ts).
 */
import { action, makeObservable, observable } from "mobx"
import type {
  AuditionInstrument,
  AuditionRenderRequest,
  AuditionWorkerReply,
  AuditionWorkerRequest,
} from "./auditionRender"

/** The bundled SoundFont, relative to the editor's page. */
export const AUDITION_SOUNDFONT = "soundfonts/MuseScore_General-0.2.0.sf3"

export type AuditionSynthState = "loading" | "ready" | "failed"

/** The worker as this needs it: a real Worker, or a test's fake. */
export interface AuditionWorkerLike {
  postMessage(message: AuditionWorkerRequest, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent<AuditionWorkerReply>) => void) | null
  terminate(): void
}

/** One chunk of a render: interleaved stereo from frame `at`. */
export interface AuditionChunk {
  at: number
  samples: Float32Array
  done: boolean
}

export interface AuditionRenderer {
  readonly state: AuditionSynthState
  /** Renders `request`, chunks to `onChunk` in order; returns what cancels it. */
  render(
    request: Omit<AuditionRenderRequest, "id">,
    onChunk: (chunk: AuditionChunk) => void,
  ): () => void
  /** Gets these instruments ready ahead of their first audition. */
  warm(instruments: AuditionInstrument[]): void
  dispose(): void
}

const createWorker = (): AuditionWorkerLike =>
  new Worker(new URL("./audition.worker.ts", import.meta.url), {
    type: "module",
  }) as unknown as AuditionWorkerLike

export class AuditionSynth implements AuditionRenderer {
  state: AuditionSynthState = "loading"
  private readonly worker: AuditionWorkerLike
  private id = 0
  private onChunk: ((chunk: AuditionChunk) => void) | null = null

  constructor(
    worker: AuditionWorkerLike = createWorker(),
    url: string = new URL(AUDITION_SOUNDFONT, globalThis.document?.baseURI)
      .href,
  ) {
    makeObservable<AuditionSynth, "receive">(this, {
      state: observable,
      receive: action,
    })
    this.worker = worker
    worker.onmessage = ({ data }) => this.receive(data)
    worker.postMessage({ type: "load", url })
  }

  private receive(reply: AuditionWorkerReply) {
    switch (reply.type) {
      case "loaded":
        this.state = "ready"
        break
      case "failed":
        this.state = "failed"
        break
      case "chunk":
        // a cancelled or superseded audition's chunks go nowhere
        if (reply.id === this.id) {
          this.onChunk?.({
            at: reply.at,
            samples: reply.samples,
            done: reply.done,
          })
          if (reply.done) this.onChunk = null
        }
        break
    }
  }

  render(
    request: Omit<AuditionRenderRequest, "id">,
    onChunk: (chunk: AuditionChunk) => void,
  ) {
    this.id += 1
    const id = this.id
    this.onChunk = onChunk
    this.worker.postMessage({ type: "render", request: { ...request, id } })
    return () => {
      if (this.id !== id) return
      this.id += 1
      this.onChunk = null
      this.worker.postMessage({ type: "cancel" })
    }
  }

  warm(instruments: AuditionInstrument[]) {
    this.worker.postMessage({ type: "warm", instruments })
  }

  dispose() {
    this.onChunk = null
    this.worker.terminate()
  }
}
