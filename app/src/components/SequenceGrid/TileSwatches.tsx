import { type MouseEvent, memo, useId, useMemo } from "react"
import { useStepAvatars } from "../../hooks/useSettings"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { track } from "../../services/analytics"
import { cn } from "../ui/cn"
import { CHORD_FAMILIES, type ChordFamily, FAMILY_COLOR } from "./chordFamily"
import { StepAvatarIcon } from "./StepAvatarIcon"
import type { stepAvatar } from "./stepAvatar"

interface Props {
  open: boolean
  width: number
  overlay: boolean
  extension: number
  onOpen: (open: boolean) => void
  tiles: readonly (ReturnType<typeof stepAvatar> | null)[]
  selected: ReadonlySet<number>
  playing: number | null | undefined
  onSelect: (index: number, event: MouseEvent) => void
}

// memo: the grid draws again on every pointer move of a selection drag
export const TileSwatches = memo(function TileSwatches({
  open,
  width,
  overlay,
  extension,
  onOpen,
  tiles,
  selected,
  playing,
  onSelect,
}: Props) {
  const localized = useLocalization()
  const [, setAvatars] = useStepAvatars()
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
      className="absolute z-10 box-border flex flex-col overflow-hidden border-l border-divider bg-background"
      style={{
        width,
        top: overlay ? "var(--midiseq-space-grid)" : 0,
        bottom: -extension,
        right: "calc(-1 * var(--swatch-space))",
      }}
    >
      <h2 className={cn("m-0 shrink-0", !open && "h-full")}>
        <button
          type="button"
          data-swatch-toggle=""
          aria-label={title}
          aria-expanded={open}
          aria-controls={id}
          className={cn(
            "flex w-full items-center gap-2 py-3 text-xs font-semibold hover:bg-current/5",
            open ? "border-b border-divider px-3" : "h-full flex-col",
          )}
          onClick={() => {
            if (!open) {
              setAvatars(true)
              track("feature_open", { target: "tile_swatches" })
            }
            onOpen(!open)
          }}
        >
          <StepAvatarIcon />
          <span
            className={
              open
                ? "flex-1 text-start"
                : "min-h-0 truncate [writing-mode:vertical-rl]"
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
      <div
        id={id}
        data-chord-list=""
        hidden={!open}
        className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-1"
      >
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
                className="m-0 mt-1 min-w-0 border-0 p-0 pt-1"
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
                        className="relative flex items-center justify-center gap-1 rounded border border-transparent px-0 py-1 text-[11px] leading-none tabular-nums hover:border-current aria-pressed:border-current aria-pressed:font-bold focus-visible:outline-2"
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
                          <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-current" />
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
