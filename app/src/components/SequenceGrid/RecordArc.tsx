import { noteNumberToName } from "@midiseq/core"
import { FC } from "react"
import { useMobxSelector } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import type { MIDIRecorder } from "../../services/MIDIRecorder"
import type { SequencerStore } from "../../stores/SequencerStore"

/**
 * How far the record target has filled (#472): notes recorded into it this
 * take, out of Notes per step, and the last one played (null before the
 * first). The pad's spinner and its accessible name both read this.
 */
export interface RecordFill {
  count: number
  total: number
  last: number | null
}

export const recordFill = (
  recorder: MIDIRecorder,
  sequencerStore: SequencerStore,
): RecordFill => {
  const notes = recorder.stepNotes
  const total = Math.max(1, sequencerStore.patch.maxNotesPerStep)
  return {
    count: Math.min(notes.length, total),
    total,
    last: notes.at(-1) ?? null,
  }
}

const sameFill = (a: RecordFill, b: RecordFill) =>
  a.count === b.count && a.total === b.total && a.last === b.last

export const useRecordFill = (): RecordFill => {
  const { recorder, sequencerStore } = useStores()
  return useMobxSelector(
    () => recordFill(recorder, sequencerStore),
    [recorder, sequencerStore],
    sameFill,
  )
}

/**
 * The record target's indicator (#472), in place of the playing step's arc
 * (StepArc) while armed: a track round the step with 1/N of it filled for
 * each note recorded, N being Notes per step, and the last note in the
 * middle. It moves in whole jumps as notes land, never animated, so reduced
 * motion needs nothing of its own. Hidden from screen readers: the pad's
 * name says the count and the note instead.
 */
export const RecordArc: FC = () => {
  const { count, total, last } = useRecordFill()
  const filled = (count / total) * 360
  return (
    <span className="ds-record-arc" data-record-fill={`${count}/${total}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        className="pointer-events-none absolute overflow-visible"
      >
        <circle
          cx={20}
          cy={20}
          r={19}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          opacity={0.3}
        />
        {count > 0 && (
          <circle
            cx={20}
            cy={20}
            r={19}
            transform="rotate(-90 20 20)"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap={count < total ? "round" : "butt"}
            pathLength={360}
            strokeDasharray={`${filled} ${360 - filled}`}
            data-record-filled
          />
        )}
      </svg>
      {last !== null && (
        <span
          className="ds-record-note"
          data-note-length={noteNumberToName(last).length}
          aria-hidden="true"
        >
          {noteNumberToName(last)}
        </span>
      )}
    </span>
  )
}
