import { CLOCKS_PER_BEAT } from "@midiseq/core"
import { makeObservable, observable, runInAction } from "mobx"
import { ClockFollower } from "./ClockFollower"
import type { MIDISyncMessage } from "./MIDIInput"
import type { SequencerPlayer } from "./SequencerPlayer"

export interface ReceiveSyncSettings {
  followTempo: boolean
  followTransport: boolean
  input: string | null
  offsetMs: number
}

/** One clock source per session; stopping preserves position, losing clock
 * requires a new Start/Continue so reconnecting cannot unexpectedly play. */
export class MIDITransport {
  status: "off" | "waiting" | "receiving" | "locked" | "lost" = "off"
  source: string | null = null
  bpm: number | null = null
  private settings: ReceiveSyncSettings = {
    followTempo: false,
    followTransport: false,
    input: null,
    offsetMs: 0,
  }
  private readonly follower: ClockFollower
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private pending = false
  private clocks = 0

  constructor(
    private readonly player: SequencerPlayer,
    private readonly setTempo: (bpm: number) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.follower = new ClockFollower(now)
    makeObservable(this, {
      status: observable,
      source: observable,
      bpm: observable,
    })
  }

  configure(settings: ReceiveSyncSettings) {
    const previous = this.settings
    if (
      settings.followTempo === previous.followTempo &&
      settings.followTransport === previous.followTransport &&
      settings.input === previous.input
    ) {
      // A timing adjustment bends the next clocks without interrupting play.
      this.settings = settings
      return
    }
    if (this.running) this.player.pause()
    this.clearTimer()
    this.settings = settings
    this.running = false
    this.pending = false
    this.clocks = 0
    this.follower.reset()
    this.player.setExternalSync(
      settings.followTempo && settings.followTransport,
    )
    runInAction(() => {
      this.source = null
      this.bpm = null
      this.status =
        settings.followTempo || settings.followTransport ? "waiting" : "off"
    })
  }

  receive(message: MIDISyncMessage, source: string) {
    const settings = this.settings
    if (!settings.followTempo && !settings.followTransport) return
    if (settings.input !== null && source !== settings.input) return
    if (this.source !== null && source !== this.source) return
    // In tempo-only mode, transport from another device must not claim source.
    if (message.type !== "clock" && !settings.followTransport) return
    runInAction(() => {
      this.source = source
    })
    if (message.type === "clock") {
      this.clearTimer()
      this.timer = setTimeout(() => this.lost(), 500)
      const bpm = this.follower.onTick()
      runInAction(() => {
        if (bpm !== null) this.bpm = bpm
        this.status = this.bpm === null ? "receiving" : "locked"
      })
      if (settings.followTempo && bpm !== null) this.setTempo(bpm)
      if (this.pending) {
        this.pending = false
        if (settings.followTempo)
          this.player.startSynced(
            this.clocks / CLOCKS_PER_BEAT,
            this.now(),
            settings.offsetMs,
          )
        else this.player.play()
        this.running = true
      }
      if (this.running) {
        if (settings.followTempo)
          this.player.syncClock(
            this.clocks / CLOCKS_PER_BEAT,
            this.now(),
            this.bpm,
            settings.offsetMs,
          )
        this.clocks++
      }
      return
    }
    switch (message.type) {
      case "start":
        this.player.stop()
        this.clocks = 0
        this.running = false
        this.pending = true
        break
      case "continue":
        if (!this.running) this.pending = true
        break
      case "stop":
        this.pending = false
        this.running = false
        this.player.pause()
        break
      case "position":
        // SPP is a stopped-transport locate; never seek a running performance.
        if (!this.running) {
          this.clocks = message.position * 6
          this.player.stop()
        }
        break
    }
  }

  disconnect(sources: string[]) {
    if (this.source !== null && !sources.includes(this.source)) this.lost()
  }

  halt() {
    this.running = false
    this.pending = false
  }

  private lost() {
    this.clearTimer()
    if (this.running) this.player.pause()
    this.running = false
    this.pending = false
    this.follower.reset()
    runInAction(() => {
      this.status = "lost"
      this.bpm = null
    })
  }

  private clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  dispose() {
    this.clearTimer()
  }
}
