import { reaction } from "mobx"
import type { AudioServices } from "../platform/Platform"
import type { MIDIInputPort } from "../services/MIDIInput"
import { MIDISink } from "../services/MIDISink"
import { OutputAssignment } from "../services/OutputRouter"
import type { AppStore } from "./AppStore"
import { BUILTIN_OUTPUT, portName } from "./MIDIDeviceStore"
import { registerUsageReactions } from "./usageReactions"

// Same ports in the same slots, so a hot-plug of an unrelated device doesn't
// disturb playback.
const sameAssignment = (a: OutputAssignment, b: OutputAssignment) =>
  a.all.length === b.all.length &&
  a.all.every((sink, index) => sink === b.all[index]) &&
  a.voices.every((voice, index) => voice === b.voices[index])

/**
 * Wires the stores and services together, and returns what unwires them
 * again: every reaction, the listener on the MIDI input, and what tells
 * analytics of their use.
 */
export const registerReactions = (rootStore: AppStore): (() => void) => {
  const {
    midiTransport,
    midiDeviceStore,
    midiInput,
    player,
    playbackSettings,
    recorder,
    sequencerStore,
    audio,
  } = rootStore
  const disposers: (() => void)[] = [registerUsageReactions(rootStore)]

  // Outputs are ports, except where the built-in sound was chosen; that slot
  // gets the synth once it has loaded.
  disposers.push(
    reaction(
      () => {
        const { assignment, outputNames } = midiDeviceStore
        const sink = (name: string | null, port: MIDISink | null) =>
          name === BUILTIN_OUTPUT ? (audio?.synthStore.synth ?? null) : port
        return {
          all: assignment.all
            .map((port, index) => sink(outputNames.all[index], port))
            .filter((out): out is MIDISink => out !== null),
          voices: assignment.voices.map((port, index) =>
            sink(outputNames.voices[index], port),
          ),
        }
      },
      (outputs) => player.setOutputs(outputs),
      { fireImmediately: true, equals: sameAssignment },
    ),
  )

  // the built-in synth's wiring, where there is one (never in the plugin)
  if (audio !== null) {
    disposers.push(...synthReactions(rootStore, audio))
  }

  disposers.push(
    reaction(
      () => {
        const notes = midiDeviceStore.inputPorts
        const source = midiDeviceStore.clock.input
        const sync =
          source === null
            ? []
            : midiDeviceStore.inputs.filter(
                (port) =>
                  port.state === "connected" && portName(port) === source,
              )
        return { notes, ports: [...new Set([...notes, ...sync])] }
      },
      // a Web MIDI input is a wider type than the service needs
      ({ notes, ports }) => {
        midiInput.setNotePorts(notes as MIDIInputPort[])
        midiInput.setPorts(ports as MIDIInputPort[])
        midiTransport.disconnect(ports.map(portName))
      },
      {
        fireImmediately: true,
        equals: (a, b) =>
          a.ports.length === b.ports.length &&
          a.ports.every((port, index) => port === b.ports[index]) &&
          a.notes.length === b.notes.length &&
          a.notes.every((port, index) => port === b.notes[index]),
      },
    ),
  )

  disposers.push(
    reaction(
      () => midiDeviceStore.filter,
      (filter) => midiInput.setFilter(filter),
      { fireImmediately: true },
    ),
  )

  /**
   * Pressing Play ends a take, however it is pressed. Steps recorded while
   * stopped are then heard back without what is played over them being
   * written in. Arming Record once playing still records on top — which is
   * how a knob is recorded as a curve.
   */
  disposers.push(
    reaction(
      () => player.isPlaying,
      (playing) => {
        if (playing) {
          recorder.setRecording(false)
        }
      },
    ),
  )

  disposers.push(
    reaction(
      () => !player.isPlaying || player.isPaused,
      (stopped) => {
        if (stopped) midiTransport.halt()
      },
    ),
  )

  disposers.push(
    reaction(
      () => midiDeviceStore.clock,
      (clock) => {
        player.setSendClock(clock.send && !clock.followTempo)
        player.setSendTransport(
          clock.sendTransport && !clock.followTransport,
          clock.sendPosition,
        )
        midiTransport.configure({
          followTempo: clock.followTempo,
          followTransport: clock.followTransport,
          input: clock.input,
          offsetMs: clock.offsetMs,
        })
      },
      { fireImmediately: true },
    ),
  )

  disposers.push(
    reaction(
      () => midiDeviceStore.sendModulationCCs,
      (send) => player.setSendModulationCCs(send),
      { fireImmediately: true },
    ),
  )

  disposers.push(
    reaction(
      () => playbackSettings.accentAmount,
      (amount) => player.setAccentAmount(amount),
      { fireImmediately: true },
    ),
  )

  disposers.push(
    reaction(
      () => {
        const { clock, outputNames, outputs } = midiDeviceStore
        const names = clock.outputs ?? outputNames.all
        return outputs.filter(
          (port) =>
            port.state === "connected" &&
            names.includes(portName(port)) &&
            !(
              clock.followTempo &&
              portName(port) === (clock.input ?? midiTransport.source)
            ),
        )
      },
      (outputs) => {
        // Cancel queued messages on the old route before changing sync ports.
        if (player.isPlaying) player.stop()
        rootStore.outputRouter.setClockOutputs(outputs, performance.now())
      },
      {
        fireImmediately: true,
        equals: (a, b) =>
          a.length === b.length && a.every((port, index) => port === b[index]),
      },
    ),
  )

  /**
   * The dedicated sync listener receives its source independently from notes.
   */
  disposers.push(
    midiInput.onSync((message, port) =>
      midiTransport.receive(
        message,
        port === null ? "MIDI" : portName(port as MIDIInput),
      ),
    ),
  )

  disposers.push(
    reaction(
      () => sequencerStore.patch,
      (patch) => {
        player.setPatch(patch)
        // any edit means the file on disk is behind
        sequencerStore.isSaved = false
      },
    ),
  )

  return () => {
    for (const dispose of disposers) {
      dispose()
    }
  }
}

/**
 * The built-in synth follows the outputs and the voices' instruments. Only
 * the browser has one; imported instrument choices mean nothing elsewhere.
 */
const synthReactions = (
  { midiDeviceStore, sequencerStore }: AppStore,
  { synthStore, soundFonts }: AudioServices,
): (() => void)[] => {
  const synth: (() => void)[] = []
  /**
   * The built-in sound loads its SoundFont as soon as it is wanted, at
   * startup when it was chosen last time, and again whenever another font is
   * picked. Choosing it is a click, which lets its audio start; at startup,
   * with no click yet, the first click anywhere does.
   */
  synth.push(
    reaction(
      () => {
        const { outputNames } = midiDeviceStore
        const wanted = [...outputNames.all, ...outputNames.voices].includes(
          BUILTIN_OUTPUT,
        )
        return wanted ? soundFonts.selectedId : null
      },
      (id) => {
        if (id !== null) {
          void synthStore.use(id, soundFonts.bytes)
          synthStore.resume()
        }
      },
      { fireImmediately: true },
    ),
  )

  // Each voice's instrument follows its channel and program, and is set
  // again on each SoundFont loaded.
  synth.push(
    reaction(
      () => ({
        ready: synthStore.synth,
        font: synthStore.fontId,
        voices: sequencerStore.patch.voices.map((voice) => ({
          channel: voice.channel,
          program: voice.program,
        })),
      }),
      ({ ready, voices }) => {
        for (const { channel, program } of voices) {
          ready?.setProgram(channel, program)
        }
      },
      {
        fireImmediately: true,
        equals: (a, b) =>
          a.ready === b.ready &&
          a.font === b.font &&
          a.voices.every(
            (voice, index) =>
              voice.channel === b.voices[index].channel &&
              voice.program === b.voices[index].program,
          ),
      },
    ),
  )

  return synth
}
