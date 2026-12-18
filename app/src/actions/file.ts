import {
  createDefaultPatch,
  createFile,
  createPatternsFile,
  FILE_EXTENSION,
  generatePatchNoun,
  MIDI_EXTENSION,
  MidiExportOptions,
  PATTERNS_EXTENSION,
  PatchJSON,
  parseFile,
  parsePatternsFile,
  SequenceCC,
  StepIndex,
  sequenceCCs,
  serializeFile,
  serializePatterns,
  VoiceIndex,
  voiceSwitchedOn,
  withPatchName,
} from "@midiseq/core"
import { useCallback, useEffect, useRef } from "react"
import type { AudioRenderProgress } from "../audio/audioExport"
import { useAccentAmount } from "../hooks/useAccentAmount"
import { useStores } from "../hooks/useStores"
import {
  errorMessage,
  formatInPage,
  LocalizationKey,
} from "../localize/messages"
import { AudioRenderCancelled, AudioRenderJob } from "../services/AudioRenderer"
import { track, trackFailure } from "../services/analytics"
import {
  isGone,
  MIDI_FILE,
  MP3_FILE,
  PATTERNS_FILE,
  PickedFile,
  WAV_FILE,
} from "../services/FileService"
import { MidiExportCancelled } from "../services/MidiExporter"
import {
  MidiImportCancelled,
  MidiImportSession,
} from "../services/MidiImportSession"
import { RecentFile, RecentKind } from "../services/RecentFilesStorage"
import { ccKey, ExportSettingsStore } from "../stores/ExportSettingsStore"
import { RecentFilesStore } from "../stores/RecentFilesStore"
import { usePatchEditor } from "./patch"

const nameFor = (fileName: string | null, patchName: string) =>
  fileName ?? `${patchName === "" ? "untitled" : patchName}${FILE_EXTENSION}`

// "Bassline.midiseq.json" exports its patterns as
// "Bassline.midiseq-patterns.json"
const patternsNameFor = (fileName: string | null, patchName: string) =>
  `${exportBaseNameFor(fileName, patchName)}${PATTERNS_EXTENSION}`

// "Bassline.midiseq.json" is "Bassline" once exported, before its extension
export const exportBaseNameFor = (
  fileName: string | null,
  patchName: string,
) => {
  const name = nameFor(fileName, patchName)
  return name.endsWith(FILE_EXTENSION)
    ? name.slice(0, -FILE_EXTENSION.length)
    : name.replace(/\.json$/i, "")
}

// "Bassline.midiseq.json" exports as "Bassline.mid"
const midiNameFor = (fileName: string | null, patchName: string) =>
  `${exportBaseNameFor(fileName, patchName)}${MIDI_EXTENSION}`

// A picker or a write that fails would otherwise leave a click that did
// nothing at all.
const attempt = async <T>(
  what: Attempt,
  run: () => Promise<T>,
): Promise<T | null> => {
  try {
    return await run()
  } catch (error) {
    trackFailure(what, error)
    complain(what, error)
    return null
  }
}

// What each attempt is called in analytics, and what it says on failing.
const FAILURES = {
  "open a file": "sequencer-failed-open-file",
  "save the patch": "sequencer-failed-save-patch",
  "export the patterns": "sequencer-failed-export-patterns",
  "import patterns": "sequencer-failed-import-patterns",
  "export MIDI": "sequencer-failed-export-midi",
  "export the step as MIDI": "sequencer-failed-export-step",
  "save the audio": "sequencer-failed-save-audio",
  "load the SoundFont": "sequencer-failed-load-soundfont",
  "render the audio": "sequencer-failed-render-audio",
  "open the MIDI file": "sequencer-failed-open-midi",
  "read the MIDI file": "sequencer-failed-read-midi",
} as const satisfies Record<string, LocalizationKey>
type Attempt = keyof typeof FAILURES

// "Couldn't save the patch.", then why, if there's more to say
const alertFailure = (failed: string, error: unknown) =>
  window.alert(
    error instanceof Error ? `${failed} ${errorMessage(error)}` : failed,
  )

const complain = (what: Attempt, error: unknown) =>
  alertFailure(formatInPage(FAILURES[what]), error)

/**
 * A recent file read again: a file since moved or deleted comes off its
 * list, saying so, and anything else that goes wrong says what.
 */
const attemptRecent = async <T>(
  recentFiles: RecentFilesStore,
  kind: RecentKind,
  recent: RecentFile,
  run: () => Promise<T>,
): Promise<T | null> => {
  try {
    return await run()
  } catch (error) {
    // what was being done, without the file's name
    trackFailure(`open a recent ${kind} file`, error)
    if (isGone(error)) {
      window.alert(formatInPage("sequencer-recent-gone", { name: recent.name }))
      await recentFiles.remove(kind, recent)
    } else {
      alertFailure(
        formatInPage("sequencer-failed-open-recent", { name: recent.name }),
        error,
      )
    }
    return null
  }
}

export function useFileActions() {
  const {
    sequencerStore,
    history,
    fileService,
    autoSave,
    recorder,
    recentFiles,
    player,
  } = useStores()

  /**
   * Each of these acts on the whole patch, so a take ends first: a save
   * writes the patch as the take left it rather than one still being played
   * into, and a new or opened patch doesn't carry on recording into itself.
   */
  const endTake = useCallback(() => recorder.setRecording(false), [recorder])

  const load = useCallback(
    (patch: ReturnType<typeof createDefaultPatch>, fileName: string | null) => {
      sequencerStore.patch = patch
      sequencerStore.fileName = fileName
      sequencerStore.isSaved = true
      // a fresh document starts with a clean slate
      history.clear()
      autoSave.clear()
    },
    [sequencerStore, history, autoSave],
  )

  const confirmDiscard = useCallback(
    () =>
      sequencerStore.isSaved ||
      window.confirm(formatInPage("sequencer-confirm-discard")),
    [sequencerStore],
  )

  // the patch's file goes to the top of the recent patches, once it has one
  const remember = useCallback(
    (name: string) => {
      const handle = fileService.currentHandle
      if (handle !== null) {
        void recentFiles.add("patch", { name, handle })
      }
    },
    [fileService, recentFiles],
  )

  // `source` says whether the file was picked or was a recent one
  const loadText = useCallback(
    (opened: { name: string; text: string }, source: "picker" | "recent") => {
      const result = parseFile(opened.text)
      if (!result.ok) {
        window.alert(
          `${formatInPage("sequencer-failed-read-patch")} ${result.error}`,
        )
        return
      }
      // Older unnamed patches use their filename, including recent files.
      load(
        withPatchName(result.patch, exportBaseNameFor(opened.name, "")),
        opened.name,
      )
      remember(opened.name)
      track("patch_open", { source })
    },
    [load, remember],
  )

  const saved = useCallback(
    (name: string | null, method: "save" | "save_as") => {
      if (name !== null) {
        sequencerStore.fileName = name
        sequencerStore.isSaved = true
        autoSave.clear()
        remember(name)
        track("patch_save", { method })
      }
    },
    [sequencerStore, autoSave, remember],
  )

  return {
    newPatch: useCallback(() => {
      if (confirmDiscard()) {
        endTake()
        // The new patch starts stopped. stop() also releases every sounding
        // note; it runs after the discard prompt so cancelling keeps playing.
        player.stop()
        load(withPatchName(createDefaultPatch()), null)
        track("patch_new")
      }
    }, [confirmDiscard, endTake, load, player]),

    open: useCallback(async () => {
      if (!confirmDiscard()) {
        return
      }
      endTake()
      const opened = await attempt("open a file", () => fileService.open())
      if (opened !== null) {
        // a picked file replaces the patch, so it stops like File → New does;
        // a cancelled picker (null) leaves playback alone
        player.stop()
        loadText(opened, "picker")
      }
    }, [confirmDiscard, endTake, fileService, loadText]),

    /** A patch from the recent ones, opened again without a picker. */
    openRecent: useCallback(
      async (recent: RecentFile) => {
        if (!confirmDiscard()) {
          return
        }
        endTake()
        const opened = await attemptRecent(recentFiles, "patch", recent, () =>
          fileService.reopen(recent.handle),
        )
        if (opened !== null) {
          player.stop()
          loadText(opened, "recent")
        }
      },
      [confirmDiscard, endTake, fileService, recentFiles, loadText, player],
    ),

    save: useCallback(async () => {
      endTake()
      const text = serializeFile(createFile(sequencerStore.patch))
      const name = await attempt("save the patch", () =>
        fileService.save(
          text,
          nameFor(sequencerStore.fileName, sequencerStore.patch.name),
        ),
      )
      saved(name, "save")
    }, [endTake, sequencerStore, fileService, saved]),

    saveAs: useCallback(async () => {
      endTake()
      const text = serializeFile(createFile(sequencerStore.patch))
      const name = await attempt("save the patch", () =>
        fileService.saveAs(
          text,
          `${exportBaseNameFor(sequencerStore.fileName, sequencerStore.patch.name)} ${generatePatchNoun()}${FILE_EXTENSION}`,
        ),
      )
      saved(name, "save_as")
    }, [endTake, sequencerStore, fileService, saved]),
  }
}

/**
 * Every voice's dots on their own, to try against another patch. Exporting
 * leaves the patch's file alone; importing is one undoable edit that swaps
 * the patterns in and keeps each voice's other settings.
 */
export function usePatternFileActions() {
  const { sequencerStore, fileService } = useStores()
  const { replacePatterns } = usePatchEditor()

  return {
    exportPatterns: useCallback(async () => {
      const text = serializePatterns(createPatternsFile(sequencerStore.patch))
      const name = await attempt("export the patterns", () =>
        fileService.saveCopy(
          text,
          patternsNameFor(sequencerStore.fileName, sequencerStore.patch.name),
          PATTERNS_FILE,
        ),
      )
      if (name !== null) {
        track("patterns_export")
      }
    }, [sequencerStore, fileService]),

    importPatterns: useCallback(async () => {
      const opened = await attempt("import patterns", () =>
        fileService.openCopy(PATTERNS_FILE),
      )
      if (opened === null) {
        return
      }
      const result = parsePatternsFile(opened.text)
      if (!result.ok) {
        window.alert(
          `${formatInPage("sequencer-failed-read-patterns")} ${result.error}`,
        )
        return
      }
      replacePatterns(result.voices)
      track("patterns_import")
    }, [fileService, replacePatterns]),
  }
}

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

/**
 * Whether one of the CCs a patch can send goes in as the export settings
 * stand: ticked, and not one of those driving a setting while they are left
 * out — unless a mod output sends it too, which still goes in.
 */
export const exportsCC = (
  settings: Pick<ExportSettingsStore, "excludedCCs" | "modulationCCs">,
  each: SequenceCC,
): boolean =>
  !settings.excludedCCs.includes(ccKey(each)) &&
  (settings.modulationCCs ||
    each.modulation === undefined ||
    each.mods.length > 0)

/**
 * The export settings as they apply to a patch: the voices ticked that play
 * — on, or switched on by a step's envelope —
 * and the CCs ticked among `ccs`, the ones it can send.
 */
export const exportOptionsFor = (
  settings: Pick<
    ExportSettingsStore,
    "voices" | "excludedCCs" | "modulationCCs" | "layout" | "passes"
  >,
  patch: PatchJSON,
  ccs: SequenceCC[],
): MidiExportOptions => ({
  voices: VOICES.filter(
    (index) => voiceSwitchedOn(patch, index) && settings.voices[index],
  ),
  ccs: ccs
    .filter((each) => exportsCC(settings, each))
    .map(({ cc, channel }) => ({ cc, channel })),
  modulationCCs: settings.modulationCCs,
  layout: settings.layout,
  passes: settings.passes,
})

// Characters a file's name can't hold somewhere, and the colon that would
// end the name early in a drag's DownloadURL
const UNSAFE_IN_FILE_NAME = /[\\/:*?"<>|]/g

// The patch "Velvet Heron" exports its step 3 as "Velvet Heron step 3.mid";
// one with no name goes by its file's, "Bassline step 3.mid"
export const stepMidiNameFor = (
  fileName: string | null,
  patchName: string,
  step: number,
) => {
  const base =
    patchName.trim() !== ""
      ? patchName.trim()
      : exportBaseNameFor(fileName, patchName)
  return `${base.replace(UNSAFE_IN_FILE_NAME, "-")} step ${step + 1}${MIDI_EXTENSION}`
}

// A performance rolls chance afresh each time, and so does an export.
const freshSeed = () => Math.floor(Math.random() * 2 ** 32)

/**
 * The sequence, or one step of it, as a MIDI file, with the export settings:
 * worked out at once and in silence, as a performance would go — chance and
 * the random rules rolled afresh, accents moving velocities by this
 * machine's amount. Written as a copy, leaving the patch's own file alone.
 * Destinations are acquired in the gesture; rendering and encoding run off-thread.
 */
export function useMidiExport() {
  const { sequencerStore, fileService, exportSettings, midiExporter } =
    useStores()
  const { accentAmount } = useAccentAmount()

  const save = useCallback(
    async (step?: StepIndex) => {
      const patch = sequencerStore.patch
      const options = exportOptionsFor(
        exportSettings,
        patch,
        sequenceCCs(patch, step === undefined ? undefined : [step]),
      )
      try {
        const name = await midiExporter.save(
          fileService,
          step === undefined
            ? midiNameFor(sequencerStore.fileName, patch.name)
            : stepMidiNameFor(sequencerStore.fileName, patch.name, step),
          {
            patch,
            step,
            options: { ...options, accentAmount, seed: freshSeed() },
          },
        )
        if (name !== null)
          track("midi_export", {
            scope: step === undefined ? "sequence" : "step",
            method: "file",
          })
        return name
      } catch (error) {
        if (!(error instanceof MidiExportCancelled)) {
          const what =
            step === undefined ? "export MIDI" : "export the step as MIDI"
          trackFailure(what, error)
          complain(what, error)
        }
        return null
      }
    },
    [sequencerStore, exportSettings, accentAmount, midiExporter, fileService],
  )

  return {
    exportSequence: useCallback(() => save(), [save]),
    exportStep: useCallback((step: StepIndex) => save(step), [save]),
  }
}

/**
 * Where a render is: fetching its SoundFont, then finding its level and
 * playing it into its file, then keeping the file.
 */
export type AudioRenderStatus =
  | { phase: "loading" }
  | AudioRenderProgress
  | { phase: "saving" }

/**
 * The sequence rendered to an audio file through the built-in sound's
 * SoundFont, with the audio export settings, on a thread of its own. Where
 * it goes is asked first, while the click that started it still lets a
 * picker open; the file named `name` is then written a piece at a time as
 * it is made, and kept once it is all written. Chance is rolled afresh and
 * accents move velocities as they do when playing, and the CCs driving
 * settings reach the synth if they reach the outputs. `done` is the name
 * written, or null if nothing was — the picker dismissed, the render
 * cancelled, or a failure, which says why — leaving the file as it was.
 */
export function useAudioRender() {
  const {
    sequencerStore,
    fileService,
    soundFonts,
    audioExportSettings,
    audioRenderer,
    midiDeviceStore,
    playbackSettings,
  } = useStores()

  return useCallback(
    (name: string, onStatus: (status: AudioRenderStatus) => void) => {
      let cancelled = false
      let job: AudioRenderJob | null = null
      const done = (async () => {
        const patch = sequencerStore.patch
        const { settings } = audioExportSettings
        const kind = settings.format === "mp3" ? MP3_FILE : WAV_FILE
        const file = await attempt("save the audio", () =>
          fileService.streamCopyLater(`${name}${kind.extension}`, kind),
        )
        if (file === null || cancelled) {
          return null
        }
        const written = await (async () => {
          onStatus({ phase: "loading" })
          // a copy of its own, since the render takes it
          const soundFont = await attempt("load the SoundFont", () =>
            soundFonts.bytes(soundFonts.selectedId),
          )
          if (soundFont === null || cancelled) {
            return null
          }
          job = audioRenderer(
            {
              patch,
              soundFont,
              settings,
              seed: freshSeed(),
              accentAmount: playbackSettings.accentAmount,
              modulationCCs: midiDeviceStore.sendModulationCCs,
            },
            onStatus,
            (bytes) => file.write(bytes),
          )
          const { result } = job
          return attempt("render the audio", async () => {
            try {
              await result
              return true
            } catch (error) {
              if (error instanceof AudioRenderCancelled) {
                return null
              }
              throw error
            }
          })
        })()
        if (written === null) {
          // what was written of it goes, leaving the file as it was
          await file.abort().catch(() => {})
          return null
        }
        onStatus({ phase: "saving" })
        const kept = await attempt("save the audio", () => file.close())
        if (kept !== null) {
          track("audio_export", { format: settings.format })
        }
        return kept
      })()
      return {
        done,
        cancel: () => {
          cancelled = true
          job?.cancel()
        },
      }
    },
    [
      sequencerStore,
      fileService,
      soundFonts,
      audioExportSettings,
      audioRenderer,
      midiDeviceStore,
      playbackSettings,
    ],
  )
}

// Waits for the page to be drawn — so a loading indicator shows before
// work that holds the page up — but no longer than a moment, since a tab in
// the background draws nothing.
const nextPaint = () =>
  new Promise<void>((resolve) => {
    let done = false
    const go = () => {
      if (!done) {
        done = true
        resolve()
      }
    }
    requestAnimationFrame(() => setTimeout(go, 0))
    setTimeout(go, 50)
  })

/**
 * Picks a MIDI file and reads it, ready for the import dialog; nothing is
 * changed until that dialog imports it. Given one of the recent MIDI files,
 * it reads that again instead of asking. `onLoading` hears the file's name
 * once it is picked, before it is read, so the wait can be shown. Picking a
 * file stops playback, so the sequence isn't left running under the import.
 * A file that can't be read says why; one that can goes to the top of the
 * recent MIDI files.
 */
export function useMidiFileLoader() {
  const { fileService, player, recentFiles, createMidiImportSession } =
    useStores()
  const generation = useRef(0)
  const session = useRef<MidiImportSession | null>(null)
  const cancel = useCallback(() => {
    generation.current++
    session.current?.dispose()
    session.current = null
  }, [])
  useEffect(() => cancel, [cancel])
  const load = useCallback(
    async (onLoading: (name: string) => void, recent?: RecentFile) => {
      cancel()
      const revision = generation.current
      const picked: PickedFile | null =
        recent === undefined
          ? await attempt("open the MIDI file", () =>
              fileService.pickFile(MIDI_FILE),
            )
          : await attemptRecent(recentFiles, "midi", recent, async () => ({
              file: await fileService.reread(recent.handle),
              handle: recent.handle,
            }))
      if (picked === null || revision !== generation.current) {
        return null
      }
      const { file, handle } = picked
      player.stop()
      onLoading(file.name)
      await nextPaint()
      const bytes = await attempt(
        "read the MIDI file",
        async () => new Uint8Array(await file.arrayBuffer()),
      )
      if (bytes === null || revision !== generation.current) return null
      const opened = createMidiImportSession()
      session.current = opened
      let prepared: Awaited<ReturnType<MidiImportSession["open"]>>
      try {
        prepared = await opened.open(bytes)
      } catch (error) {
        opened.dispose()
        if (
          revision === generation.current &&
          !(error instanceof MidiImportCancelled)
        )
          alertFailure(formatInPage("sequencer-failed-read-midi-file"), error)
        return null
      }
      if (revision !== generation.current) {
        opened.dispose()
        return null
      }
      if (handle !== null) {
        void recentFiles.add("midi", { name: file.name, handle })
      }
      return { name: file.name, prepared, session: opened }
    },
    [fileService, player, recentFiles, createMidiImportSession, cancel],
  )
  return { load, cancel }
}
