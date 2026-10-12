import { ScaleJSON, stepCount } from "@midiseq/core"
import { FC } from "react"
import { usePatchSelector } from "../../hooks/usePatch"
import { useLocalization } from "../../localize/useLocalization"
import { Tooltip } from "../ui/Tooltip"
import { ScaleKeys } from "./ScaleKeys"

/**
 * The scale the sequence makes: every pitch class its steps' notes use, lit
 * on the keyboard, with no tonic; those the patch's scale leaves out lit in
 * the error colour. Nothing while no step has a note.
 */
export const SequenceScale: FC = () => {
  const localized = useLocalization()
  // a string, so the selector's result compares equal while the notes do
  const used = usePatchSelector((patch) => {
    const classes = new Set<number>()
    for (const step of patch.steps.slice(0, stepCount(patch.size))) {
      for (const note of step.notes) {
        classes.add(note % 12)
      }
    }
    return [...classes].sort((a, b) => a - b).join(",")
  })
  const declared = usePatchSelector((patch) => patch.scale)
  if (used === "") {
    return null
  }
  const scale: ScaleJSON = {
    tonic: 0,
    name: "custom",
    steps: used.split(",").map(Number),
    fit: "ignore",
  }
  return (
    <Tooltip content={localized["sequencer-sequence-scale-hint"]}>
      {/* in the tab order so the keyboard reaches its tooltip, which a
          div the focus can't land on never shows (1.4.13) */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a tooltip's trigger */}
      <div data-sequence-scale tabIndex={0}>
        <ScaleKeys
          scale={scale}
          label={localized["sequencer-sequence-scale"]}
          declared={declared}
        />
      </div>
    </Tooltip>
  )
}
