import { PatchJSON, setStepNotes } from "@midiseq/core"
import { atom, useAtom, useSetAtom } from "jotai"
import { useEffect, useLayoutEffect, useMemo, useState } from "react"
import { usePatchEditor } from "../../../actions/patch"
import { voicingPreviewAtom } from "../../../hooks/useSequencerView"
import { useStores } from "../../../hooks/useStores"
import { Metric, measure, morphOptions, Option } from "./morph"

const metricAtom = atom<Metric>("movement")

type Draft = {
  patch: PatchJSON
  index: number
  anchor: readonly number[]
  notes: readonly number[]
}

export function useMorph(
  patch: PatchJSON,
  selected: number,
  visible: boolean,
  busy: boolean,
) {
  const [metric, setMetric] = useAtom(metricAtom)
  const [draft, setDraft] = useState<Draft | null>(null)
  const { replaceStepNotes } = usePatchEditor()
  const { player, recorder, sequencerStore } = useStores()
  const active = visible && !busy
  const valid = active && draft?.index === selected && draft.patch === patch
  useEffect(() => {
    if (draft && !valid) setDraft(null)
  }, [draft, valid])
  useEffect(() => {
    if (!valid) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDraft(null)
    }
    window.addEventListener("keydown", cancel)
    return () => window.removeEventListener("keydown", cancel)
  }, [valid])

  const original = useMemo(
    () =>
      patch.steps
        .slice(0, patch.size)
        .map((step) => (step.state === "normal" ? step.notes : [])),
    [patch.steps, patch.size],
  )
  const anchor = valid ? draft.anchor : original[selected]
  const baseline = useMemo(
    () =>
      anchor === original[selected]
        ? original
        : original.map((notes, i) => (i === selected ? anchor : notes)),
    [original, selected, anchor],
  )
  const model = useMemo(() => {
    if (!visible) return { options: [], ring: 1 }
    const options = baseline.map((notes, i) => {
      // The sole step is its own predecessor, so movement is always zero.
      if (baseline.length === 1 && metric === "movement") return []
      const previous = baseline[(i + baseline.length - 1) % baseline.length]
      return morphOptions(previous, notes, metric)
    })
    // Keep scale fixed through the gesture. A new voicing changes the
    // comparison into the following step, even across a page or loop edge.
    let maximum = 0
    options.forEach((choices, i) => {
      const next = baseline[(i + 1) % baseline.length]
      for (const option of choices) {
        maximum = Math.max(maximum, option.value)
        if (metric === "movement")
          maximum = Math.max(maximum, measure(option.notes, next, metric) ?? 0)
      }
    })
    return { options, ring: Math.max(1, Math.ceil(maximum / 4)) }
  }, [baseline, metric, visible])

  const candidate = useMemo(
    () => (valid ? setStepNotes(patch, selected, [...draft.notes]) : patch),
    [patch, valid, draft, selected],
  )
  const setPreview = useSetAtom(voicingPreviewAtom)
  useLayoutEffect(() => {
    if (!valid) return
    setPreview({
      index: selected,
      source: patch.steps[selected],
      step: candidate.steps[selected],
    })
    return () => setPreview(null)
  }, [valid, selected, patch, candidate, setPreview])
  const steps = valid
    ? original.map((notes, i) =>
        i === selected ? candidate.steps[i].notes : notes,
      )
    : original
  const canEdit = () =>
    active &&
    !player.isPlaying &&
    !recorder.isRecording &&
    sequencerStore.patch === patch
  const update = (
    index: number,
    notes: readonly number[],
    anchor: readonly number[],
  ) => {
    if (!canEdit()) return
    const unchanged = notes.every((n, i) => n === original[index][i])
    setDraft(unchanged ? null : { patch, index, notes, anchor })
  }
  return {
    ...model,
    original,
    steps,
    metric,
    candidate,
    active,
    changed: valid,
    selectMetric: (next: Metric) => {
      if (valid) setDraft({ ...draft, anchor: draft.notes })
      setMetric(next)
    },
    moveNote: (notes: number[]) => update(selected, notes, notes),
    preview: (index: number, option: Option) => {
      update(index, option.notes, baseline[index])
    },
    cancel: () => setDraft(null),
    apply: () => {
      if (!valid || !canEdit()) return
      replaceStepNotes(selected, candidate.steps[selected].notes)
      setDraft(null)
    },
  }
}

export type MorphEditor = ReturnType<typeof useMorph>
