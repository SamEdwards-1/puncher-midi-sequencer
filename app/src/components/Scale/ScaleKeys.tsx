import { inScale, ScaleJSON } from "@midiseq/core"
import { FC } from "react"
import { useFormat } from "../../localize/useLocalization"
import { TONICS } from "../../theory/scales"
import { OctaveKeys } from "./OctaveKeys"

/** The pitch classes used in the sequence, highlighting those outside its declared scale. */
export const ScaleKeys: FC<{
  scale: ScaleJSON
  label: string
  declared: ScaleJSON | null
}> = ({ scale, label, declared }) => {
  const lit = (pitch: number) => inScale(scale, pitch)
  const outside = (pitch: number) =>
    lit(pitch) && declared !== null && !inScale(declared, pitch)
  const names = TONICS.filter((_, pitch) => lit(pitch)).join(" ")
  const outsideNames = TONICS.filter((_, pitch) => outside(pitch)).join(" ")
  const format = useFormat()
  const keys = `${label}: ${names}`

  return (
    <OctaveKeys
      data-scale-keys
      lit={lit}
      outside={outside}
      mark={null}
      muted={false}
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
