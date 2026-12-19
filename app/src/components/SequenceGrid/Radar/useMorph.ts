import { PatchJSON, setStepNotes } from "@midiseq/core"
import { atom, useAtom, useSetAtom } from "jotai"
import { useEffect, useLayoutEffect, useMemo, useState } from "react"
import { usePatchEditor } from "../../../actions/patch"
import { voicingPreviewAtom } from "../../../hooks/useSequencerView"
import { useStores } from "../../../hooks/useStores"
import type { LocalizationKey } from "../../../localize/useLocalization"
import {
  blocked,
  buildModel,
  contextFor,
  type Locks,
  type Option,
  type WheelTab,
} from "./shared/metrics"
import { movement } from "./voiceLeading"

const metricAtom = atom<Record<string, string>>({})

type Draft = {
  patch: PatchJSON
  index: number
  anchor: readonly number[]
  notes: readonly number[]
}

export function useMorph(
  patch: PatchJSON,
  selected: number,
  tab: WheelTab | undefined,
  busy: boolean,
) {
  const [memory, setMemory] = useAtom(metricAtom)
  const metric =
    tab?.metrics.find((m) => m.id === memory[tab.id]) ??
    tab?.metrics[0] ??
    movement
  const [locks, setLocks] = useState<Locks>({ bass: false, pitches: false })
  const [compare, setCompare] = useState(false)
  const [draftMessage, setMessage] = useState<LocalizationKey | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const { replaceStepNotes } = usePatchEditor()
  const { player, recorder, sequencerStore } = useStores()
  const active = !!tab && !busy && patch.steps[selected].state === "normal"
  const valid = active && draft?.index === selected && draft.patch === patch
  useEffect(() => {
    if (draft && !valid) setDraft(null)
  }, [draft, valid])
  useEffect(() => {
    if (!valid) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDraft(null)
        setMessage(null)
      }
    }
    window.addEventListener("keydown", cancel)
    return () => window.removeEventListener("keydown", cancel)
  }, [valid])

  // biome-ignore lint/correctness/useExhaustiveDependencies: A different step or rule ends the route preview.
  useEffect(() => {
    setCompare(false)
    setMessage(null)
  }, [selected, patch])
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
  const model = useMemo(
    () =>
      tab
        ? buildModel(metric, baseline, patch, locks, original)
        : { options: [], ring: 1, floor: 0 },
    [tab, metric, baseline, patch, locks, original],
  )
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
  const context = contextFor(steps, selected, candidate, compare)
  const comparingJump = compare && context.jump !== null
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
    if (!canEdit()) return false
    const reason =
      blocked(original[index], notes, locks, patch.maxNotesPerStep) ??
      metric.blocked?.(contextFor(baseline, index, patch), notes, locks) ??
      null
    setMessage(reason)
    if (reason) return false
    const unchanged =
      notes.length === original[index].length &&
      notes.every((n, i) => n === original[index][i])
    setDraft(unchanged ? null : { patch, index, notes, anchor })
    return true
  }
  return {
    ...model,
    context,
    tab,
    locks,
    comparingJump,
    draftMessage,
    setMessage,
    toggleJump: () => setCompare(!compare),
    changeLocks: (next: Locks) => {
      const reason = blocked(
        original[selected],
        steps[selected],
        next,
        patch.maxNotesPerStep,
      )
      setMessage(reason)
      if (reason) return
      if (valid) setDraft({ ...draft, anchor: draft.notes })
      setLocks(next)
    },
    original,
    steps,
    metric,
    candidate,
    active,
    changed: valid,
    selectMetric: (next: string) => {
      if (!tab) return
      setMessage(null)
      if (valid) setDraft({ ...draft, anchor: draft.notes })
      setMemory({ ...memory, [tab.id]: next })
    },
    moveNote: (notes: readonly number[]) => update(selected, notes, notes),
    preview: (index: number, option: Option) => {
      update(index, option.notes, baseline[index])
    },
    cancel: () => {
      setMessage(null)
      setDraft(null)
    },
    apply: () => {
      if (!valid || !canEdit()) return
      setMessage(null)
      replaceStepNotes(selected, candidate.steps[selected].notes)
      setDraft(null)
    },
  }
}

export type MorphEditor = ReturnType<typeof useMorph>
