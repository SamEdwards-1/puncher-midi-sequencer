import {
  ModulationTarget,
  PACE_LABELS,
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
  RhythmPresetGroup,
  VoiceIndex,
} from "@midiseq/core"
import CheckIcon from "mdi-react/CheckIcon"
import DeleteOutlineIcon from "mdi-react/DeleteOutlineIcon"
import {
  FC,
  KeyboardEvent,
  RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { ModulationButton } from "../Modulation/ModulationButton"
import { cn } from "../ui/cn"
import { PaceIcon } from "../ui/PaceIcon"
import { RhythmDots } from "../ui/PassDots"
import { useCustomPresets } from "./PresetsControls"
import {
  presetGroupName,
  presetSectionName,
  ShownPreset,
  shownBuiltIn,
  shownCustom,
} from "./presets"

// the list is never taller than this; the panel may squeeze it shorter
export const PRESET_LIST_HEIGHT = 384

// how long a pause ends what has been typed to find a preset by
const TYPEAHEAD_MS = 700

// The built-in presets in the order the list has them: section by section,
// group by group, and the column each is in, 0 for Percussion and 1 for
// Melody.
const BUILT_IN = RHYTHM_PRESET_SECTIONS.flatMap((section, column) =>
  section.groups.flatMap((group) =>
    RHYTHM_PRESETS.filter((preset) => preset.group === group).map((preset) => ({
      preset,
      column,
    })),
  ),
)

// The patch's custom presets are a group of their own, Custom, at the foot
// of the last section, Melody, under Phrases (#257).
const CUSTOM_COLUMN = RHYTHM_PRESET_SECTIONS.length - 1

interface Entry {
  preset: ShownPreset
  column: number
  group: RhythmPresetGroup | "custom"
}

// where a row's actions go, over the slot it keeps for them
interface Place {
  top: number
  left: number
  width: number
  height: number
}

/**
 * The named rhythms, in the Presets panel above its other controls: under
 * Percussion and Melody, side by side where the panel has room and one over
 * the other where it hasn't, each under its group; the patch's own, saved
 * from a voice, last, under Custom. A preset is its name, its dots drawn as
 * PassDots draws passes, and its pace with its note and any rule. The
 * rhythm the dots are (`selected`) has a check.
 *
 * One listbox, the field keeping the focus and naming the lit option: Up
 * and Down move through the presets in order, Left and Right across to the
 * same place in the other section, Home and End to the first and last, a
 * letter to the next whose name starts so; Enter or Space chooses. The
 * preset pointed at, or lit by a key, is looked at (`onPreview`) until the
 * pointer leaves, the focus does, or Escape, which only then closes the
 * panel; choosing one (`onChoose`) ends the look.
 *
 * Each row's actions — the gear that opens the voice's Preset modulation,
 * as Preset's own gear did (the same for every row: it is the field's), and
 * on a custom preset the button that deletes it — show at the row pointed
 * at or lit, and stay while the gear's popover is open. Guard: they sit
 * over a slot each option keeps empty, in a layer after the listbox, never
 * inside an option — a button can't be in a listbox's options (its
 * children are presentational) or among them (axe's required children), so
 * they are measured into place instead. The gear is one button, moving to
 * the row; Tab reaches it, and the lit row's delete, after the list. Where
 * nothing hovers, the gear stays at the lit or checked row and every custom
 * row shows its delete.
 */
export const PresetList: FC<{
  /** the voice whose Preset the gear modulates */
  voiceIndex: VoiceIndex
  /** the id of the preset the dots are */
  selected: string | undefined
  /** `selected` is a playing step's, as its envelope drives the voice's
   * Preset: its check is in the envelopes' colour */
  live?: boolean
  labelledBy: string
  listRef?: RefObject<HTMLDivElement | null>
  /** in a phone's sheet: as tall as it is, the sheet scrolling it, each
   * preset at least 44 px tall with its dots under its name */
  sheet?: boolean
  onPreview: (id: string | null) => void
  onChoose: (id: string) => void
}> = ({
  voiceIndex,
  selected,
  live = false,
  labelledBy,
  listRef,
  sheet = false,
  onPreview,
  onChoose,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const editor = usePatchEditor()
  const custom = useCustomPresets()
  const order = useMemo<Entry[]>(
    () => [
      ...BUILT_IN.map(({ preset, column }) => ({
        preset: shownBuiltIn(localized, preset),
        column,
        group: preset.group,
      })),
      ...custom.map((preset) => ({
        preset: shownCustom(preset),
        column: CUSTOM_COLUMN,
        group: "custom" as const,
      })),
    ],
    [localized, custom],
  )
  const columns = useMemo(
    () =>
      RHYTHM_PRESET_SECTIONS.map((_, column) =>
        order.flatMap((entry, index) =>
          entry.column === column ? [index] : [],
        ),
      ),
    [order],
  )

  const base = useId()
  const optionId = (index: number) => `${base}-${order[index].preset.id}`
  const selectedAt = order.findIndex((entry) => entry.preset.id === selected)
  // the lit option, -1 before the list has had the focus or the pointer
  const [activeAt, setActive] = useState(-1)
  // a custom preset deleted can leave it past the end
  const active = Math.min(activeAt, order.length - 1)
  // whether the lit option is being looked at, and so shown on the card
  const [looking, setLooking] = useState(false)
  const [focused, setFocused] = useState(false)
  const typed = useRef({ text: "", at: 0 })

  const looked = looking && active >= 0 ? order[active].preset.id : null
  const preview = useRef(onPreview)
  preview.current = onPreview
  useEffect(() => preview.current(looked), [looked])

  // the lit option stays in sight as the keys move it
  const own = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focused && active >= 0) {
      own.current
        ?.querySelector(`[id="${optionId(active)}"]`)
        ?.scrollIntoView?.({ block: "nearest" })
    }
  })

  // The row the actions are at, which stays put while the gear's popover is
  // open or the keyboard is in them; and whether they show.
  const [pointerIn, setPointerIn] = useState(false)
  const [inActions, setInActions] = useState(false)
  const [pinned, setPinned] = useState(false)
  const held = pinned || inActions
  const anchor = order[active >= 0 ? active : Math.max(0, selectedAt)]?.preset
  const actionsShown = pointerIn || focused || held

  const look = (index: number) => {
    if (held) return
    setActive(Math.max(0, Math.min(order.length - 1, index)))
    setLooking(true)
  }
  const choose = (index: number) => {
    setActive(index)
    setLooking(false)
    onChoose(order[index].preset.id)
  }

  // the place `from` is at in its column, in the other column
  const across = (from: number, column: number) => {
    const here = columns[order[from].column]
    const there = columns[column]
    return there[Math.min(here.indexOf(from), there.length - 1)]
  }

  // the next preset whose name starts with what has been typed, from the
  // lit one on (after it, for a first letter, so one letter steps along)
  const find = (key: string) => {
    const now = Date.now()
    const text =
      (now - typed.current.at < TYPEAHEAD_MS ? typed.current.text : "") +
      key.toLocaleLowerCase()
    typed.current = { text, at: now }
    const from = Math.max(0, active) + (text.length === 1 ? 1 : 0)
    for (let step = 0; step < order.length; step++) {
      const index = (from + step) % order.length
      if (order[index].preset.name.toLocaleLowerCase().startsWith(text)) {
        return index
      }
    }
    return undefined
  }

  // === KEYS ===

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    const at = Math.max(0, active)
    let to: number | undefined
    switch (event.key) {
      case "ArrowDown":
        to = active < 0 ? at : at + 1
        break
      case "ArrowUp":
        to = at - 1
        break
      case "ArrowLeft":
        to = across(at, 0)
        break
      case "ArrowRight":
        to = across(at, columns.length - 1)
        break
      case "Home":
        to = 0
        break
      case "End":
        to = order.length - 1
        break
      case "Enter":
      case " ":
        if (active >= 0) {
          event.preventDefault()
          choose(active)
        }
        return
      case "Escape":
        // a look ends first; with none, Escape is the panel's to close it
        if (looking) {
          event.preventDefault()
          setLooking(false)
        }
        return
      default:
        if (event.key.length === 1 && event.key !== " ") {
          to = find(event.key)
          if (to === undefined) return
        } else {
          return
        }
    }
    event.preventDefault()
    look(to)
  }

  // === ROW ACTIONS ===

  // A custom preset deleted, which undo brings back: said, and the focus
  // back on the list, its button gone with its row.
  const [said, setSaid] = useState("")
  const remove = (preset: ShownPreset) => {
    editor.deleteCustomPreset(preset.id)
    setSaid(format("sequencer-preset-deleted", { name: preset.name }))
    setActive(-1)
    setLooking(false)
    setInActions(false)
    own.current?.focus({ preventScroll: true })
  }

  // The actions measured onto their rows' slots, after every render (a
  // look, a preset saved or deleted) and as the list's width changes.
  const frame = useRef<HTMLDivElement | null>(null)
  const [places, setPlaces] = useState<Record<string, Place>>({})
  const placed = [
    ...new Set([
      ...(anchor === undefined ? [] : [anchor.id]),
      ...custom.map((preset) => preset.id),
    ]),
  ]
  const measure = useRef(() => {})
  measure.current = () => {
    const box = frame.current
    if (box === null) return
    const edges = box.getBoundingClientRect()
    const next: Record<string, Place> = {}
    for (const id of placed) {
      const slot = box.querySelector(`[data-preset-slot="${id}"]`)
      if (slot === null) continue
      const at = slot.getBoundingClientRect()
      next[id] = {
        top: Math.round(at.top - edges.top + box.scrollTop),
        left: Math.round(at.left - edges.left + box.scrollLeft),
        width: Math.round(at.width),
        height: Math.round(at.height),
      }
    }
    if (JSON.stringify(next) !== JSON.stringify(places)) setPlaces(next)
  }
  useLayoutEffect(() => measure.current())
  useEffect(() => {
    const box = frame.current
    if (box === null || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => measure.current())
    observer.observe(box)
    if (own.current) observer.observe(own.current)
    return () => observer.disconnect()
  }, [])

  const gear: ModulationTarget = {
    kind: "voice",
    voice: voiceIndex,
    setting: "preset",
  }

  // === RENDER ===

  return (
    <div
      ref={(element) => {
        frame.current = element
        if (listRef) listRef.current = element
      }}
      data-presets-scroller
      style={sheet ? undefined : { maxHeight: PRESET_LIST_HEIGHT }}
      className="relative -mx-strip min-h-0 shrink overflow-y-auto px-strip has-[[role=listbox]:focus-visible]:shadow-[inset_0_0_0_2px_var(--midiseq-theme)]"
      onMouseEnter={() => setPointerIn(true)}
      onMouseLeave={() => setPointerIn(false)}
    >
      <div
        ref={own}
        role="listbox"
        tabIndex={0}
        aria-labelledby={labelledBy}
        aria-activedescendant={
          focused && active >= 0 ? optionId(active) : undefined
        }
        // always there, so not a popup the panel's Escape waits for
        // (useStripPanelDismiss)
        data-presets-list
        data-live={live}
        // a sheet's content, not a popup in it for Escape to close first
        data-sheet-list={sheet ? "" : undefined}
        className="flex flex-wrap content-start gap-x-6 gap-y-2 outline-none"
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true)
          if (active < 0) setActive(Math.max(0, selectedAt))
        }}
        onBlur={() => {
          setFocused(false)
          setLooking(false)
        }}
        // an option is looked at only while the pointer is on it
        onMouseLeave={() => setLooking(false)}
      >
        {RHYTHM_PRESET_SECTIONS.map((section, column) => {
          const sectionId = `${base}-${section.id}`
          const groups: Entry["group"][] = [
            ...section.groups,
            ...(column === CUSTOM_COLUMN && custom.length > 0
              ? ["custom" as const]
              : []),
          ]
          return (
            <div
              key={section.id}
              data-preset-section={section.id}
              className={cn(
                "grid min-w-0 flex-auto content-start items-center gap-x-[0.4rem]",
                // in a sheet a phone's width has no room for the dots beside
                // the name: they go under it
                sheet
                  ? "grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                  : "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]",
              )}
            >
              <span
                id={sectionId}
                aria-hidden="true"
                className="col-span-full pt-[0.2rem] pb-[0.1rem] font-semibold text-micro uppercase tracking-[0.08em] text-fg-secondary"
              >
                {presetSectionName(localized, section.id)}
              </span>
              {groups.map((group) => {
                const groupId = `${base}-${group}`
                return (
                  // biome-ignore lint/a11y/useSemanticElements: a listbox's options are grouped by role, not by a fieldset
                  <div
                    key={group}
                    role="group"
                    aria-labelledby={`${sectionId} ${groupId}`}
                    className="col-span-full grid grid-cols-subgrid"
                  >
                    <span
                      id={groupId}
                      aria-hidden="true"
                      data-preset-group={group}
                      className="col-span-full pt-[0.3rem] pb-[0.1rem] text-tiny text-fg-tertiary"
                    >
                      {group === "custom"
                        ? localized["sequencer-preset-group-custom"]
                        : presetGroupName(localized, group)}
                    </span>
                    {order.map((entry, index) => {
                      if (entry.column !== column || entry.group !== group) {
                        return null
                      }
                      const { preset } = entry
                      const current = index === selectedAt
                      const lit = index === active && (looking || focused)
                      return (
                        // biome-ignore lint/a11y/useFocusableInteractive: the list keeps the focus, and names the lit option as its active descendant
                        <div
                          key={preset.id}
                          id={optionId(index)}
                          role="option"
                          aria-selected={current}
                          data-preset={preset.id}
                          data-custom={preset.custom || undefined}
                          className={cn(
                            "col-span-full grid cursor-pointer grid-cols-subgrid items-center rounded-sm py-[0.2rem] pl-[0.3rem] text-body",
                            sheet && "min-h-11 py-[0.4rem]",
                            lit ? "bg-theme text-on-surface" : "text-fg",
                          )}
                          onMouseMove={() => {
                            if (index !== active || !looking) look(index)
                          }}
                          onClick={() => choose(index)}
                        >
                          <CheckIcon
                            size={14}
                            aria-hidden="true"
                            className={cn(
                              !current && "invisible",
                              live && !lit && "text-envelope",
                            )}
                          />
                          <span data-preset-name className="min-w-0 truncate">
                            {preset.name}
                          </span>
                          <span
                            className={cn(
                              "flex items-center",
                              sheet
                                ? "col-start-2 row-start-2 pt-[0.3rem]"
                                : "pl-2",
                            )}
                          >
                            <RhythmDots dots={preset.dots} />
                          </span>
                          <span
                            data-preset-pace
                            className={cn(
                              "flex items-center justify-end gap-[0.3rem] whitespace-nowrap pl-3",
                              sheet && "col-start-3 row-start-1",
                              !lit && "text-fg-secondary",
                            )}
                          >
                            <PaceIcon pace={preset.pace} />
                            {PACE_LABELS[preset.pace]}
                            {preset.rule && (
                              <>
                                {" "}
                                · {localized[`sequencer-rule-${preset.rule}`]}
                              </>
                            )}
                          </span>
                          {/* kept empty, for the row's actions over it */}
                          <span
                            aria-hidden="true"
                            data-preset-slot={preset.id}
                            className={cn(
                              "self-stretch",
                              sheet
                                ? "col-start-4 row-span-2 row-start-1 w-[5.5rem]"
                                : "w-[3.25rem]",
                            )}
                          />
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      {/* the rows' actions, over their slots (see above) */}
      <div
        data-preset-actions
        onFocus={() => setInActions(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setInActions(false)
          }
        }}
      >
        {placed.map((id) => {
          const entry = order.find((each) => each.preset.id === id)
          if (entry === undefined) return null
          const { preset } = entry
          const isAnchor = id === anchor?.id
          // over a lit row, in the row's own text colour
          const onLit =
            active >= 0 &&
            order[active].preset.id === id &&
            (looking || focused)
          const place = places[id] ?? { top: 0, left: 0, width: 0, height: 0 }
          return (
            <div
              key={id}
              data-preset-actions-of={id}
              className={cn(
                "absolute z-[1] flex items-center justify-end gap-[2px] pr-1",
                onLit && "[&_button]:text-on-surface",
                isAnchor
                  ? cn(
                      !actionsShown && "pointer-events-none opacity-0",
                      "[@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
                    )
                  : // another custom row: only where nothing hovers
                    "[@media(hover:hover)]:hidden",
              )}
              style={place}
            >
              {isAnchor && (
                <ModulationButton
                  target={gear}
                  always
                  big={sheet}
                  onOpenChange={setPinned}
                />
              )}
              {preset.custom && (
                <button
                  type="button"
                  aria-label={format("sequencer-preset-delete", {
                    name: preset.name,
                  })}
                  title={format("sequencer-preset-delete", {
                    name: preset.name,
                  })}
                  data-preset-delete={id}
                  className={cn(
                    "flex flex-none items-center justify-center rounded-control text-fg-tertiary hover:bg-highlight hover:text-fg focus-visible:outline-1 focus-visible:outline-theme",
                    sheet ? "h-11 w-11" : "h-6 w-6",
                  )}
                  onClick={() => remove(preset)}
                >
                  <DeleteOutlineIcon
                    size={sheet ? 20 : 16}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  )
}
