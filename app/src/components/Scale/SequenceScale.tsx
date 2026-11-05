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

// How wide the tags' column wants to be, in px like the keys: "G mixolydian"
// and "A# minor pentatonic" fit it; a longer name (some locales') is cut short
// by ScaleGuesses, never wrapped.
export const SCALE_TAGS_WIDTH = 136
// the most the column takes where there is room to spare
const TAGS_MAX_WIDTH = "11.25rem"

/**
 * The scale the sequence makes: every pitch class its steps' notes use, lit
 * on the keyboard, with no tonic; those the patch's scale leaves out lit in
 * the error colour. Beside it, the scales that best fit those notes as tags
 * to pick. Its owner bounds the width (the room left of the grid, which the
 * panel must never reach into): the tags' column goes under the keys where it
 * wouldn't fit beside them, and its tags are cut short with an ellipsis where
 * even that is too narrow. Nothing while no step has a note.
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
    <div className="flex flex-wrap items-start gap-group">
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
      {/* wraps under the keys when the panel is narrower than the keys and
          this basis together; min-w-0 lets it shrink once it is alone on its
          line, its tags truncating. Gone where the panel (a container, its
          owner's) is narrower than "C major" and its pill, as in a narrow
          window with 64 steps: a stub of a name picks nothing, and the
          Scale field in the toolbar still sets the scale. */}
      <div
        className="hidden min-w-0 flex-1 @min-[4.5rem]:block"
        style={{ flexBasis: SCALE_TAGS_WIDTH, maxWidth: TAGS_MAX_WIDTH }}
      >
        <ScaleGuesses
          className="gap-group"
          guesses={guesses}
          scale={declared}
          onScale={editScale}
        />
      </div>
    </div>
  )
}
