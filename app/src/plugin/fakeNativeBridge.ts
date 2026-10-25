/**
 * A fake native bridge for the browser loop and tests: what the VST3 shell
 * does, minus the sound. It answers `hello` with its state, acknowledges
 * every patch revision, and runs a transport that steps through the patch's
 * steps at its tempo, one step a beat, reporting it as the native side
 * would. It records every message it was sent, for tests to read.
 *
 * Part of the product, not a test toy (plugin/PLAN.md, "Three loops"): keep
 * it in step with nativeBridge.ts. Dev builds install it from plugin/main.tsx;
 * production plugin builds never contain it (import.meta.env.DEV gate).
 */
import type { PatchJSON, StepIndex } from "@midiseq/core"
import {
  BRIDGE_PROTOCOL,
  EditorMessage,
  NativeBridge,
  NativeMessage,
} from "./nativeBridge"

export interface FakeNativeBridgeOptions {
  /** the plugin's saved state, as a restored Live set would have it */
  patch?: PatchJSON | null
  /**
   * Delivers native's replies; a macrotask by default, as a webview message
   * would arrive. Tests pass a synchronous one.
   */
  deliver?: (run: () => void) => void
  /** the transport's timer; tests pass fakes */
  setInterval?: (run: () => void, ms: number) => unknown
  clearInterval?: (handle: unknown) => void
}

export class FakeNativeBridge implements NativeBridge {
  readonly protocol = BRIDGE_PROTOCOL
  /** every message the editor sent, in order */
  readonly sent: EditorMessage[] = []
  patch: PatchJSON | null
  private readonly listeners = new Set<(message: NativeMessage) => void>()
  private readonly deliver: (run: () => void) => void
  private readonly startTimer: (run: () => void, ms: number) => unknown
  private readonly stopTimer: (handle: unknown) => void
  private timer: unknown = null
  private playing = false
  private paused = false
  private step: StepIndex | null = null
  private beat = 0

  constructor(options: FakeNativeBridgeOptions = {}) {
    this.patch = options.patch ?? null
    this.deliver = options.deliver ?? ((run) => setTimeout(run, 0))
    this.startTimer =
      options.setInterval ?? ((run, ms) => globalThis.setInterval(run, ms))
    this.stopTimer =
      options.clearInterval ??
      ((handle) =>
        globalThis.clearInterval(handle as ReturnType<typeof setInterval>))
  }

  subscribe(listener: (message: NativeMessage) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** what native pushes on its own, e.g. a restored state */
  push(message: NativeMessage) {
    this.deliver(() => {
      for (const listener of [...this.listeners]) listener(message)
    })
  }

  send(message: EditorMessage) {
    this.sent.push(message)
    switch (message.type) {
      case "hello":
        this.push({
          type: "ready",
          protocol: BRIDGE_PROTOCOL,
          patch: this.patch,
        })
        break
      case "patch":
        this.patch = message.patch
        this.push({ type: "ack", revision: message.revision })
        break
      case "transport":
        this.transport(message.command, message.from)
        break
      case "queueStep":
        if (this.playing) this.step = message.step as StepIndex
        break
      case "panic":
        this.transport("stop", null)
        break
      default:
        // audition, listening controls and settings: native plays them; the
        // fake has nothing to sound
        break
    }
  }

  private transport(
    command: "play" | "pause" | "stop",
    from: StepIndex | null,
  ) {
    this.halt()
    if (command === "play") {
      if (!this.paused || from !== null) {
        this.step = from ?? (0 as StepIndex)
        this.beat = 0
      }
      this.playing = true
      this.paused = false
      const tempo = this.patch?.tempo ?? 120
      this.timer = this.startTimer(() => this.advance(), 60_000 / tempo)
    } else if (command === "pause") {
      this.paused = this.playing
    } else {
      this.playing = false
      this.paused = false
      this.step = null
      this.beat = 0
    }
    this.report()
  }

  private advance() {
    const steps = Math.max(1, this.patch?.steps.length ?? 1)
    this.step = (((this.step ?? -1) + 1) % steps) as StepIndex
    this.beat += 1
    this.report()
  }

  private halt() {
    if (this.timer !== null) this.stopTimer(this.timer)
    this.timer = null
  }

  private report() {
    this.push({
      type: "transport",
      playing: this.playing,
      paused: this.paused,
      step: this.step,
      beat: this.beat,
    })
  }

  /** stops the transport's timer */
  dispose() {
    this.halt()
    this.listeners.clear()
  }
}
