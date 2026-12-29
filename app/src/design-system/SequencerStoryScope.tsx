import {
  addEnvelope,
  createDefaultPatch,
  type PatchJSON,
  setStepNotes,
  setVoice,
} from "@midiseq/core"
import { Provider } from "jotai"
import { runInAction } from "mobx"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { StoreContext } from "../hooks/useStores"
import { LocalizationContext } from "../localize/useLocalization"
import { BROWSER_UI } from "../platform/browserUI"
import { PlatformUIContext } from "../platform/PlatformUI"
import RootStore from "../stores/RootStore"

/**
 * Real editor state, scoped to one story, with no MIDI, sound or persisted
 * patch. `patch` reworks the story's patch before the editor gets it.
 */
export function SequencerStoryScope({
  patch: rework,
  playback = false,
  children,
}: {
  patch?: (patch: PatchJSON) => PatchJSON
  /** Keep the app's startup patch and run its clock with no output devices. */
  playback?: boolean
  children: ReactNode
}) {
  const [root, setRoot] = useState<RootStore | null>(null)
  // the patch is built once, as the store is
  const reworked = useRef(rework)
  useEffect(() => {
    const values = new Map<string, string>([
      [
        "midiseq.midiOutputs",
        // A remembered, disconnected output keeps the app's routing warning
        // out of the preview without starting a synth or connecting hardware.
        JSON.stringify({
          all: playback ? ["Storybook (silent)"] : [],
          voices: [null, null, null, null],
        }),
      ],
    ])
    const storage: Storage = {
      get length() {
        return values.size
      },
      clear: () => values.clear(),
      getItem: (key) => values.get(key) ?? null,
      key: (index) => [...values.keys()][index] ?? null,
      removeItem: (key) => {
        values.delete(key)
      },
      setItem: (key, value) => {
        values.set(key, value)
      },
    }
    const store = new RootStore({
      requestMIDIAccess: !playback
        ? null
        : async () =>
            Object.assign(new EventTarget(), {
              inputs: new Map<string, MIDIInput>(),
              outputs: new Map<string, MIDIOutput>(),
              onstatechange: null,
              sysexEnabled: false,
            }),
      storage,
      ticker: playback ? undefined : { start() {}, stop() {} },
    })
    if (!playback || reworked.current) {
      runInAction(() => {
        const patch = playback ? store.sequencerStore.patch : editorPatch()
        store.sequencerStore.patch = reworked.current?.(patch) ?? patch
      })
    }
    setRoot(store)
    return () => store.dispose()
  }, [playback])
  if (!root) return <p>Preparing editor…</p>
  return (
    <Provider>
      <StoreContext.Provider value={root}>
        <PlatformUIContext.Provider value={BROWSER_UI}>
          <LocalizationContext.Provider value={{ language: "en" }}>
            {children}
          </LocalizationContext.Provider>
        </PlatformUIContext.Provider>
      </StoreContext.Provider>
    </Provider>
  )
}

function editorPatch() {
  let patch = setStepNotes(
    { ...createDefaultPatch(), pace: "1bar" },
    0,
    [48, 60, 64, 67],
  )
  patch = setVoice(patch, 0, {
    enabled: true,
    rule: "up",
    velocity: 80,
    pace: "8th",
  })
  patch = setVoice(patch, 1, {
    enabled: true,
    rule: "nth",
    velocity: 64,
    pace: "4th",
  })
  patch = setVoice(patch, 2, {
    enabled: true,
    rule: "updown",
    velocity: 96,
    pace: "16th",
  })
  patch = addEnvelope(
    addEnvelope(patch, 0, {
      cc: 74,
      channel: 1,
      shape: "ramps",
      points: [
        { time: 0, value: 24 },
        { time: 0.25, value: 80 },
        { time: 0.5, value: 48 },
        { time: 0.75, value: 110 },
        { time: 1, value: 64 },
      ],
    }),
    0,
    {
      cc: 1,
      channel: 1,
      shape: "steps",
      points: [
        { time: 0, value: 20 },
        { time: 0.25, value: 64 },
        { time: 0.5, value: 100 },
        { time: 0.75, value: 48 },
      ],
    },
  )
  return patch
}
