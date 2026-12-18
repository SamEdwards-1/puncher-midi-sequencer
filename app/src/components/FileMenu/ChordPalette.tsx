import {
  CHORD_QUALITY_NOTATION,
  ChordQuality,
  chordName,
  chordNumeral,
  parseChord,
} from "@midiseq/core"
import { FC, useState } from "react"
import { Localized, useFormat } from "../../localize/useLocalization"
import { Select } from "../ui/Select"

const groups = {
  triads: ["I", "ii", "iii", "IV", "V", "vi", "viio"],
  sevenths: ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viim7b5"],
  borrowed: [
    "iv",
    "ivadd9",
    "bIII",
    "bIIImaj7",
    "bVI",
    "bVImaj7",
    "bVII",
    "bII",
  ],
  dominants: ["VI7", "VII7", "I7", "II7", "III7"],
}
const targets = ["ii", "iii", "IV", "V", "vi"]
const roots = [
  "I",
  "bII",
  "II",
  "bIII",
  "III",
  "IV",
  "#IV",
  "V",
  "bVI",
  "VI",
  "bVII",
  "VII",
]
const qualities = Object.keys(CHORD_QUALITY_NOTATION) as ChordQuality[]
type Palette = "diatonic" | "borrowed" | "dominants" | ChordQuality

const chromaticChords = (quality: ChordQuality) => {
  const symbol = CHORD_QUALITY_NOTATION[quality]
  return roots.map(
    (root) =>
      (symbol.startsWith("i") ? root.toLowerCase() : root) + symbol.slice(1),
  )
}

export const ChordPalette: FC<{
  tonic: number
  full: boolean
  onAdd: (token: string) => void
}> = ({ tonic, full, onAdd }) => {
  const format = useFormat()
  const [palette, setPalette] = useState<Palette>("diatonic")
  const grid = (tokens: string[]) => (
    <div className="chord-palette">
      {tokens.map((token, index) => {
        const name = chordName(tonic, parseChord(token))
        return (
          <button
            type="button"
            key={token}
            disabled={full}
            dir="ltr"
            aria-label={format("sequencer-chord-builder-add", { chord: name })}
            onClick={() => onAdd(token)}
          >
            <small>
              {palette === "dominants"
                ? `V7/${targets[index]}`
                : chordNumeral(token)}
            </small>
            <strong>{name}</strong>
          </button>
        )
      })}
    </div>
  )
  return (
    <>
      <Select
        compact
        className="mb-2"
        aria-label={format("sequencer-chord-builder-palette")}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.stopPropagation()
        }}
        value={palette}
        onChange={(e) => setPalette(e.target.value as Palette)}
      >
        {(["diatonic", "borrowed", "dominants"] as const).map((id) => (
          <option key={id} value={id}>
            {format(`sequencer-chord-builder-${id}`)}
          </option>
        ))}
        <optgroup label={format("sequencer-chord-builder-qualities")}>
          {qualities.map((quality) => (
            <option key={quality} value={quality}>
              {format(`sequencer-chord-quality-${quality}`)}
            </option>
          ))}
        </optgroup>
      </Select>
      <div className="min-h-0 overflow-y-auto">
        {palette === "diatonic" ? (
          <>
            <h4 className="progression-label">
              <Localized name="sequencer-chord-builder-triads" />
            </h4>
            {grid(groups.triads)}
            <h4 className="progression-label">
              <Localized name="sequencer-chord-builder-sevenths" />
            </h4>
            {grid(groups.sevenths)}
          </>
        ) : (
          grid(
            palette === "borrowed" || palette === "dominants"
              ? groups[palette]
              : chromaticChords(palette),
          )
        )}
      </div>
    </>
  )
}
