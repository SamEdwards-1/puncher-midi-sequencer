import {
  ALL_CCS,
  ALL_CHANNELS,
  CC_NAMES,
  DRUM_CHANNEL,
  ENVELOPE_RESOLUTION,
  MAX_NOTE_NUMBER,
  MAX_STEPS,
  MIDIFilterJSON,
  MIN_NOTE_NUMBER,
  MidiFileCC,
  MidiImportOptions,
  MidiSource,
  NOTES_PER_STEP,
  noteNumberToName,
  ScaleJSON,
  sourceKey,
  stepCount,
} from "@midiseq/core"
import {
  CSSProperties,
  FC,
  memo,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { useImportSettings } from "../../hooks/useImportSettings"
import { usePatch } from "../../hooks/usePatch"
import { useStores } from "../../hooks/useStores"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import {
  MidiImportCancelled,
  MidiImportSession,
} from "../../services/MidiImportSession"
import type {
  ImportAnalysis,
  MidiImportPreview,
} from "../../services/midiImportProtocol"
import { IMPORT_SNAPS, ImportSnap } from "../../stores/ImportSettingsStore"
import { FitButtons, ScaleGuesses, ScaleSelects } from "../Scale/ScalePicker"
import { MIDIFilterFields } from "../Settings/MIDIFilterSettings"
import { Accordion } from "../ui/Accordion"
import { Button } from "../ui/Button"
import { Checkbox } from "../ui/Checkbox"
import { Dialog } from "../ui/Dialog"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"
import {
  ImportRange,
  MidiPreview,
  NoteRange,
  PREVIEW_HEIGHT,
  sourceColour,
} from "./MidiPreview"

const ccKey = ({ cc, channel }: { cc: number; channel: number }) =>
  `${channel}:${cc}`

// The roll's height: all of its usual height on most screens, less on a
// short one so the options under it keep room to scroll, and more on a tall
// one, where the dialog's 80vh leaves room to spare. Below 900px the
// dialog's options are already tight (80vh of a 768px laptop leaves them
// about 150px), so the roll only grows past that.
const GROW_FROM = 900
const rollHeightFor = (viewport: number) =>
  Math.round(
    Math.min(
      2 * PREVIEW_HEIGHT,
      Math.max(120, Math.min(PREVIEW_HEIGHT, viewport * 0.28)) +
        Math.max(0, (viewport - GROW_FROM) / 2),
    ),
  )

const useRollHeight = () => {
  const [height, setHeight] = useState(() => rollHeightFor(window.innerHeight))
  useEffect(() => {
    const measure = () => setHeight(rollHeightFor(window.innerHeight))
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])
  return height
}

const toggled = <T,>(set: Set<T>, key: T, on: boolean) => {
  const next = new Set(set)
  if (on) {
    next.add(key)
  } else {
    next.delete(key)
  }
  return next
}

// Whether a filter lets everything through, as a fresh one does.
const letsAllThrough = (filter: MIDIFilterJSON) =>
  filter.channels.length === ALL_CHANNELS.length &&
  filter.ccs.length === ALL_CCS.length &&
  filter.noteLow === MIN_NOTE_NUMBER &&
  filter.noteHigh === MAX_NOTE_NUMBER &&
  filter.transpose === 0

// A labelled area of the dialog, with room for a control beside its label.
const Section: FC<{
  label: string
  aside?: ReactNode
  children: ReactNode
}> = ({ label, aside, children }) => (
  <section className="flex min-w-0 flex-col gap-1">
    <div className="flex items-center justify-between gap-3">
      <h3 className="m-0 text-small font-normal text-fg-secondary">{label}</h3>
      {aside}
    </div>
    {children}
  </section>
)

// A bar of the import's stretch as its stepper shows it: whole, or to two
// places where a beat snap leaves it part way through, as the handles say.
const barNumber = (bar: number) => String(Math.round(bar * 100) / 100)
const parseBar = (text: string) => {
  const bar = Number.parseFloat(text)
  return Number.isFinite(bar) ? bar : null
}

const trackViewport = "max-h-44 sm:max-h-[max(11rem,22dvh)] overflow-y-auto"
const rowRem = 3.25
const overscan = 4

// Keep the ends and the focused checkbox's neighbours mounted so native
// Tab and Shift+Tab work even after scrolling the focus out of view.
const WindowedTracks: FC<{
  count: number
  render: (index: number) => ReactNode
}> = ({ count, render }) => {
  const viewport = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState({ start: 0, end: 12 })
  const [focus, setFocus] = useState(0)
  const measure = useCallback(() => {
    const el = viewport.current
    if (!el?.scrollHeight) return
    const height = el.scrollHeight / count
    const start = Math.max(0, Math.floor(el.scrollTop / height) - overscan)
    const end = Math.min(
      count,
      Math.ceil((el.scrollTop + el.clientHeight) / height) + overscan,
    )
    setRange((old) =>
      old.start === start && old.end === end ? old : { start, end },
    )
  }, [count])

  useLayoutEffect(() => {
    const el = viewport.current
    if (!el) return
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure])

  const rows = new Set([0, count - 1, focus])
  if (focus > 0) rows.add(focus - 1)
  if (focus + 1 < count) rows.add(focus + 1)
  for (let i = range.start; i < range.end; i++) rows.add(i)

  return (
    <div ref={viewport} className={trackViewport} onScroll={measure}>
      <ol
        className="relative m-0 list-none p-0"
        style={{ height: `${count * rowRem}rem` }}
      >
        {[...rows]
          .sort((a, b) => a - b)
          .map((index) => (
            <li
              key={index}
              aria-posinset={index + 1}
              aria-setsize={count}
              className="absolute inset-x-0 [&_label]:grid [&_label]:grid-cols-[1rem_minmax(0,1fr)] [&_label]:gap-y-0 [&_.ds-checkbox]:row-span-2 [&_span[aria-hidden]]:truncate"
              style={{ top: `${index * rowRem}rem`, height: `${rowRem}rem` }}
              onFocus={() => setFocus(index)}
              onKeyDownCapture={(event) => {
                const next = {
                  Home: 0,
                  End: count - 1,
                  ArrowUp: index - 1,
                  ArrowDown: index + 1,
                }[event.key]
                if (next === undefined || next < 0 || next >= count) return
                event.preventDefault()
                viewport.current
                  ?.querySelector<HTMLInputElement>(
                    `[aria-posinset="${next + 1}"] input`,
                  )
                  ?.focus()
              }}
            >
              {render(index)}
            </li>
          ))}
      </ol>
    </div>
  )
}

// The file's parts to choose from. Kept apart, so dragging the range
// doesn't draw them again.
const Parts: FC<{
  sources: MidiSource[]
  chosen: Set<string>
  heard: (channel: number) => boolean
  onToggle: (key: string, on: boolean) => void
  onAll: (on: boolean) => void
}> = memo(({ sources, chosen, heard, onToggle, onAll }) => {
  const localized = useLocalization()
  const format = useFormat()
  const windowed = sources.length > 64
  const renderTrack = (index: number) => {
    const source = sources[index]
    const key = sourceKey(source)
    const name =
      source.name ||
      format("sequencer-import-track", { track: source.track + 1 })
    const label = `${name} · ${format("sequencer-channel-short", { channel: source.channel })}`
    const note = [
      format("sequencer-import-notes", { count: source.notes }),
      `${noteNumberToName(source.low)}–${noteNumberToName(source.high)}`,
      ...(source.channel === DRUM_CHANNEL
        ? [localized["sequencer-import-drums"]]
        : []),
      ...(heard(source.channel)
        ? []
        : [localized["sequencer-import-filtered"]]),
    ].join(" · ")
    return (
      <div
        key={key}
        title={windowed ? `${label} · ${note}` : undefined}
        className="[&_svg]:text-[var(--source)]"
        style={{ "--source": sourceColour(index) } as CSSProperties}
      >
        <Checkbox
          label={windowed ? <span className="truncate">{label}</span> : label}
          checked={chosen.has(key)}
          note={note}
          onChange={(on) => onToggle(key, on)}
        />
      </div>
    )
  }
  return (
    <Section
      label={localized["sequencer-import-parts"]}
      aside={
        sources.length > 0 && (
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              disabled={chosen.size === sources.length}
              onClick={() => onAll(true)}
            >
              <Localized name="sequencer-import-all-parts" />
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={chosen.size === 0}
              onClick={() => onAll(false)}
            >
              <Localized name="sequencer-import-no-parts" />
            </Button>
          </div>
        )
      }
    >
      {sources.length === 0 ? (
        <p className="m-0 py-[0.3rem] text-small text-fg-tertiary">
          <Localized name="sequencer-import-no-notes" />
        </p>
      ) : (
        <fieldset
          aria-label={localized["sequencer-import-parts"]}
          className={`m-0 min-w-0 border-0 p-0 ${windowed ? "" : trackViewport}`}
        >
          {windowed ? (
            <WindowedTracks count={sources.length} render={renderTrack} />
          ) : (
            sources.map((_, index) => renderTrack(index))
          )}
        </fieldset>
      )}
    </Section>
  )
})

// The file's controllers to choose from; those the filter keeps out can't
// be chosen.
const Controllers: FC<{
  ccs: MidiFileCC[]
  chosen: Set<string>
  allowed: (cc: MidiFileCC) => boolean
  onToggle: (key: string, on: boolean) => void
  onAll: (on: boolean) => void
}> = memo(({ ccs, chosen, allowed, onToggle, onAll }) => {
  const localized = useLocalization()
  const format = useFormat()
  const open = ccs.filter(allowed)
  const all = open.length > 0 && open.every((each) => chosen.has(ccKey(each)))
  const some = open.some((each) => chosen.has(ccKey(each)))
  return (
    <Section
      label={localized["sequencer-export-ccs"]}
      aside={
        open.length > 0 && (
          <Checkbox
            label={localized["sequencer-export-all-ccs"]}
            checked={all}
            mixed={!all && some}
            onChange={() => onAll(!all)}
          />
        )
      }
    >
      {ccs.length === 0 ? (
        <p className="m-0 py-[0.3rem] text-small text-fg-tertiary">
          <Localized name="sequencer-import-no-ccs" />
        </p>
      ) : (
        <fieldset
          aria-label={localized["sequencer-export-ccs"]}
          className="m-0 flex max-h-36 min-w-0 sm:max-h-[max(9rem,16dvh)] flex-col overflow-y-auto border-0 p-0"
        >
          {ccs.map((each) => (
            <Checkbox
              key={ccKey(each)}
              label={`CC ${each.cc} · ${format("sequencer-channel-short", { channel: each.channel })}`}
              checked={allowed(each) && chosen.has(ccKey(each))}
              disabled={!allowed(each)}
              note={[
                CC_NAMES[each.cc] === undefined ||
                CC_NAMES[each.cc] === "Undefined"
                  ? null
                  : CC_NAMES[each.cc],
                format("sequencer-import-changes", { count: each.changes }),
                allowed(each) ? null : localized["sequencer-import-filtered"],
              ]
                .filter((part) => part !== null)
                .join(" · ")}
              onChange={(on) => onToggle(ccKey(each), on)}
            />
          ))}
        </fieldset>
      )}
    </Section>
  )
})

// The filter the notes and controllers pass through, folded away until
// wanted, with what it does said beside its name.
const Filter: FC<{
  filter: MIDIFilterJSON
  open: boolean
  onOpen: (open: boolean) => void
  onChange: (changes: Partial<MIDIFilterJSON>) => void
}> = memo(({ filter, open, onOpen, onChange }) => {
  const localized = useLocalization()
  const format = useFormat()
  const channels =
    filter.channels.length === ALL_CHANNELS.length
      ? localized["sequencer-import-all-channels"]
      : filter.channels.length === 0
        ? localized["sequencer-import-no-channels"]
        : format("sequencer-channel-short", {
            channel: filter.channels.join(", "),
          })
  const notes =
    filter.noteLow === MIN_NOTE_NUMBER && filter.noteHigh === MAX_NOTE_NUMBER
      ? localized["sequencer-import-all-notes"]
      : `${noteNumberToName(filter.noteLow)}–${noteNumberToName(filter.noteHigh)}`
  const summary = [
    channels,
    notes,
    ...(filter.transpose === 0
      ? []
      : [`${filter.transpose > 0 ? "+" : ""}${filter.transpose}`]),
  ].join(" · ")
  return (
    <Accordion
      label={localized["sequencer-import-filter"]}
      summary={summary}
      open={open}
      onOpen={onOpen}
    >
      <p className="m-0 text-tiny text-fg-tertiary">
        <Localized name="sequencer-import-filter-hint" />
      </p>
      <MIDIFilterFields filter={filter} onChange={onChange} />
    </Accordion>
  )
})

/**
 * The choices a MIDI import makes, over a preview of the file. Which parts —
 * a track's notes on one channel — go in, merged, and which CCs, through a
 * filter like the MIDI input's; the stretch of the file, set on the
 * preview's ruler; how many notes a step takes, the step they start at and
 * how many steps the sequence has after;
 * whether they go round until the grid is full; and whether the file's
 * tempo comes too. It starts from the import settings and the input's
 * filter, and what it fills is shown as the choices change.
 */
export const ImportMidiDialog: FC<{
  name: string
  prepared: MidiImportPreview
  session: MidiImportSession
  onClose: () => void
}> = ({ name, prepared, session, onClose }) => {
  const patch = usePatch()
  const settings = useImportSettings()
  const { midiDeviceStore } = useStores()
  const { importMidi } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const { midi, sources, ccs } = prepared

  const beatsPerBar =
    midi.timeSignature === null
      ? 4
      : (midi.timeSignature[0] * 4) / midi.timeSignature[1]
  const [chosen, setChosen] = useState(
    () =>
      new Set(
        sources
          .filter(
            (source) =>
              !(settings.skipDrums && source.channel === DRUM_CHANNEL),
          )
          .map(sourceKey),
      ),
  )
  const [chosenCCs, setChosenCCs] = useState(
    () => new Set(settings.ccs ? ccs.map(ccKey) : []),
  )
  // the MIDI input's filter to start, changed here for this import only
  const [filter, setFilter] = useState<MIDIFilterJSON>(
    () => midiDeviceStore.filter,
  )
  const [filterOpen, setFilterOpen] = useState(() => !letsAllThrough(filter))
  const [optionsOpen, setOptionsOpen] = useState(true)
  const rollHeight = useRollHeight()
  const [notesPerStep, setNotesPerStep] = useState(patch.maxNotesPerStep)
  const [fromStep, setFromStep] = useState(0)
  // the grid's size after the import, the sequencer's own to start
  const [size, setSize] = useState(patch.size)
  const [loop, setLoop] = useState(settings.loop)
  const [fileTempo, setFileTempo] = useState(
    settings.fileTempo && midi.bpm !== null,
  )
  const [snapTo, setSnapTo] = useState<ImportSnap>(settings.snap)
  const [minVelocity, setMinVelocity] = useState(settings.minVelocity)
  // the sequencer's own scale to start; the import then sets it
  const [scale, setScale] = useState<ScaleJSON | null>(patch.scale)

  const snap =
    snapTo === "bar" ? beatsPerBar : snapTo === "beat" ? 1 : ENVELOPE_RESOLUTION
  // the whole file, out to the end of its last bar
  const totalBeats = Math.max(
    beatsPerBar,
    Math.ceil(midi.lengthBeats / beatsPerBar - 1e-9) * beatsPerBar,
  )
  const [range, setRange] = useState<ImportRange>({ start: 0, end: totalBeats })

  const heard = useCallback(
    (channel: number) => filter.channels.includes(channel),
    [filter],
  )
  const allowed = useCallback(
    (cc: MidiFileCC) =>
      filter.channels.includes(cc.channel) && filter.ccs.includes(cc.cc),
    [filter],
  )

  const selectedSources = useMemo(
    () => sources.filter((source) => chosen.has(sourceKey(source))),
    [sources, chosen],
  )
  const options: MidiImportOptions = useMemo(
    () => ({
      sources: selectedSources,
      ccs: ccs.filter((each) => chosenCCs.has(ccKey(each)) && allowed(each)),
      filter,
      start: range.start,
      end: range.end,
      fromStep,
      size,
      loop,
      notesPerStep,
      bpm: fileTempo ? midi.bpm : null,
      minVelocity,
      scale,
    }),
    [
      minVelocity,
      scale,
      selectedSources,
      ccs,
      chosenCCs,
      allowed,
      filter,
      range,
      fromStep,
      size,
      loop,
      notesPerStep,
      fileTempo,
      midi,
    ],
  )
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null)
  const [plannedFor, setPlannedFor] = useState<MidiImportOptions | null>(null)
  const [plannedPatch, setPlannedPatch] = useState<typeof patch | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const applyingRef = useRef(false)
  // Fieldset disabling covers native inputs, but SVG controls and an already
  // active drag still call these callbacks while the worker is applying.
  const changeRange = useCallback((next: ImportRange) => {
    if (!applyingRef.current) setRange(next)
  }, [])
  // One end of the stretch set from its stepper, as a bar counted from 1:
  // snapped as a handle's drag is, and kept a snap short of the other end.
  const setRangeEnd = (part: "start" | "end", bar: number) => {
    const beat = Math.round(((bar - 1) * beatsPerBar) / snap) * snap
    changeRange(
      part === "start"
        ? { ...range, start: Math.max(0, Math.min(beat, range.end - snap)) }
        : {
            ...range,
            end: Math.min(totalBeats, Math.max(beat, range.start + snap)),
          },
    )
  }
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    let current = true
    setError(null)
    session
      .plan(patch.size, options)
      .then((next) => {
        if (!current || next === null) return
        setAnalysis(next)
        setPlannedFor(options)
        setPlannedPatch(patch)
      })
      .catch((failure) => {
        if (current && !(failure instanceof MidiImportCancelled))
          setError(String(failure))
      })
    return () => {
      current = false
    }
  }, [session, patch, options])
  const pending = plannedFor !== options || plannedPatch !== patch
  const plan = analysis?.plan ?? {
    chunks: [],
    fates: new Int32Array(0),
    shifted: 0,
    firstStep: 0,
    filled: 0,
    placed: 0,
    cut: false,
  }
  const counts = analysis?.counts ?? {
    cut: 0,
    quiet: 0,
    offScale: 0,
    filtered: 0,
    dealt: 0,
  }
  const { cut, quiet, offScale } = counts
  const guesses = analysis?.guesses ?? []
  const dealt = plan.chunks.length
  const steps = stepCount(size)
  const canImport =
    !pending &&
    !applying &&
    error === null &&
    plan.filled > 0 &&
    (options.sources.length > 0 || options.ccs.length > 0)

  const toggleSource = useCallback(
    (key: string, on: boolean) => setChosen((set) => toggled(set, key, on)),
    [],
  )
  // every part, or none, drums and all
  const allSources = useCallback(
    (on: boolean) => setChosen(new Set(on ? sources.map(sourceKey) : [])),
    [sources],
  )
  const toggleCC = useCallback(
    (key: string, on: boolean) => setChosenCCs((set) => toggled(set, key, on)),
    [],
  )
  const allCCs = useCallback(
    (on: boolean) =>
      setChosenCCs(new Set(on ? ccs.filter(allowed).map(ccKey) : [])),
    [ccs, allowed],
  )
  const changeFilter = useCallback(
    (changes: Partial<MIDIFilterJSON>) =>
      setFilter((current) => ({ ...current, ...changes })),
    [],
  )
  // the filter's keys, set on the preview as well as in its fields
  const noteRange = useMemo(
    () => ({ low: filter.noteLow, high: filter.noteHigh }),
    [filter.noteLow, filter.noteHigh],
  )
  const changeNotes = useCallback(({ low, high }: NoteRange) => {
    if (!applyingRef.current)
      setFilter((current) => ({ ...current, noteLow: low, noteHigh: high }))
  }, [])
  const labels = useMemo(
    () => ({
      start: localized["sequencer-import-start"],
      end: localized["sequencer-import-end"],
      bar: (bar: string) => format("sequencer-import-bar", { bar }),
      preview: format("sequencer-import-preview", { name }),
      low: localized["sequencer-import-note-low"],
      high: localized["sequencer-import-note-high"],
    }),
    [localized, format, name],
  )

  // what the options come to, said beside them, and all there is to see of
  // them when folded away
  const chosenCount = options.sources.length
  const optionsSummary = [
    format("sequencer-import-tracks-chosen", {
      chosen: chosenCount,
      count: sources.length,
    }),
    ...(ccs.length === 0
      ? []
      : [format("sequencer-ccs-count", { count: options.ccs.length })]),
    format("sequencer-import-notes-a-step", { count: notesPerStep }),
    format("sequencer-import-from", { step: fromStep + 1 }),
    ...(size === patch.size
      ? []
      : [format("sequencer-steps-count", { count: size })]),
    ...(loop ? [localized["sequencer-import-looping"]] : []),
    ...(minVelocity > 1
      ? [`${localized["sequencer-import-min-velocity"]} ${minVelocity}`]
      : []),
    ...(options.bpm === null
      ? []
      : [format("sequencer-bpm-value", { bpm: Math.round(options.bpm) })]),
  ].join(" · ")

  const summary =
    plan.filled === 0
      ? localized["sequencer-import-nothing"]
      : [
          format("sequencer-import-fills", {
            first: plan.firstStep + 1,
            last: plan.firstStep + plan.filled,
            total: steps,
          }),
          ...(loop && dealt > 0 && plan.filled > dealt
            ? [
                format("sequencer-import-round", {
                  times: Math.round((plan.filled / dealt) * 10) / 10,
                }),
              ]
            : []),
          format("sequencer-import-dealt", {
            steps: dealt,
            notes: notesPerStep,
          }),
        ].join(" · ")

  return (
    <Dialog
      feature="midi_import"
      title={format("sequencer-import-midi", { name })}
      closeLabel={localized["sequencer-export-cancel"]}
      onClose={onClose}
      large
      footer={
        <>
          {/* Keep the live region mounted (#303). Planning toggles on every
              drag update, so use the existing button row to avoid moving the roll. */}
          <output
            data-import-status
            className="min-w-0 flex-1 self-center truncate text-small text-fg-secondary"
          >
            {pending || applying
              ? localized[
                  applying
                    ? "sequencer-import-applying"
                    : "sequencer-import-planning"
                ]
              : null}
          </output>
          <Button type="button" onClick={onClose}>
            <Localized name="sequencer-export-cancel" />
          </Button>
          <Button
            type="button"
            primary
            disabled={!canImport}
            onClick={async () => {
              applyingRef.current = true
              setApplying(true)
              setError(null)
              try {
                const applied = await importMidi(session, options)
                if (!mounted.current) return
                if (applied) onClose()
                else setError(localized["sequencer-import-patch-changed"])
              } catch (failure) {
                if (
                  mounted.current &&
                  !(failure instanceof MidiImportCancelled)
                )
                  setError(String(failure))
              } finally {
                applyingRef.current = false
                if (mounted.current) setApplying(false)
              }
            }}
          >
            <Localized name="sequencer-import-action" />
          </Button>
        </>
      }
    >
      {/* On a phone the scale and the preview's header wrap to so many
          lines that the options under them had 4 px to scroll in: there
          the whole body scrolls instead, the preview with it (1.4.10). */}
      <div className="-me-2 flex min-h-0 min-w-0 flex-1 flex-col gap-3 pe-2 text-body text-fg-secondary max-sm:overflow-y-auto sm:me-0 sm:pe-0">
        {error !== null && <p role="alert">{error}</p>}
        <fieldset disabled={applying} className="contents">
          {/* the scale the notes are fitted to, found from them or chosen */}
          <section
            data-import-scale
            aria-label={localized["sequencer-scale"]}
            className="flex flex-none flex-col gap-1 text-small"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <Localized name="sequencer-scale" />
              </span>
              <div className="w-60 min-w-0">
                <ScaleSelects scale={scale} onScale={setScale} />
              </div>
              <span>
                <Localized name="sequencer-scale-fit" />
              </span>
              <FitButtons scale={scale} onScale={setScale} />
              {scale !== null && (
                <span className="text-fg-tertiary" data-scale-summary>
                  {`${format("sequencer-scale-moved", { count: plan.shifted })} · ${format("sequencer-scale-left-out", { count: offScale })}`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <Localized name="sequencer-scale-detected" />
              </span>
              {/* the hint as a guess takes the keyboard's focus, not only
                  a label's title the mouse alone can find (3.3.2) */}
              <Tooltip content={localized["sequencer-import-scale-hint"]}>
                <div className="min-w-0">
                  <ScaleGuesses
                    guesses={guesses}
                    scale={scale}
                    onScale={setScale}
                  />
                </div>
              </Tooltip>
            </div>
          </section>

          {/* the preview stays in view; the options under it scroll */}
          <div className="flex flex-none flex-col gap-1" data-import-preview>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small">
              <span
                data-import-summary
                className={plan.cut ? "text-yellow" : ""}
              >
                {summary}
                {plan.cut &&
                  ` · ${format("sequencer-import-dont-fit", { count: cut })}`}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                {/* the stretch's ends without dragging its handles (WCAG
                    2.5.7), in bars as the handles name them */}
                {(["start", "end"] as const).map((part) => (
                  <div key={part} className="flex items-center gap-2">
                    <span>{localized[`sequencer-import-${part}-bar`]}</span>
                    <div className="w-24">
                      <Stepper
                        label={localized[`sequencer-import-${part}-bar`]}
                        value={range[part] / beatsPerBar + 1}
                        min={1}
                        max={totalBeats / beatsPerBar + 1}
                        format={barNumber}
                        parse={parseBar}
                        onChange={(bar) => setRangeEnd(part, bar)}
                      />
                    </div>
                  </div>
                ))}
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the select is inside */}
                <label className="flex items-center gap-2">
                  <Localized name="sequencer-import-snap" />
                  <Select
                    value={snapTo}
                    onChange={(event) =>
                      setSnapTo(event.target.value as ImportSnap)
                    }
                  >
                    {IMPORT_SNAPS.map((each) => (
                      <option key={each} value={each}>
                        {localized[`sequencer-import-snap-${each}`]}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </div>
            <MidiPreview
              prepared={prepared}
              plan={plan}
              counts={counts}
              chosen={chosen}
              range={range}
              onRange={changeRange}
              totalBeats={totalBeats}
              beatsPerBar={beatsPerBar}
              snap={snap}
              notes={noteRange}
              onNotes={changeNotes}
              labels={labels}
              height={rollHeight}
            />
          </div>

          <div
            data-import-options
            className="flex min-h-0 flex-1 flex-col pb-1 max-sm:flex-none sm:-me-2 sm:overflow-y-auto sm:pe-2"
          >
            <Accordion
              label={localized["sequencer-import-options"]}
              summary={optionsSummary}
              open={optionsOpen}
              onOpen={setOptionsOpen}
            >
              {/* side by side, or one above the other on a narrow screen */}
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                  <Parts
                    sources={sources}
                    chosen={chosen}
                    heard={heard}
                    onToggle={toggleSource}
                    onAll={allSources}
                  />
                  <Controllers
                    ccs={ccs}
                    chosen={chosenCCs}
                    allowed={allowed}
                    onToggle={toggleCC}
                    onAll={allCCs}
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                  <Section label={localized["sequencer-import-steps"]}>
                    <div className="grid grid-cols-[6rem_1fr] items-center gap-3 text-small">
                      <span>
                        <Localized name="sequencer-import-notes-per-step" />
                      </span>
                      <Stepper
                        label={localized["sequencer-import-notes-per-step"]}
                        value={notesPerStep}
                        min={1}
                        max={NOTES_PER_STEP}
                        onChange={setNotesPerStep}
                      />
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] items-center gap-3 text-small">
                      <span>
                        <Localized name="sequencer-size" />
                      </span>
                      <div className="flex items-center gap-2">
                        <Stepper
                          label={localized["sequencer-size"]}
                          value={size}
                          min={1}
                          max={MAX_STEPS}
                          onChange={(value) => {
                            setSize(value)
                            setFromStep((from) => Math.min(from, value - 1))
                          }}
                        />
                        <Tooltip
                          content={localized["sequencer-import-size-fit-hint"]}
                        >
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              dealt === 0 ||
                              size === Math.min(MAX_STEPS, fromStep + dealt)
                            }
                            onClick={() =>
                              setSize(Math.min(MAX_STEPS, fromStep + dealt))
                            }
                          >
                            <Localized name="sequencer-import-size-fit" />
                          </Button>
                        </Tooltip>
                      </div>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] items-center gap-3 text-small">
                      <span>
                        <Localized name="sequencer-import-from-step" />
                      </span>
                      <Stepper
                        label={localized["sequencer-import-from-step"]}
                        value={fromStep + 1}
                        min={1}
                        max={steps}
                        onChange={(value) => setFromStep(value - 1)}
                      />
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] items-center gap-3 text-small">
                      <span>
                        <Localized name="sequencer-import-min-velocity" />
                      </span>
                      <Stepper
                        label={localized["sequencer-import-min-velocity"]}
                        value={minVelocity}
                        min={1}
                        max={127}
                        onChange={setMinVelocity}
                      />
                    </div>
                    <p
                      className="m-0 ps-[calc(6rem+0.75rem)] text-small text-fg-tertiary"
                      data-quiet-count
                    >
                      {minVelocity > 1
                        ? format("sequencer-import-quiet", { count: quiet })
                        : localized["sequencer-import-min-velocity-note"]}
                    </p>
                  </Section>
                  <Checkbox
                    label={localized["sequencer-import-loop"]}
                    checked={loop}
                    onChange={setLoop}
                  />
                  <Checkbox
                    label={localized["sequencer-import-tempo"]}
                    checked={fileTempo}
                    disabled={midi.bpm === null}
                    note={
                      midi.bpm === null
                        ? localized["sequencer-import-no-tempo"]
                        : format("sequencer-bpm-value", {
                            bpm: Math.round(midi.bpm),
                          })
                    }
                    onChange={setFileTempo}
                  />
                  <p className="m-0 text-small text-fg-tertiary">
                    <Localized name="sequencer-import-hint" />
                  </p>
                </div>
              </div>
            </Accordion>

            <Filter
              filter={filter}
              open={filterOpen}
              onOpen={setFilterOpen}
              onChange={changeFilter}
            />
          </div>
        </fieldset>
      </div>
    </Dialog>
  )
}
