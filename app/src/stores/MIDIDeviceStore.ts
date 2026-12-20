import {
  createDefaultMIDIFilter,
  MIDIFilterJSON,
  VOICE_COUNT,
  VoiceIndex,
} from "@midiseq/core"
import { computed, makeObservable, observable, reaction } from "mobx"
import { defaultStorage, read, write } from "./storage"

export type OutputSlot = "all" | VoiceIndex

/**
 * Ports are remembered by name, which survives replugging and restarts,
 * unlike Web MIDI port ids. `all` is every port that takes the whole
 * sequence; a voice can name one port of its own as well.
 */
export interface OutputNames {
  all: string[]
  voices: (string | null)[]
}

export type RequestMIDIAccess = () => Promise<MIDIAccess>
export type QueryMIDIPermission = () => Promise<PermissionStatus>
export type MIDIPermission = "granted" | "denied" | "prompt" | "unknown"

// Chosen like a port, but resolved to the built-in synth rather than one
export const BUILTIN_OUTPUT = "Built-in synth"

const STORAGE_KEY = "midiseq.midiOutputs"
const INPUT_STORAGE_KEY = "midiseq.midiInput"
const FILTER_STORAGE_KEY = "midiseq.midiFilter"
const CLOCK_STORAGE_KEY = "midiseq.midiClock"
const MODULATION_CCS_STORAGE_KEY = "midiseq.midiModulationCCs"

const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((name) => typeof name === "string") : []

/** Older versions kept one input name and a receive channel beside it. */
const loadInputNames = (storage: Storage | null): string[] => {
  const saved = read(storage, INPUT_STORAGE_KEY)
  if (saved !== null && typeof saved === "object" && "name" in saved) {
    const name = (saved as { name: unknown }).name
    return typeof name === "string" ? [name] : []
  }
  return names(saved)
}

/** Older versions sent the whole sequence to at most one port. */
const loadOutputNames = (
  storage: Storage | null,
  builtInOutput: boolean,
): OutputNames => {
  const empty: OutputNames = {
    all: [],
    voices: Array.from({ length: VOICE_COUNT }, () => null),
  }
  const saved = read(storage, STORAGE_KEY)
  if (saved === null || typeof saved !== "object") {
    // nothing chosen yet, so the first run is heard without a port
    return builtInOutput ? { ...empty, all: [BUILTIN_OUTPUT] } : empty
  }
  const { all, voices } = saved as { all: unknown; voices: unknown }
  // where there is no built-in synth (the plugin), a name saved for it
  // routes nowhere, so it isn't kept
  const kept = (name: string | null) =>
    builtInOutput || name !== BUILTIN_OUTPUT ? name : null
  return {
    all: (typeof all === "string" ? [all] : names(all)).filter(
      (name) => kept(name) !== null,
    ),
    voices:
      Array.isArray(voices) && voices.length === VOICE_COUNT
        ? (voices as (string | null)[]).map(kept)
        : empty.voices,
  }
}

const loadFilter = (storage: Storage | null): MIDIFilterJSON => {
  const fallback = createDefaultMIDIFilter()
  const saved = read(storage, FILTER_STORAGE_KEY)
  if (saved === null || typeof saved !== "object") {
    return fallback
  }
  const { channels, noteLow, noteHigh, transpose, ccs } =
    saved as Partial<MIDIFilterJSON>
  const numbers = (value: unknown, or: number[]) =>
    Array.isArray(value) && value.every((n) => typeof n === "number")
      ? value
      : or
  const number = (value: unknown, or: number) =>
    typeof value === "number" ? value : or
  return {
    channels: numbers(channels, fallback.channels),
    noteLow: number(noteLow, fallback.noteLow),
    noteHigh: number(noteHigh, fallback.noteHigh),
    transpose: number(transpose, fallback.transpose),
    ccs: numbers(ccs, fallback.ccs),
  }
}

const defaultRequestAccess = (): RequestMIDIAccess | null =>
  typeof navigator !== "undefined" &&
  typeof navigator.requestMIDIAccess === "function"
    ? () => navigator.requestMIDIAccess({ sysex: false })
    : null

const defaultQueryPermission = (): QueryMIDIPermission | null =>
  typeof navigator !== "undefined" && navigator.permissions !== undefined
    ? () =>
        navigator.permissions.query({
          name: "midi",
          sysex: false,
          // "midi" is a valid permission name but missing from the DOM types
        } as unknown as PermissionDescriptor)
    : null

/** Sync routing is independent from note recording and voice outputs. */
export interface ClockSettings {
  send: boolean
  followTempo: boolean
  sendTransport: boolean
  sendPosition: boolean
  followTransport: boolean
  input: string | null
  outputs: string[] | null
  offsetMs: number
}

const loadClock = (storage: Storage | null): ClockSettings => {
  const saved = read(storage, CLOCK_STORAGE_KEY)
  const value = (
    saved !== null && typeof saved === "object" ? saved : {}
  ) as Partial<ClockSettings>
  return {
    send: value.send !== false,
    followTempo: value.followTempo === true,
    sendTransport:
      value.sendTransport === undefined
        ? value.send !== false
        : value.sendTransport === true,
    sendPosition: value.sendPosition === true,
    followTransport: value.followTransport === true,
    input: typeof value.input === "string" ? value.input : null,
    outputs: Array.isArray(value.outputs) ? names(value.outputs) : null,
    offsetMs:
      typeof value.offsetMs === "number" && Number.isFinite(value.offsetMs)
        ? Math.max(-100, Math.min(100, value.offsetMs))
        : 0,
  }
}

export const portName = (port: MIDIPort): string => port.name ?? port.id

// they go out unless that was turned off
const loadModulationCCs = (storage: Storage | null): boolean =>
  read(storage, MODULATION_CCS_STORAGE_KEY) !== false

export class MIDIDeviceStore {
  outputs: MIDIOutput[] = []
  inputs: MIDIInput[] = []
  isLoading = false
  requestError: Error | null = null
  // true once the browser has handed over MIDI access
  hasAccess = false
  permission: MIDIPermission = "unknown"
  outputNames: OutputNames
  inputNames: string[]
  filter: MIDIFilterJSON
  clock: ClockSettings
  // whether the envelopes whose CC drives a setting go to the outputs too
  sendModulationCCs: boolean

  private readonly requestAccess: RequestMIDIAccess | null
  private readonly queryPermission: QueryMIDIPermission | null
  private disposers: (() => void)[]
  // what it listens to, to stop listening when disposed
  private access: MIDIAccess | null = null
  private permissionStatus: PermissionStatus | null = null
  private disposed = false
  // whether the "Built-in synth" output exists: false in the plugin, which
  // has no synth
  private readonly builtInOutput: boolean

  constructor(
    requestAccess: RequestMIDIAccess | null = defaultRequestAccess(),
    storage: Storage | null = defaultStorage(),
    queryPermission: QueryMIDIPermission | null = defaultQueryPermission(),
    { builtInOutput = true }: { builtInOutput?: boolean } = {},
  ) {
    this.requestAccess = requestAccess
    this.queryPermission = queryPermission
    this.builtInOutput = builtInOutput
    this.outputNames = loadOutputNames(storage, builtInOutput)
    this.inputNames = loadInputNames(storage)
    this.filter = loadFilter(storage)
    this.clock = loadClock(storage)
    this.sendModulationCCs = loadModulationCCs(storage)

    makeObservable(this, {
      outputs: observable.ref,
      inputs: observable.ref,
      isLoading: observable,
      requestError: observable,
      hasAccess: observable,
      permission: observable,
      outputNames: observable.ref,
      inputNames: observable.ref,
      filter: observable.ref,
      clock: observable.ref,
      sendModulationCCs: observable,
      // keepAlive caches the value between reads outside a reaction, so React
      // gets the same array back until the ports actually change
      connectedOutputNames: computed({ keepAlive: true }),
      connectedInputNames: computed({ keepAlive: true }),
      assignment: computed({ keepAlive: true }),
      inputPorts: computed({ keepAlive: true }),
    })

    this.disposers = [
      reaction(
        () => this.outputNames,
        (value) => write(storage, STORAGE_KEY, value),
      ),
      reaction(
        () => this.inputNames,
        (value) => write(storage, INPUT_STORAGE_KEY, value),
      ),
      reaction(
        () => this.filter,
        (value) => write(storage, FILTER_STORAGE_KEY, value),
      ),
      reaction(
        () => this.clock,
        (value) => write(storage, CLOCK_STORAGE_KEY, value),
      ),
      reaction(
        () => this.sendModulationCCs,
        (value) => write(storage, MODULATION_CCS_STORAGE_KEY, value),
      ),
    ]
  }

  /**
   * Stops saving the settings, and stops listening to the browser's MIDI
   * access and permission, which outlive the store. Access granted after
   * this is left alone.
   */
  dispose = () => {
    this.disposed = true
    for (const dispose of this.disposers) {
      dispose()
    }
    this.disposers = []
    if (this.access !== null) {
      this.access.onstatechange = null
      this.access = null
    }
    if (this.permissionStatus !== null) {
      this.permissionStatus.onchange = null
      this.permissionStatus = null
    }
  }

  get isSupported(): boolean {
    return this.requestAccess !== null
  }

  /**
   * Asks for MIDI access as the app starts, which is where the browser shows
   * its permission prompt. A browser that already refused is left alone; the
   * settings dialog's Enable MIDI button asks again from a click.
   */
  connectOnStart = async () => {
    await this.refreshPermission()
    if (this.permission !== "denied") {
      await this.requestMIDIAccess()
    }
  }

  refreshPermission = async () => {
    if (this.queryPermission === null) {
      return
    }
    try {
      const status = await this.queryPermission()
      if (this.disposed) {
        return
      }
      this.permission = status.state as MIDIPermission
      if (this.permissionStatus !== null) {
        this.permissionStatus.onchange = null
      }
      status.onchange = () => {
        this.permission = status.state as MIDIPermission
      }
      this.permissionStatus = status
    } catch {
      // Firefox and Safari don't answer for "midi"
      this.permission = "unknown"
    }
  }

  // Call this from a click so the browser can show its permission prompt.
  requestMIDIAccess = async () => {
    if (this.requestAccess === null) {
      return
    }
    this.isLoading = true
    this.requestError = null
    try {
      const access = await this.requestAccess()
      if (this.disposed) {
        return
      }
      this.updatePorts(access)
      if (this.access !== null) {
        this.access.onstatechange = null
      }
      access.onstatechange = () => this.updatePorts(access)
      this.access = access
      this.hasAccess = true
    } catch (error) {
      this.requestError =
        error instanceof Error ? error : new Error(String(error))
    } finally {
      this.isLoading = false
      await this.refreshPermission()
    }
  }

  // Ticking a port sends the whole sequence to it as well.
  toggleOutput = (name: string, on: boolean) => {
    const all = this.outputNames.all.filter((current) => current !== name)
    this.outputNames = { ...this.outputNames, all: on ? [...all, name] : all }
  }

  setVoiceOutput = (voice: VoiceIndex, name: string | null) => {
    this.outputNames = {
      ...this.outputNames,
      voices: this.outputNames.voices.map((current, index) =>
        index === voice ? name : current,
      ),
    }
  }

  toggleInput = (name: string, on: boolean) => {
    const rest = this.inputNames.filter((current) => current !== name)
    this.inputNames = on ? [...rest, name] : rest
  }

  setFilter = (changes: Partial<MIDIFilterJSON>) => {
    this.filter = { ...this.filter, ...changes }
  }

  setClock = (changes: Partial<ClockSettings>) => {
    this.clock = { ...this.clock, ...changes }
  }

  setSendModulationCCs = (send: boolean) => {
    this.sendModulationCCs = send
  }

  get connectedInputNames(): string[] {
    return [
      ...new Set(
        this.inputs
          .filter((input) => input.state === "connected")
          .map(portName),
      ),
    ]
  }

  // The chosen inputs that are currently connected.
  get inputPorts(): MIDIInput[] {
    return this.inputs.filter(
      (input) =>
        input.state === "connected" &&
        this.inputNames.includes(portName(input)),
    )
  }

  get connectedOutputNames(): string[] {
    return [
      ...(this.builtInOutput ? [BUILTIN_OUTPUT] : []),
      ...new Set(
        this.outputs
          .filter((output) => output.state === "connected")
          .map(portName),
      ),
    ]
  }

  /**
   * The chosen ports, resolved. `all` lines up with the chosen names, with a
   * null where the port is missing or is the built-in synth, which the store
   * knows nothing about.
   */
  get assignment(): {
    all: (MIDIOutput | null)[]
    voices: (MIDIOutput | null)[]
  } {
    const resolve = (name: string | null) =>
      name === null || name === BUILTIN_OUTPUT
        ? null
        : (this.outputs.find(
            (output) =>
              output.state === "connected" && portName(output) === name,
          ) ?? null)
    return {
      all: this.outputNames.all.map(resolve),
      voices: this.outputNames.voices.map(resolve),
    }
  }

  private updatePorts(access: MIDIAccess) {
    this.outputs = Array.from(access.outputs.values())
    this.inputs = Array.from(access.inputs.values())
  }
}
