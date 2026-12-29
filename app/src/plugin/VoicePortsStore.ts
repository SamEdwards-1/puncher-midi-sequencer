/**
 * The plugin editor's view of each voice's MIDI port (#516,
 * plugin/VoicePorts.h): the output ports already on the computer and the one
 * each voice also goes to, as native's last `voicePorts` said (or `ready`'s).
 * Native is authoritative: a choice changes nothing here until native's
 * `voicePorts` answers it. Puncher opens these ports; it never creates one.
 */
import type { VoiceIndex } from "@midiseq/core"
import { action, makeObservable, observable } from "mobx"
import type { BridgeConnection, VoicePortsInfo } from "./nativeBridge"

export class VoicePortsStore {
  /** null: a native without voice ports */
  ports: VoicePortsInfo | null
  private readonly stopListening: () => void

  constructor(
    private readonly connection: Pick<
      BridgeConnection,
      "ready" | "has" | "send" | "subscribe"
    >,
  ) {
    this.ports = connection.has("voicePorts")
      ? (connection.ready.voicePorts ?? null)
      : null
    makeObservable<VoicePortsStore, "adopt">(this, {
      ports: observable.ref,
      adopt: action,
    })
    this.stopListening = connection.subscribe((message) => {
      if (message.type === "voicePorts") this.adopt(message.ports)
    })
  }

  private adopt(ports: VoicePortsInfo) {
    this.ports = ports
  }

  /** `port` by name; null for none */
  choose(voice: VoiceIndex, port: string | null) {
    this.connection.send({ type: "voicePort", voice, port })
  }

  /** asks native to read the computer's ports again */
  refresh() {
    if (this.ports !== null) this.connection.send({ type: "refreshVoicePorts" })
  }

  dispose() {
    this.stopListening()
  }
}
