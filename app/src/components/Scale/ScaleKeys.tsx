import { inScale, ScaleJSON } from "@midiseq/core"
import { FC } from "react"
import { useFormat } from "../../localize/useLocalization"
import { scaleLabel, TONICS } from "../../theory/scales"
import { OCTAVE_KEYS_WIDTH, OctaveKeys } from "./OctaveKeys"

// how wide the keyboard is, for laying out around it
export const SCALE_KEYS_WIDTH = OCTAVE_KEYS_WIDTH

/**
 * The key diagram: an octave of the keyboard (OctaveKeys) with the keys in
 * the scale lit and its tonic marked with a dot. With `label`, the scale is
 * one without a tonic, named by it, and no key is marked. With `declared`,
 * the keys lit that it leaves out are lit in the error colour. With no
 * scale, the whole keyboard is greyed, none lit, and `label` names it, so
 * what sits beside it doesn't move when a scale comes or goes.
 */
export const ScaleKeys: FC<{
  scale: ScaleJSON | null
  label?: string
  declared?: ScaleJSON | null
}> = ({ scale, label, declared = null }) => {
  const lit = (pitch: number) => scale !== null && inScale(scale, pitch)
  const outside = (pitch: number) =>
    lit(pitch) && declared !== null && !inScale(declared, pitch)
  const names = TONICS.filter((_, pitch) => lit(pitch)).join(" ")
  const outsideNames = TONICS.filter((_, pitch) => outside(pitch)).join(" ")
  const format = useFormat()
  const name = label ?? (scale === null ? "" : scaleLabel(scale, format))
  const keys = names === "" ? name : `${name}: ${names}`

  return (
    <OctaveKeys
      data-scale-keys
      lit={lit}
      outside={outside}
      mark={label === undefined ? (scale?.tonic ?? null) : null}
      muted={scale === null}
      label={
        outsideNames === ""
          ? keys
          : format("sequencer-scale-keys-outside", {
              keys,
              outside: outsideNames,
            })
      }
    />
  )
}
