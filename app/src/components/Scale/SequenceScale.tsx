import { ScaleJSON, stepCount } from "@midiseq/core"
import { comparer } from "mobx"
import { FC, useMemo } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useLocalization } from "../../localize/useLocalization"
import {
  guessScales,
  SEQUENCER_SCALE_CHOICES,
  weightsOfNotes,
} from "../../theory/scales"
import { Tooltip } from "../ui/Tooltip"
import { ScaleKeys } from "./ScaleKeys"
import { ScaleGuesses } from "./ScalePicker"

/**
 * The scale the sequence makes: every pitch class its steps' notes use, lit
 * on the keyboard, with no tonic; those the patch's scale leaves out lit in
 * the error colour. Beside it, the scales that best fit those notes as tags
 * to pick, wrapping onto as many lines as the room beside the grid takes (its
 * owner bounds the width). Nothing while no step has a note.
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
  // as the sequencer's settings find them: from every note the steps hold
  const notes = usePatchSelector(
    (patch) => patch.steps.map((step) => step.notes),
    [],
    comparer.shallow,
  )
  const guesses = useMemo(
    () => guessScales(weightsOfNotes(notes.flat()), SEQUENCER_SCALE_CHOICES),
    [notes],
  )
  const { editScale } = usePatchEditor()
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
    <div className="flex items-start gap-group">
      <Tooltip content={localized["sequencer-sequence-scale-hint"]}>
        {/* in the tab order so the keyboard reaches its tooltip, which a
            div the focus can't land on never shows (1.4.13) */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a tooltip's trigger */}
        <div className="flex-none" data-sequence-scale tabIndex={0}>
          <ScaleKeys
            scale={scale}
            label={localized["sequencer-sequence-scale"]}
            declared={declared}
          />
        </div>
      </Tooltip>
      <ScaleGuesses
        className="max-w-[11.25rem] flex-1 gap-group"
        guesses={guesses}
        scale={declared}
        onScale={editScale}
      />
    </div>
  )
}
