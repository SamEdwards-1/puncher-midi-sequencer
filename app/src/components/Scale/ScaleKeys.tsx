import { pitchClassName, ScaleJSON } from "@midiseq/core"
import { FC } from "react"
import { OctaveKeys } from "./OctaveKeys"

/** The pitch classes used in the sequence, highlighting those outside its declared scale. */
export const ScaleKeys: FC<{
  pitches: readonly number[]
  label: string
  declared: ScaleJSON | null
}> = ({ pitches, label, declared }) => {
  return (
    <OctaveKeys
      data-scale-keys
      pitches={pitches}
      declared={declared}
      mark={null}
      muted={false}
      label={`${label}: ${pitches.map(pitchClassName).join(" ")}`}
    />
  )
}
