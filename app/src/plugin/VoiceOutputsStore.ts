/**
 * The plugin editor's view of this instance's role and links (#464,
 * plugin/VoiceLinks.h): what native's last `outputs` said (or `ready`'s),
 * and the `voiceOutput` requests that change them. Native is authoritative:
 * a request changes nothing here until native's `outputs` answers it.
 */
import type { VoiceIndex } from "@midiseq/core"
import { action, computed, makeObservable, observable } from "mobx"
import type { BridgeConnection, OutputsInfo } from "./nativeBridge"

export class VoiceOutputsStore {
  /** null: a native without voice outputs */
  outputs: OutputsInfo | null
  private readonly stopListening: () => void

  constructor(
    private readonly connection: Pick<
      BridgeConnection,
      "ready" | "has" | "send" | "subscribe"
    >,
  ) {
    this.outputs = connection.has("voiceOutputs")
      ? (connection.ready.outputs ?? null)
      : null
    makeObservable<VoiceOutputsStore, "adopt">(this, {
      outputs: observable.ref,
      isVoiceOutput: computed,
      otherMains: computed,
      adopt: action,
    })
    this.stopListening = connection.subscribe((message) => {
      if (message.type === "outputs") this.adopt(message.outputs)
    })
  }

  private adopt(outputs: OutputsInfo) {
    this.outputs = outputs
  }

  get isVoiceOutput() {
    return this.outputs?.role === "voiceOutput"
  }

  /** the mains this instance can link to: every one but itself */
  get otherMains() {
    const outputs = this.outputs
    return outputs === null
      ? []
      : outputs.mains.filter((each) => each !== outputs.instance)
  }

  /** a voice output playing `voice` of main `main` (null: none yet) */
  link(main: number | null, voice: VoiceIndex) {
    this.connection.send({
      type: "voiceOutput",
      role: "voiceOutput",
      main,
      voice,
    })
  }

  /** from a main: a voice output of the first other main, voice 1 */
  becomeVoiceOutput() {
    this.link(this.otherMains[0] ?? null, 0)
  }

  becomeMain() {
    this.connection.send({
      type: "voiceOutput",
      role: "main",
      main: null,
      voice: 0,
    })
  }

  dispose() {
    this.stopListening()
  }
}
