import { type MouseEvent, memo, useId, useMemo } from "react"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { track } from "../../services/analytics"
import { cn } from "../ui/cn"
import { CHORD_FAMILIES, type ChordFamily, FAMILY_COLOR } from "./chordFamily"
import { StepAvatarIcon } from "./StepAvatarIcon"
import type { stepAvatar } from "./stepAvatar"

interface Props {
  open: boolean
  onOpen: (open: boolean) => void
  tiles: readonly (ReturnType<typeof stepAvatar> | null)[]
  selected: ReadonlySet<number>
  playing: number | null | undefined
  onSelect: (index: number, event: MouseEvent) => void
}

// memo: the grid draws again on every pointer move of a selection drag
export const TileSwatches = memo(function TileSwatches({
  open,
  onOpen,
  tiles,
  selected,
  playing,
  onSelect,
}: Props) {
  const localized = useLocalization()
  const format = useFormat()
  const id = useId()
  const title = localized["sequencer-tile-swatches"]
  const groups = useMemo(() => {
    const families = new Map<ChordFamily, { index: number; path: string }[]>()
    tiles.forEach((tile, index) => {
      if (!tile) return
      const group = families.get(tile.family) ?? []
      group.push({ index, path: tile.path })
      families.set(tile.family, group)
    })
    return CHORD_FAMILIES.flatMap((family) => {
      const items = families.get(family)
      return items ? [{ family, items }] : []
    })
  }, [tiles])
  return (
    <aside
      aria-label={title}
      className={cn(
        "flex shrink-0 flex-col border-l border-divider bg-background",
        open
          ? "w-48 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-30 max-md:shadow-xl"
          : "w-8",
      )}
    >
      <h2 className="m-0 shrink-0">
        <button
          type="button"
          data-swatch-toggle=""
          aria-label={title}
          aria-expanded={open}
          aria-controls={id}
          className={cn(
            "flex w-full items-center gap-2 py-3 text-xs font-semibold hover:bg-current/5",
            open ? "border-b border-divider px-3" : "flex-col",
          )}
          onClick={() => {
            if (!open) track("feature_open", { target: "tile_swatches" })
            onOpen(!open)
          }}
        >
          <StepAvatarIcon />
          <span
            className={
              open ? "flex-1 text-start" : "[writing-mode:vertical-rl]"
            }
          >
            {title}
          </span>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d={open ? "M5 2l5 5-5 5" : "M9 2L4 7l5 5"} />
          </svg>
        </button>
      </h2>
      <div id={id} hidden={!open} className="min-h-0 overflow-y-auto px-2 pb-3">
        {open && !groups.length && (
          <p className="p-2 text-xs">{localized["sequencer-swatches-empty"]}</p>
        )}
        {open &&
          groups.map(({ family, items }) => {
            const ink = `var(--midiseq-jump-${FAMILY_COLOR[family]})`
            const label = localized[`sequencer-swatch-${family}`]
            return (
              <fieldset
                key={family}
                className="mx-1 mb-0 mt-3 min-w-0 border-0 p-0 pt-1"
              >
                <legend className="w-full px-0">
                  <span className="flex items-center gap-2 text-[11px] font-medium">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: ink }}
                    />
                    {label}
                    <span className="flex-1 border-t border-divider" />
                    <span aria-hidden="true" className="tabular-nums">
                      {items.length}
                    </span>
                  </span>
                </legend>
                <div className="grid grid-cols-4 gap-1">
                  {items.map(({ index, path }) => {
                    const step = String(index + 1).padStart(2, "0")
                    return (
                      <button
                        key={index}
                        type="button"
                        data-swatch={step}
                        aria-label={format("sequencer-swatch-step", { step })}
                        aria-pressed={selected.has(index)}
                        aria-current={playing === index ? "step" : undefined}
                        className="relative flex flex-col items-center gap-1 rounded border border-transparent py-1 text-[11px] leading-none tabular-nums hover:border-current aria-pressed:border-current aria-pressed:font-bold focus-visible:outline-2"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${ink} ${selected.has(index) ? 24 : 9}%, transparent)`,
                        }}
                        onClick={(event) => onSelect(index, event)}
                      >
                        <svg
                          aria-hidden="true"
                          width="20"
                          height="20"
                          viewBox="0 0 5 5"
                          shapeRendering="crispEdges"
                        >
                          <path fill={ink} d={path} />
                        </svg>
                        {step}
                        {playing === index && (
                          <span className="absolute bottom-1 right-1 size-1.5 rounded-full bg-current" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
      </div>
    </aside>
  )
})
