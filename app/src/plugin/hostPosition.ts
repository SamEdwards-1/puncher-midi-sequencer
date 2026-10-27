/**
 * Where the host's transport is right now, drawn between native's snapshots
 * (#458): the clock and the step arc read this every frame.
 *
 * Native sends the host's position at most ~30 times a second, each with the
 * `age` of the block it was read in. Showing the last snapshot's beat made
 * the clock step and trail the host by a snapshot's delay (up to ~a sixteenth
 * at 120 BPM, plus a stalled page's); this keeps the beat, adds the time
 * since it was read at the host's tempo, and so moves smoothly.
 *
 * Invariants:
 * - The host is the only clock: every snapshot replaces the anchor outright.
 *   Nothing here counts beats of its own beyond the span to the next snapshot.
 * - A discontinuity (native's epoch moves: start, stop, seek, loop wrap)
 *   snaps to the snapshot and clears the no-going-back floor. Within an epoch
 *   the position never runs backwards by more than a hair, so a snapshot
 *   that lands a little behind the extrapolation holds still instead of
 *   stuttering back.
 * - Extrapolation stops MAX_EXTRAPOLATION_MS after a snapshot arrived: if
 *   native goes quiet (the host stopped calling process, the page was
 *   throttled) the clock freezes rather than running on for ever.
 * - When the host reports a loop, a position reaching its end wraps to its
 *   start, so the clock doesn't read past the loop end for the snapshot or
 *   two before native's epoch tells of the wrap. Hosts that report no cycle
 *   (none seen from Live 11) get that glitch for one snapshot.
 */
export interface HostSnapshot {
  /** the host's position in quarter notes when native read it */
  beat: number
  /** ms since native read it (0 from a native that doesn't say) */
  age: number
  playing: boolean
  /** BPM; 0 or missing keeps the last tempo */
  tempo: number
  epoch: number
  cycle: { start: number; end: number } | null
}

const MAX_EXTRAPOLATION_MS = 1000
// the most a snapshot may land behind where the position had got to and be
// held still; further behind is a real jump back and is shown as it is
const HOLD_BEATS = 0.1
const DEFAULT_TEMPO = 120

export class HostPosition {
  private anchor = 0
  // performance.now() when the anchor's position held (arrival minus age)
  private anchorAt = 0
  private arrivedAt = 0
  private beatsPerMs = DEFAULT_TEMPO / 60000
  private moving = false
  private epoch = -1
  private cycle: HostSnapshot["cycle"] = null
  private floor = Number.NEGATIVE_INFINITY

  /** Adopts native's snapshot, received at `now`. */
  update(snapshot: HostSnapshot, now: number) {
    if (snapshot.tempo > 0) this.beatsPerMs = snapshot.tempo / 60000
    const snap = snapshot.epoch !== this.epoch || !this.moving
    this.epoch = snapshot.epoch
    this.anchor = snapshot.beat
    this.anchorAt = now - Math.max(0, snapshot.age)
    this.arrivedAt = now
    this.moving = snapshot.playing
    this.cycle = snapshot.cycle
    if (snap) this.floor = Number.NEGATIVE_INFINITY
  }

  /** The host's position in quarter notes at `now`. */
  beat(now: number): number {
    if (!this.moving) return this.anchor
    const span = Math.min(
      Math.max(0, now - this.anchorAt),
      this.arrivedAt - this.anchorAt + MAX_EXTRAPOLATION_MS,
    )
    let beat = this.anchor + span * this.beatsPerMs
    const { cycle } = this
    if (cycle !== null && this.anchor < cycle.end && beat >= cycle.end)
      beat = cycle.start + ((beat - cycle.end) % (cycle.end - cycle.start))
    if (beat < this.floor && this.floor - beat < HOLD_BEATS) beat = this.floor
    this.floor = beat
    return beat
  }
}
