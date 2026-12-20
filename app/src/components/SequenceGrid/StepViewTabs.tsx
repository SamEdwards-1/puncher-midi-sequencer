import { KeyboardEvent } from "react"
import { useLocalization } from "../../localize/useLocalization"
import { cn } from "../ui/cn"
import type { Lens } from "./Radar/RadarView"

import { tabs } from "./Radar/shared/tabs"
export type StepView = "grid" | Lens
const gridViews: StepView[] = ["grid", "pitch", "interval"]
const wheelViews = tabs.map((tab) => tab.id)
const views = [...gridViews, ...wheelViews]

interface Props {
  panelId: string
  value: StepView
  onChange: (view: StepView) => void
}

export function StepViewTabs({ panelId, value, onChange }: Props) {
  const text = useLocalization()
  const labels: Partial<Record<StepView, string>> = {
    grid: text["sequencer-grid"],
    pitch: text["sequencer-radar-pitch"],
    interval: text["sequencer-radar-interval"],
    ...Object.fromEntries(tabs.map((tab) => [tab.id, text[tab.label]])),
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
      className="step-view-tabs pointer-events-auto flex min-w-0 items-center justify-center"
    >
      {/* Keep the wheel tabs together when the row wraps on a phone. */}
      {[gridViews, wheelViews].map((group) => (
        <div
          key={group[0]}
          role="presentation"
          className="flex max-w-full flex-none flex-wrap justify-center"
        >
          {group.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              id={`${panelId}-${view}`}
              aria-selected={value === view}
              aria-controls={panelId}
              tabIndex={value === view ? 0 : -1}
              onClick={() => onChange(view)}
              onKeyDown={(event) => onKey(event, views.indexOf(view))}
              className={cn(
                "h-8 flex-none whitespace-nowrap border-b-[0.15rem] px-3 text-small focus-visible:-outline-offset-2",
                value === view
                  ? "border-theme text-fg"
                  : "border-transparent text-fg-secondary hover:text-fg",
              )}
            >
              {labels[view]}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
