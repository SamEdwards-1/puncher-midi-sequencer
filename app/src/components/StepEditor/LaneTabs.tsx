import { VoiceIndex } from "@midiseq/core"
import {
  FC,
  KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useLocalization } from "../../localize/useLocalization"
import { cn } from "../ui/cn"
import { ContextMenu, MenuItem, Point } from "../ui/Menu"
import { ChevronDownIcon, CloseIcon, PlusIcon } from "../ui/mdi"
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

// a tab has a ground of its own, over the dots behind the row; its focus
// ring is drawn inside it, as the tablist, flush with the tabs, hides what
// overflows it
const TAB =
  "flex h-7 flex-none items-center gap-group whitespace-nowrap rounded-t-control border-b-[0.15rem] bg-background-secondary ps-2 text-small focus-visible:-outline-offset-2"
// a little room on the right, more where the × sits
const TAB_RIGHT = "pe-3"
const TAB_RIGHT_REMOVE = "pe-7"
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
 *
 * The WAI-ARIA tabs pattern (WCAG 2.1.1, 4.1.2): the open tab alone is a Tab
 * stop, and the arrow keys, Home and End choose among those shown. A tab
 * that can be removed goes with Delete; its × is for the mouse only, so the
 * tablist holds nothing but tabs. The overflow menu takes the focus as it
 * opens and gives it back as it closes.
 */
export const LaneTabs: FC<{
  label: string
  tabs: LaneTab[]
  open: number
  onSelect: (index: number) => void
  onAdd: () => void
  addLabel: string
  // the id of what the open tab shows, for the tabs' aria-controls
  controls?: string
  // for the row itself: its padding, say
  className?: string
}> = ({
  label,
  tabs,
  open,
  onSelect,
  onAdd,
  addLabel,
  controls,
  className,
}) => {
  const localized = useLocalization()
  // An off tab says so in its description, as well as being drawn dimmed
  // and slanted (1.4.1); its name stays the lane's own.
  const offId = useId()
  const row = useRef<HTMLDivElement>(null)
  const measurer = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ widths: [] as number[], available: 0 })
  // where the overflow menu opens, while it is open
  const [menuAt, setMenuAt] = useState<Point | null>(null)
  // Once a tab has been chosen from the keys, or its × or Delete has taken
  // it away, the focus goes to the open one, as it renders.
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

  const onTabKey = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const at = shown.indexOf(index)
    const forward =
      getComputedStyle(event.currentTarget).direction === "rtl"
        ? "ArrowLeft"
        : "ArrowRight"
    const next =
      event.key === forward
        ? shown[(at + 1) % shown.length]
        : event.key === "ArrowLeft" || event.key === "ArrowRight"
          ? shown[(at - 1 + shown.length) % shown.length]
          : event.key === "Home"
            ? shown[0]
            : event.key === "End"
              ? shown[shown.length - 1]
              : null
    if (next !== null) {
      event.preventDefault()
      refocus.current = true
      onSelect(next)
    } else if (event.key === "Delete" && tabs[index].remove !== undefined) {
      event.preventDefault()
      refocus.current = true
      tabs[index].remove?.onRemove()
    }
  }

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
                aria-controls={controls}
                aria-keyshortcuts={
                  tab.remove !== undefined ? "Delete" : undefined
                }
                tabIndex={selected ? 0 : -1}
                aria-describedby={tab.off ? offId : undefined}
                className={tabClass(tab, selected)}
                style={tabColor(tab)}
                onClick={() => onSelect(index)}
                onKeyDown={(event) => onTabKey(event, index)}
              >
                {tab.dot !== undefined && <Dot />}
                {tab.label}
              </button>
              {tab.remove !== undefined && (
                // The mouse's way to remove the tab; the keyboard's is
                // Delete on the tab. Out of the Tab order and hidden from
                // screen readers, so the tablist holds tabs alone.
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  aria-label={tab.remove.label}
                  title={tab.remove.title}
                  className={cn(
                    // centred on the label, above the tab's underline
                    "absolute top-[calc(50%-0.075rem)] end-1 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-control text-fg-secondary hover:bg-highlight hover:text-fg focus-visible:opacity-100",
                    // unseen, it lets a click through to its tab, so a
                    // touch, with no hover to show it first, selects the tab
                    selected
                      ? "opacity-100"
                      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100",
                  )}
                  // a press doesn't take the focus from the tab it was on
                  onMouseDown={(event) => event.preventDefault()}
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
        <div className="relative mb-label flex-none">
          <button
            type="button"
            aria-label={localized["sequencer-step-more-lanes"]}
            title={localized["sequencer-step-more-lanes"]}
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            className={cn(
              "flex h-6 items-center justify-center gap-[0.1rem] rounded-control text-small text-fg-secondary hover:bg-highlight hover:text-fg",
              menuAt !== null && "bg-highlight text-fg",
            )}
            style={{ width: MORE }}
            // A press while it is open closes it here, not in the menu's own
            // press-elsewhere listener on the window, which the click after
            // would undo by opening it again.
            onPointerDown={(event) => {
              if (menuAt !== null) {
                event.stopPropagation()
              }
            }}
            onClick={(event) => {
              if (menuAt !== null) {
                setMenuAt(null)
                return
              }
              // under the button, its right edge at the button's
              const edges = event.currentTarget.getBoundingClientRect()
              setMenuAt({ x: edges.right - 128, y: edges.bottom + GAP })
            }}
          >
            {hidden.length}
            <ChevronDownIcon size={14} />
          </button>
          {menuAt !== null && (
            <ContextMenu
              label={localized["sequencer-step-more-lanes"]}
              at={menuAt}
              onClose={() => setMenuAt(null)}
            >
              {(close) =>
                hidden.map((index) => {
                  const tab = tabs[index]
                  return (
                    <MenuItem
                      key={tab.key}
                      close={close}
                      describedBy={tab.off ? offId : undefined}
                      onSelect={() => {
                        // to the tab chosen, now on the row
                        refocus.current = true
                        onSelect(index)
                      }}
                    >
                      <span
                        className={cn(
                          "flex items-center gap-2 text-small",
                          tab.off && "italic opacity-55",
                        )}
                        style={tabColor(tab)}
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
                      </span>
                    </MenuItem>
                  )
                })
              }
            </ContextMenu>
          )}
        </div>
      )}

      <button
        type="button"
        aria-label={addLabel}
        title={addLabel}
        className="ds-round-ring mb-label flex h-6 flex-none items-center justify-center rounded-control text-fg-secondary hover:bg-highlight hover:text-fg"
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
