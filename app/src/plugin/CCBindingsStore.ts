/**
 * The plugin editor's view of its CC bindings (#570, plugin/CcBindings.h): a
 * host parameter that follows a CC arriving on the host's track, as native's
 * last `ccBindings` said (or `ready`'s). Native is authoritative and does
 * the learning: `learn` arms it, and the next CC from the host binds, which
 * native then pushes. Nothing changes here until native answers.
 */
import { action, makeObservable, observable } from "mobx"
import type {
  BridgeConnection,
  CCBinding,
  CCBindingsInfo,
} from "./nativeBridge"

export class CCBindingsStore {
  /** null: a native without CC bindings */
  info: CCBindingsInfo | null
  private readonly stopListening: () => void

  constructor(
    private readonly connection: Pick<
      BridgeConnection,
      "ready" | "has" | "send" | "subscribe"
    >,
  ) {
    this.info = connection.has("ccBindings")
      ? (connection.ready.ccBindings ?? { bindings: [], learning: null })
      : null
    makeObservable<CCBindingsStore, "adopt">(this, {
      info: observable.ref,
      adopt: action,
    })
    this.stopListening = connection.subscribe((message) => {
      if (message.type === "ccBindings") this.adopt(message.ccBindings)
    })
  }

  private adopt(info: CCBindingsInfo) {
    this.info = info
  }

  /** host parameter `param`'s binding, if it has one */
  bindingOf(param: number): CCBinding | undefined {
    return this.info?.bindings.find((each) => each.param === param)
  }

  /** the next CC from the host's track binds to `param` */
  learn(param: number) {
    this.connection.send({ type: "bindCC", param, learn: true })
  }

  /** stops waiting for a CC for `param` */
  cancel(param: number) {
    this.connection.send({ type: "bindCC", param, learn: false })
  }

  unbind(param: number) {
    this.connection.send({ type: "unbindCC", param })
  }

  dispose() {
    this.stopListening()
  }
}
