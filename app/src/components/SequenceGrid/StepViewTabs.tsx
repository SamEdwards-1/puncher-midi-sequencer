import { KeyboardEvent } from "react"
import { useLocalization } from "../../localize/useLocalization"
import { Button } from "../ui/Button"
import type { Lens } from "./Radar/RadarView"

export type StepView = "grid" | Lens
const views: StepView[] = ["grid", "pitch", "interval", "motion"]

interface Props {
  panelId: string
  value: StepView
  onChange: (view: StepView) => void
}

export function StepViewTabs({ panelId, value, onChange }: Props) {
  const text = useLocalization()
  const labels = {
    grid: text["sequencer-grid"],
    pitch: text["sequencer-radar-pitch"],
    interval: text["sequencer-radar-interval"],
    motion: text["sequencer-radar-motion"],
  }
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const direction =
      getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? views.length - 1
          : event.key === "ArrowRight"
            ? index + direction
            : event.key === "ArrowLeft"
              ? index - direction
              : null
    if (next === null) return
    event.preventDefault()
    const view = views[(next + views.length) % views.length]
    onChange(view)
    document.getElementById(`${panelId}-${view}`)?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={text["sequencer-radar-view"]}
      className="step-view-tabs ds-button-group pointer-events-auto flex min-w-0 items-center justify-center overflow-hidden rounded-control *:rounded-none *:focus-visible:-outline-offset-2"
    >
      {views.map((view, index) => (
        <Button
          key={view}
          size="sm"
          active={value === view}
          role="tab"
          id={`${panelId}-${view}`}
          aria-selected={value === view}
          aria-controls={panelId}
          tabIndex={value === view ? 0 : -1}
          onClick={() => onChange(view)}
          onKeyDown={(event) => onKey(event, index)}
          className="flex-auto justify-center whitespace-nowrap"
        >
          {labels[view]}
        </Button>
      ))}
    </div>
  )
}
