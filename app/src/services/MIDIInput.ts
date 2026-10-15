import {
  createDefaultMIDIFilter,
  FilterableMessage,
  filterMIDIMessage,
  MIDI_CLOCK,
  MIDI_CONTINUE,
  MIDI_START,
  MIDI_STOP,
  MIDIFilterJSON,
} from "@midiseq/core"

export interface MIDINoteMessage {
  type: "noteOn" | "noteOff"
  channel: number
  note: number
  velocity: number
}

export interface MIDICCMessage {
  type: "cc"
  channel: number
  cc: number
  value: number
}

export interface MIDIClockTick {
  type: "clock"
}

export type MIDISyncMessage =
  | MIDIClockTick
  | { type: "start" | "continue" | "stop" }
  | { type: "position"; position: number }
export type MIDIInputMessage = MIDINoteMessage | MIDICCMessage | MIDISyncMessage

export type MIDIInputListener = (message: MIDIInputMessage) => void

// System messages have no channel and bypass the note/controller filter.

export const parseInputMessage = (
  data: Uint8Array | number[],
): MIDIInputMessage | null => {
  if (data.length === 0) {
    return null
  }
  // a realtime byte stands alone and belongs to no channel
  if (data[0] === MIDI_CLOCK) {
    return { type: "clock" }
  }
  if (data[0] === MIDI_START) return { type: "start" }
  if (data[0] === MIDI_CONTINUE) return { type: "continue" }
  if (data[0] === MIDI_STOP) return { type: "stop" }
  if (data.length < 3) {
    return null
  }
  if (data[0] === 0xf2) {
    return data[1] < 128 && data[2] < 128 && data[1] >= 0 && data[2] >= 0
      ? { type: "position", position: data[1] | (data[2] << 7) }
      : null
  }
  const status = data[0] & 0xf0
  const channel = (data[0] & 0x0f) + 1
  const [, first, second] = data
  if (status === 0x90 && second > 0) {
    return { type: "noteOn", channel, note: first, velocity: second }
  }
  if (status === 0x80 || (status === 0x90 && second === 0)) {
    return { type: "noteOff", channel, note: first, velocity: 0 }
  }
  if (status === 0xb0) {
    return { type: "cc", channel, cc: first, value: second }
  }
  return null
}

/** Kept for the callers that only ever wanted notes. */
export const parseNoteMessage = (
  data: Uint8Array | number[],
): MIDINoteMessage | null => {
  const message = parseInputMessage(data)
  if (
    message === null ||
    (message.type !== "noteOn" && message.type !== "noteOff")
  ) {
    return null
  }
  return message
}

/**
 * Listens to the chosen input ports and hands what the filter allows to its
 * listeners. Several ports can be open at once; a message is treated the same
 * whichever one it came from.
 */
export class MIDIInput {
  private ports: MIDIInputPort[] = []
  private filter: MIDIFilterJSON = createDefaultMIDIFilter()
  private readonly listeners = new Set<MIDIInputListener>()
  private readonly syncListeners = new Set<
    (message: MIDISyncMessage, port: MIDIInputPort | null) => void
  >()
  private notePorts: MIDIInputPort[] | null = null

  setNotePorts(ports: MIDIInputPort[]) {
    this.notePorts = ports
  }

  onSync(
    listener: (message: MIDISyncMessage, port: MIDIInputPort | null) => void,
  ) {
    this.syncListeners.add(listener)
    return () => {
      this.syncListeners.delete(listener)
    }
  }

  setPorts(ports: MIDIInputPort[]) {
    for (const port of this.ports) {
      if (!ports.includes(port)) {
        port.onmidimessage = null
      }
    }
    for (const port of ports) {
      if (!this.ports.includes(port)) {
        port.onmidimessage = (event) => this.handleMessage(event.data, port)
      }
    }
    this.ports = [...ports]
  }

  setFilter(filter: MIDIFilterJSON) {
    this.filter = filter
  }

  on(listener: MIDIInputListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  // Lets go of the ports, which outlive it, and of its listeners.
  dispose() {
    this.setPorts([])
    this.listeners.clear()
    this.syncListeners.clear()
  }

  handleMessage(
    data: Uint8Array | number[] | null,
    port: MIDIInputPort | null = null,
  ) {
    if (data === null) {
      return
    }
    const parsed = parseInputMessage(data)
    if (parsed === null) {
      return
    }
    // a filter is about channels, notes and controllers; a clock has none
    if (!("channel" in parsed)) {
      for (const listener of this.syncListeners) listener(parsed, port)
      for (const listener of this.listeners) {
        listener(parsed)
      }
      return
    }
    if (
      port !== null &&
      this.notePorts !== null &&
      !this.notePorts.includes(port)
    )
      return
    const allowed = filterMIDIMessage(
      parsed as FilterableMessage,
      this.filter,
    ) as MIDIInputMessage | null
    if (allowed === null) {
      return
    }
    for (const listener of this.listeners) {
      listener(allowed)
    }
  }
}

// The part of a Web MIDI input the service needs.
export interface MIDIInputPort {
  onmidimessage: ((event: { data: Uint8Array | null }) => void) | null
}
