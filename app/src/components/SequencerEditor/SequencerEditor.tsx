import { FC, KeyboardEvent, useEffect, useId } from "react"
import { useFollowPlayback } from "../../hooks/useFollowPlayback"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import {
  SidePane,
  useRevealEnvelope,
  useSidePane,
} from "../../hooks/useSequencerView"
import { useLocalization } from "../../localize/useLocalization"
import { Footer } from "../Footer/Footer"
import { OutputStatus } from "../MIDIOutputs/OutputStatus"
import { SequenceGrid } from "../SequenceGrid/SequenceGrid"
import { SequencerPanel } from "../SequencerPanel/SequencerPanel"
import { PhoneStep } from "../StepEditor/PhoneStep"
import { TopBar } from "../TopBar/TopBar"
import { cn } from "../ui/cn"
import { VoicePanel } from "../VoicePanel/VoicePanel"
import {
  Columns,
  STEP_UNDER_GRID,
  THREE_COLUMN_TRACKS,
  THREE_COLUMNS,
  TWO_COLUMN_TRACKS,
  TWO_COLUMNS,
} from "./layout"

export const SequencerEditor: FC = () => {
  const three = useMediaQuery(THREE_COLUMNS)
  const two = useMediaQuery(TWO_COLUMNS)
  const stepUnderGrid = useMediaQuery(STEP_UNDER_GRID)
  const columns: Columns = three
    ? "three"
    : two
      ? "two"
      : stepUnderGrid
        ? "one"
        : "phone"
  useFollowPlayback()

  return (
    <div className="flex min-h-0 grow flex-col bg-background">
      <TopBar columns={columns} />
      {columns === "three" ? (
        <div className={cn("grid min-h-0 grow", THREE_COLUMN_TRACKS)}>
          <SequencerPanel />
          <SequenceGrid />
          <VoicePanel />
        </div>
      ) : columns === "two" ? (
        // the settings on the left, the grid on the right
        <div className={cn("grid min-h-0 grow", TWO_COLUMN_TRACKS)}>
          <Panes panes={["sequencer", "voices"]} className="border-r" />
          <SequenceGrid />
        </div>
      ) : (
        <div className="flex min-h-0 grow flex-col">
          <Panes
            panes={
              columns === "one"
                ? ["grid", "voices", "sequencer"]
                : ["grid", "step", "voices", "sequencer"]
            }
            phone={columns === "phone"}
            className="min-h-0 flex-1"
          />
        </div>
      )}
      {/* a phone's bottom edge is the selected dot's bar: the link is in
          the menu there instead */}
      {columns !== "phone" && <Footer />}
      <OutputStatus />
    </div>
  )
}

/**
 * Panes that share a column, a tab each: the sequencer's settings and the
 * voices' beside the grid, or, in one column, the grid as well. On a phone
 * the step, its lanes and its roll leave the grid's tab for a Step tab, and
 * the sequencer's settings are its Setup.
 */
const Panes: FC<{
  panes: SidePane[]
  phone?: boolean
  className?: string
}> = ({ panes, phone = false, className }) => {
  const [chosen, setPane] = useSidePane()
  const localized = useLocalization()
  const names: Record<SidePane, string> = {
    grid: localized["sequencer-grid"],
    step: localized["sequencer-step-tab"],
    sequencer: localized[phone ? "sequencer-setup" : "sequencer-panel"],
    voices: localized["sequencer-voices"],
  }
  // the grid's tab, where the grid has a column of its own, is its Voices;
  // the step's, where the step is under the grid, is the grid's
  const pane = panes.includes(chosen)
    ? chosen
    : chosen === "step" && panes.includes("grid")
      ? "grid"
      : "voices"
  // the envelope editor, asked for from another tab, is under the grid's,
  // or on a phone in the step's
  const [reveal] = useRevealEnvelope()
  useEffect(() => {
    if (reveal && panes.includes("step")) {
      setPane("step")
    } else if (reveal && panes.includes("grid")) {
      setPane("grid")
    }
  }, [reveal, panes, setPane])
  // the tabs' and their panel's names for each other
  const id = useId()
  const tabId = (name: SidePane) => `${id}-${name}`
  const panelId = `${id}-panel`
  // the arrow keys, Home and End go from tab to tab, choosing each
  const onTabKey = (event: KeyboardEvent<HTMLElement>, from: SidePane) => {
    const at = panes.indexOf(from)
    const next =
      event.key === "ArrowRight"
        ? (at + 1) % panes.length
        : event.key === "ArrowLeft"
          ? (at - 1 + panes.length) % panes.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? panes.length - 1
              : null
    if (next === null) {
      return
    }
    event.preventDefault()
    setPane(panes[next])
    document.getElementById(tabId(panes[next]))?.focus()
  }

  return (
    <div className={cn("flex min-h-0 flex-col border-divider", className)}>
      <div
        role="tablist"
        aria-label={localized["sequencer-settings-panes"]}
        className="flex flex-none border-b border-divider"
      >
        {panes.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={tabId(name)}
            aria-selected={pane === name}
            aria-controls={pane === name ? panelId : undefined}
            className={cn(
              "min-w-0 flex-1 truncate border-b-[0.15rem] font-semibold hover:bg-highlight",
              // on a phone, four to a 320 px window in every language
              phone ? "h-11 px-1 text-body" : "h-12 text-title",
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
          <SequenceGrid className="min-h-0 flex-1" stepEditor={!phone} />
        ) : pane === "step" ? (
          <PhoneStep className="min-h-0 flex-1" />
        ) : pane === "sequencer" ? (
          <SequencerPanel header={false} className="min-h-0 flex-1" />
        ) : (
          <VoicePanel header={false} className="min-h-0 flex-1" />
        )}
      </div>
    </div>
  )
}
