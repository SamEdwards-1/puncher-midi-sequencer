import {
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
  RhythmPreset,
} from "@midiseq/core"
import {
  FC,
  KeyboardEvent,
  RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { cn } from "../ui/cn"
import { CheckIcon } from "../ui/mdi"
import { PaceIcon, paceLabel } from "../ui/PaceIcon"
import { RhythmDots } from "../ui/PassDots"
import { presetGroupName, presetName, presetSectionName } from "./presets"

// the list is never taller than this; the panel may squeeze it shorter
export const PRESET_LIST_HEIGHT = 384

// how long a pause ends what has been typed to find a preset by
const TYPEAHEAD_MS = 700

// The presets in the order the list has them: section by section, group by
// group, and the column each is in, 0 for Percussion and 1 for Melody.
const ORDER: readonly { preset: RhythmPreset; column: number }[] =
  RHYTHM_PRESET_SECTIONS.flatMap((section, column) =>
    section.groups.flatMap((group) =>
      RHYTHM_PRESETS.filter((preset) => preset.group === group).map(
        (preset) => ({ preset, column }),
      ),
    ),
  )
const COLUMNS = RHYTHM_PRESET_SECTIONS.map((_, column) =>
  ORDER.flatMap((entry, index) => (entry.column === column ? [index] : [])),
)

/**
 * The named rhythms, in the Presets panel above its other controls: under
 * Percussion and Melody, side by side where the panel has room and one over
 * the other where it hasn't, each under its group. A preset is its name,
 * its dots drawn as PassDots draws passes, and its pace with its note and
 * any rule. The rhythm the dots are (`selected`) has a check.
 *
 * One listbox, the field keeping the focus and naming the lit option: Up
 * and Down move through the presets in order, Left and Right across to the
 * same place in the other section, Home and End to the first and last, a
 * letter to the next whose name starts so; Enter or Space chooses. The
 * preset pointed at, or lit by a key, is looked at (`onPreview`) until the
 * pointer leaves, the focus does, or Escape, which only then closes the
 * panel; choosing one (`onChoose`) ends the look.
 */
export const PresetList: FC<{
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
  const base = useId()
  const optionId = (index: number) => `${base}-${ORDER[index].preset.id}`
  const selectedAt = ORDER.findIndex((entry) => entry.preset.id === selected)
  // the lit option, -1 before the list has had the focus or the pointer
  const [active, setActive] = useState(-1)
  // whether the lit option is being looked at, and so shown on the card
  const [looking, setLooking] = useState(false)
  const [focused, setFocused] = useState(false)
  const typed = useRef({ text: "", at: 0 })

  const looked = looking && active >= 0 ? ORDER[active].preset.id : null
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

  const look = (index: number) => {
    setActive(Math.max(0, Math.min(ORDER.length - 1, index)))
    setLooking(true)
  }
  const choose = (index: number) => {
    setActive(index)
    setLooking(false)
    onChoose(ORDER[index].preset.id)
  }

  // the place `from` is at in its column, in the other column
  const across = (from: number, column: number) => {
    const here = COLUMNS[ORDER[from].column]
    const there = COLUMNS[column]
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
    for (let step = 0; step < ORDER.length; step++) {
      const index = (from + step) % ORDER.length
      if (
        presetName(localized, ORDER[index].preset)
          .toLocaleLowerCase()
          .startsWith(text)
      ) {
        return index
      }
    }
    return undefined
  }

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
        to = across(at, COLUMNS.length - 1)
        break
      case "Home":
        to = 0
        break
      case "End":
        to = ORDER.length - 1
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

  return (
    <div
      ref={(element) => {
        own.current = element
        if (listRef) listRef.current = element
      }}
      role="listbox"
      tabIndex={0}
      aria-labelledby={labelledBy}
      aria-activedescendant={
        focused && active >= 0 ? optionId(active) : undefined
      }
      data-presets-list
      data-live={live}
      // a sheet's content, not a popup in it for Escape to close first
      data-sheet-list={sheet ? "" : undefined}
      style={sheet ? undefined : { maxHeight: PRESET_LIST_HEIGHT }}
      className="-mx-strip flex min-h-0 shrink flex-wrap content-start gap-x-6 gap-y-2 overflow-y-auto px-strip outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--midiseq-theme)]"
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
        return (
          <div
            key={section.id}
            data-preset-section={section.id}
            className={cn(
              "grid min-w-0 flex-auto content-start items-center gap-x-[0.4rem]",
              // in a sheet a phone's width has no room for the dots beside
              // the name: they go under it
              sheet
                ? "grid-cols-[auto_minmax(0,1fr)_auto]"
                : "grid-cols-[auto_minmax(0,1fr)_auto_auto]",
            )}
          >
            <span
              id={sectionId}
              aria-hidden="true"
              className="col-span-full pt-[0.2rem] pb-[0.1rem] font-semibold text-micro uppercase tracking-[0.08em] text-fg-secondary"
            >
              {presetSectionName(localized, section.id)}
            </span>
            {section.groups.map((group) => {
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
                    {presetGroupName(localized, group)}
                  </span>
                  {ORDER.map((entry, index) => {
                    if (
                      entry.column !== column ||
                      entry.preset.group !== group
                    ) {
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
                        className={cn(
                          "col-span-full grid cursor-pointer grid-cols-subgrid items-center rounded-sm py-[0.2rem] pr-2 pl-[0.3rem] text-body",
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
                        <span data-preset-name className="min-w-0">
                          {presetName(localized, preset)}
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
                          {paceLabel(format, preset.pace)}
                          {preset.rule && (
                            <> · {localized[`sequencer-rule-${preset.rule}`]}</>
                          )}
                        </span>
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
  )
}
