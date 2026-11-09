import {
  CHORD_PROGRESSION_GROUPS,
  CHORD_PROGRESSIONS,
  chordNumeral,
} from "@midiseq/core"
import { FC, KeyboardEvent, useEffect, useId, useRef, useState } from "react"
import {
  LocalizationKey,
  useLocalization,
} from "../../localize/useLocalization"
import { cn } from "../ui/cn"

// how long a pause ends what has been typed to find a progression by
const TYPEAHEAD_MS = 700

export const progressionNameKey = (id: string) =>
  `sequencer-chord-progression-name-${id}` as LocalizationKey

export const progressionNumerals = (chords: string) =>
  chords.split(" ").map(chordNumeral).join(" ")

/**
 * The progressions under their groups, as one listbox. The list keeps the
 * focus and names the chosen option as its active descendant: Up, Down, Home,
 * End and a typed letter choose, so the strip and summary beside it follow.
 * It is its own component rather than VoiceLanes/PresetList because that one
 * carries modulation gears and custom presets.
 */
export const ProgressionList: FC<{
  selected: string
  labelledBy: string
  // an option's name for a screen reader, with its chords in the chosen key
  spoken: (id: string) => string
  onSelect: (id: string) => void
}> = ({ selected, labelledBy, spoken, onSelect }) => {
  const localized = useLocalization()
  const base = useId()
  const own = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: "", at: 0 })
  const at = CHORD_PROGRESSIONS.findIndex(({ id }) => id === selected)
  const [focused, setFocused] = useState(false)

  // keys only: scrolling on opening would move the page behind a phone's list
  useEffect(() => {
    if (focused) {
      own.current
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView?.({ block: "nearest" })
    }
  })

  // the next whose name starts with what has been typed, from the chosen one
  // on (after it, for a first letter, so one letter steps along)
  const find = (key: string) => {
    const now = Date.now()
    const text =
      (now - typed.current.at < TYPEAHEAD_MS ? typed.current.text : "") +
      key.toLocaleLowerCase()
    typed.current = { text, at: now }
    const from = at + (text.length === 1 ? 1 : 0)
    for (let step = 0; step < CHORD_PROGRESSIONS.length; step++) {
      const index = (from + step) % CHORD_PROGRESSIONS.length
      const name = localized[progressionNameKey(CHORD_PROGRESSIONS[index].id)]
      if (name.toLocaleLowerCase().startsWith(text)) {
        return index
      }
    }
    return undefined
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    let to: number | undefined
    if (event.key === "ArrowDown") to = at + 1
    else if (event.key === "ArrowUp") to = at - 1
    else if (event.key === "Home") to = 0
    else if (event.key === "End") to = CHORD_PROGRESSIONS.length - 1
    else if (event.key.length === 1 && event.key !== " ") to = find(event.key)
    if (to === undefined) {
      return
    }
    event.preventDefault()
    const index = Math.max(0, Math.min(CHORD_PROGRESSIONS.length - 1, to))
    onSelect(CHORD_PROGRESSIONS[index].id)
  }

  return (
    <div
      ref={own}
      role="listbox"
      tabIndex={0}
      aria-labelledby={labelledBy}
      aria-activedescendant={`${base}-${selected}`}
      // always there, so not a popup the dialog's Escape waits for (modal.ts)
      data-sheet-list=""
      className="min-h-0 flex-1 overflow-y-auto rounded-sm outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--midiseq-theme)]"
      onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {CHORD_PROGRESSION_GROUPS.map((group) => {
        const groupId = `${base}-group-${group}`
        return (
          // biome-ignore lint/a11y/useSemanticElements: a listbox's options are grouped by role, not by a fieldset
          <div key={group} role="group" aria-labelledby={groupId}>
            <div
              id={groupId}
              aria-hidden="true"
              className="px-1 pt-2 pb-[0.1rem] text-tiny text-fg-tertiary"
            >
              {
                localized[
                  `sequencer-chord-progression-group-${group}` as LocalizationKey
                ]
              }
            </div>
            {CHORD_PROGRESSIONS.filter((each) => each.group === group).map(
              ({ id, chords }) => (
                // biome-ignore lint/a11y/useFocusableInteractive: the list keeps the focus, and names the chosen option as its active descendant
                <div
                  key={id}
                  id={`${base}-${id}`}
                  role="option"
                  aria-selected={id === selected}
                  aria-label={spoken(id)}
                  data-progression={id}
                  className={cn(
                    "flex min-h-8 cursor-pointer flex-wrap items-center justify-between gap-x-3 rounded-sm px-1 py-[0.2rem] text-body",
                    id === selected
                      ? "bg-theme text-on-surface"
                      : "text-fg hover:bg-highlight",
                  )}
                  onClick={() => onSelect(id)}
                >
                  <span className="min-w-0">
                    {localized[progressionNameKey(id)]}
                  </span>
                  <span
                    dir="ltr"
                    className={cn(
                      "text-small",
                      id !== selected && "text-fg-secondary",
                    )}
                  >
                    {progressionNumerals(chords)}
                  </span>
                </div>
              ),
            )}
          </div>
        )
      })}
    </div>
  )
}
