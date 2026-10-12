import { VoiceIndex } from "@midiseq/core"
import ChevronDownIcon from "mdi-react/ChevronDownIcon"
import CloseIcon from "mdi-react/CloseIcon"
import PlusIcon from "mdi-react/PlusIcon"
import { FC, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useLocalization } from "../../localize/useLocalization"
import { cn } from "../ui/cn"
import { fitTabs } from "./fitTabs"

export interface LaneTab {
  key: string
  label: string
  // a velocity tab wears its voice's colour
  voice?: VoiceIndex
  // a tab for one of a voice's settings has its voice's dot
  dot?: VoiceIndex
  off?: boolean
  // a tab that can be removed has an × while hovered or open
  remove?: { label: string; title: string; onRemove: () => void }
}

// a tab has a ground of its own, over the dots behind the row
const TAB =
  "flex h-7 flex-none items-center gap-group whitespace-nowrap rounded-t-control border-b-[0.15rem] bg-background-secondary pl-2 text-small"
// a little room on the right, more where the × sits
const TAB_RIGHT = "pr-3"
const TAB_RIGHT_REMOVE = "pr-7"
// the row's gap, the spacing scale's label step, and the overflow and add
// buttons' widths
const GAP = 4
const MORE = 40
const ADD = 24

const tabColor = (tab: LaneTab) => {
  const voice = tab.voice ?? tab.dot
  return voice !== undefined ? voiceStyle(voice) : undefined
}

// the voice's colour, as its lane's number has it
const Dot: FC = () => (
  <span aria-hidden className="h-2 w-2 flex-none rounded-full bg-voice" />
)

/**
 * The lane tabs on one row. As many as fit are shown, the open one always
 * among them; the rest wait in a menu at the row's end, before the +.
 */
export const LaneTabs: FC<{
  label: string
  tabs: LaneTab[]
  open: number
  onSelect: (index: number) => void
  onAdd: () => void
  addLabel: string
  // for the row itself: its padding, say
  className?: string
}> = ({ label, tabs, open, onSelect, onAdd, addLabel, className }) => {
  const localized = useLocalization()
  // An off tab says so in its description, as well as being drawn dimmed
  // and slanted (1.4.1); its name stays the lane's own.
  const offId = useId()
  const row = useRef<HTMLDivElement>(null)
  const measurer = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ widths: [] as number[], available: 0 })
  const [menuOpen, setMenuOpen] = useState(false)
  // once a tab's × has taken its tab away, the focus goes to the open one
  const refocus = useRef(false)
  useEffect(() => {
    if (refocus.current) {
      refocus.current = false
      row.current
        ?.querySelector<HTMLElement>("[role='tab'][aria-selected='true']")
        ?.focus()
    }
  })

  // and whether a tab has an ×, which widens it
  const labels = tabs
    .map((tab) => `${tab.dot ?? ""} ${tab.remove ? "×" : ""} ${tab.label}`)
    .join("\n")
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again whenever the labels change
  useLayoutEffect(() => {
    const measure = () => {
      const widths = [...(measurer.current?.children ?? [])].map(
        (child) => (child as HTMLElement).offsetWidth,
      )
      // inside the row's padding, if it has any
      const element = row.current
      const style = element === null ? null : getComputedStyle(element)
      const padding =
        (Number.parseFloat(style?.paddingLeft ?? "") || 0) +
        (Number.parseFloat(style?.paddingRight ?? "") || 0)
      const available = (element?.clientWidth ?? 0) - padding - ADD - GAP
      setFit((last) =>
        last.available === available && last.widths.join() === widths.join()
          ? last
          : { widths, available },
      )
    }
    measure()
    const element = row.current
    if (element === null || typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [labels])

  const shown =
    fit.widths.length === tabs.length
      ? fitTabs(fit.widths, fit.available, open, { gap: GAP, more: MORE })
      : tabs.map((_, index) => index)
  const hidden = tabs
    .map((_, index) => index)
    .filter((index) => !shown.includes(index))

  // the menu closes on a click anywhere else, or Escape
  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const onDown = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])

  const tabClass = (tab: LaneTab, selected: boolean) =>
    cn(
      TAB,
      tab.remove !== undefined ? TAB_RIGHT_REMOVE : TAB_RIGHT,
      selected
        ? tab.voice !== undefined
          ? "border-voice text-fg"
          : "border-envelope text-fg"
        : "border-transparent text-fg-secondary hover:text-fg",
      // dimmed, and slanted so it isn't told by its shade alone (1.4.1)
      tab.off && "italic opacity-55",
    )

  return (
    <div
      ref={row}
      className={cn(
        "relative flex items-end gap-label border-b border-divider",
        className,
      )}
    >
      <span id={offId} hidden>
        {localized["sequencer-lane-off"]}
      </span>
      <div
        role="tablist"
        aria-label={label}
        className="flex min-w-0 items-end gap-label overflow-hidden"
      >
        {shown.map((index) => {
          const tab = tabs[index]
          const selected = index === open
          return (
            <div key={tab.key} className="group relative flex-none">
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                aria-describedby={tab.off ? offId : undefined}
                className={tabClass(tab, selected)}
                style={tabColor(tab)}
                onClick={() => onSelect(index)}
              >
                {tab.dot !== undefined && <Dot />}
                {tab.label}
              </button>
              {tab.remove !== undefined && (
                <button
                  type="button"
                  aria-label={tab.remove.label}
                  title={tab.remove.title}
                  className={cn(
                    // centred on the label, above the tab's underline
                    "absolute top-[calc(50%-0.075rem)] right-1 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-control text-fg-secondary hover:bg-highlight hover:text-fg focus-visible:opacity-100",
                    // unseen, it lets a click through to its tab, so a
                    // touch, with no hover to show it first, selects the tab
                    selected
                      ? "opacity-100"
                      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100",
                  )}
                  onClick={() => {
                    refocus.current = true
                    tab.remove?.onRemove()
                  }}
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>
          )
        })}
      </div>

      {hidden.length > 0 && (
        <div ref={menu} className="relative mb-label flex-none">
          <button
            type="button"
            aria-label={localized["sequencer-step-more-lanes"]}
            title={localized["sequencer-step-more-lanes"]}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={cn(
              "flex h-6 items-center justify-center gap-[0.1rem] rounded-control text-small text-fg-secondary hover:bg-highlight hover:text-fg",
              menuOpen && "bg-highlight text-fg",
            )}
            style={{ width: MORE }}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {hidden.length}
            <ChevronDownIcon size={14} />
          </button>
          {menuOpen && (
            <div
              role="menu"
              aria-label={localized["sequencer-step-more-lanes"]}
              className="absolute top-[calc(100%+var(--midiseq-space-label))] right-0 z-20 flex max-h-64 min-w-[8rem] flex-col overflow-y-auto ds-popover border py-1 shadow-[0_1rem_3rem_var(--midiseq-shadow)]"
            >
              {hidden.map((index) => {
                const tab = tabs[index]
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="menuitem"
                    aria-describedby={tab.off ? offId : undefined}
                    className={cn(
                      "flex items-center gap-2 px-3 py-[0.35rem] text-left text-small text-fg hover:bg-highlight",
                      tab.off && "italic opacity-55",
                    )}
                    style={tabColor(tab)}
                    onClick={() => {
                      setMenuOpen(false)
                      onSelect(index)
                    }}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "h-2 w-2 flex-none rounded-full",
                        tab.voice !== undefined || tab.dot !== undefined
                          ? "bg-voice"
                          : "bg-envelope",
                      )}
                    />
                    {tab.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        aria-label={addLabel}
        title={addLabel}
        className="mb-label flex h-6 flex-none items-center justify-center rounded-control text-fg-secondary hover:bg-highlight hover:text-fg"
        style={{ width: ADD }}
        onClick={onAdd}
      >
        <PlusIcon size={14} />
      </button>

      {/* every tab at its own width, out of sight, to know how many fit */}
      <div
        aria-hidden
        className="pointer-events-none invisible absolute top-0 left-0 h-0 w-0 overflow-hidden"
      >
        <div ref={measurer} className="flex w-max gap-label">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              tabIndex={-1}
              className={tabClass(tab, false)}
            >
              {tab.dot !== undefined && <Dot />}
              {tab.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
