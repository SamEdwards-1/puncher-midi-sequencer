import { chordName, chordNumeral, parseChord } from "@midiseq/core"
import { FC } from "react"
import { Localized, useFormat } from "../../localize/useLocalization"

const families = {
  triads: ["I", "ii", "iii", "IV", "V", "vi", "viio"],
  sevenths: ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viim7b5"],
} as const

export const ChordPalette: FC<{
  tonic: number
  full: boolean
  onAdd: (token: string) => void
}> = ({ tonic, full, onAdd }) => {
  const format = useFormat()
  return (
    <div className="min-h-0 overflow-y-auto">
      {Object.entries(families).map(([family, tokens]) => (
        <div key={family}>
          <h4 className="progression-label">
            <Localized
              name={
                family === "triads"
                  ? "sequencer-chord-builder-triads"
                  : "sequencer-chord-builder-sevenths"
              }
            />
          </h4>
          <div className="chord-palette">
            {tokens.map((token) => {
              const name = chordName(tonic, parseChord(token))
              return (
                <button
                  type="button"
                  key={token}
                  disabled={full}
                  dir="ltr"
                  aria-label={format("sequencer-chord-builder-add", {
                    chord: name,
                  })}
                  onClick={() => onAdd(token)}
                >
                  <small>{chordNumeral(token)}</small>
                  <strong>{name}</strong>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
