import { FC, KeyboardEvent, useEffect, useId } from "react"
import { useFollowPlayback } from "../../hooks/useFollowPlayback"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import {
  SidePane,
  useRevealEnvelope,
  useSidePane,
} from "../../hooks/useSequencerView"
import { useLocalization } from "../../localize/useLocalization"
import { MidiExportStatus } from "../FileMenu/MidiExportStatus"
import { OutputStatus } from "../MIDIOutputs/OutputStatus"
import { SequenceGrid } from "../SequenceGrid/SequenceGrid"
import { PhoneStep } from "../StepEditor/PhoneStep"
import { TopBar } from "../TopBar/TopBar"
import { TransportStatus } from "../TransportPanel/TransportStatus"
import { cn } from "../ui/cn"
import { Columns, STEP_UNDER_GRID } from "./layout"

export const SequencerEditor: FC = () => {
  const stepUnderGrid = useMediaQuery(STEP_UNDER_GRID)
  const columns: Columns = stepUnderGrid ? "one" : "phone"
  const localized = useLocalization()
  useFollowPlayback()

  return (
    <div className="motion-app flex min-h-0 grow flex-col bg-background">
      <TopBar columns={columns} />
      {/* the page's main landmark and its one h1, under the top bar's
          transport and file controls (1.3.1, 2.4.1) */}
      <main className="flex min-h-0 grow flex-col">
        <h1 className="sr-only">{localized["sequencer-app-title"]}</h1>
        {columns === "one" ? (
          // the grid, the sequencer's settings in a row over it and a
          // voice's in its card among the lanes
          <SequenceGrid className="min-h-0 flex-1" />
        ) : (
          <PhonePanes className="min-h-0 flex-1" />
        )}
      </main>
      <OutputStatus />
      <MidiExportStatus />
      <TransportStatus />
    </div>
  )
}

// a phone's tabs, the grid's first
const PANES: SidePane[] = ["grid", "step"]

/**
 * A phone's column, its panes a tab each: the grid, the sequencer's
 * settings a line over it that opens them in a sheet; and the step, its
 * lanes and its roll, which leave the grid's tab for a Step tab, the open
 * voice's settings in a sheet from its card.
 */
const PhonePanes: FC<{ className?: string }> = ({ className }) => {
  const [pane, setPane] = useSidePane()
  const localized = useLocalization()
  const names: Record<SidePane, string> = {
    grid: localized["sequencer-grid"],
    step: localized["sequencer-step-tab"],
  }
  // the envelope editor, asked for from another tab, is in the step's
  const [reveal] = useRevealEnvelope()
  useEffect(() => {
    if (reveal) {
      setPane("step")
    }
  }, [reveal, setPane])
  // the tabs' and their panel's names for each other
  const id = useId()
  const tabId = (name: SidePane) => `${id}-${name}`
  const panelId = `${id}-panel`
  // the arrow keys, Home and End go from tab to tab, choosing each
  const onTabKey = (event: KeyboardEvent<HTMLElement>, from: SidePane) => {
    const at = PANES.indexOf(from)
    const next =
      event.key === "ArrowRight"
        ? (at + 1) % PANES.length
        : event.key === "ArrowLeft"
          ? (at - 1 + PANES.length) % PANES.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? PANES.length - 1
              : null
    if (next === null) {
      return
    }
    event.preventDefault()
    setPane(PANES[next])
    document.getElementById(tabId(PANES[next]))?.focus()
  }

  return (
    <div className={cn("flex min-h-0 flex-col border-divider", className)}>
      <div
        role="tablist"
        aria-label={localized["sequencer-settings-panes"]}
        className="flex flex-none border-b border-divider"
      >
        {PANES.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={tabId(name)}
            aria-selected={pane === name}
            aria-controls={pane === name ? panelId : undefined}
            // one Tab stop for the tabs, the selected one's; the arrows
            // move between them (APG tabs, 2.4.3)
            tabIndex={pane === name ? 0 : -1}
            className={cn(
              // all of them in a 320 px window, in every language
              "h-11 min-w-0 flex-1 truncate border-b-[0.15rem] px-1 font-semibold text-body hover:bg-highlight",
              pane === name
                ? "border-theme text-fg"
                : "border-transparent text-fg-secondary",
            )}
            onClick={() => setPane(name)}
            onKeyDown={(event) => onTabKey(event, name)}
          >
            {names[name]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(pane)}
        className="flex min-h-0 flex-1 flex-col"
      >
        {pane === "grid" ? (
          <SequenceGrid
            className="min-h-0 flex-1"
            stepEditor={false}
            sequenceRow={false}
          />
        ) : (
          <PhoneStep className="min-h-0 flex-1" />
        )}
      </div>
    </div>
  )
}
