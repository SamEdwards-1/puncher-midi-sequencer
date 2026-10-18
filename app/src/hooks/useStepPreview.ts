import { previewsAlike, StepIndex, StepNote, VoiceIndex } from "@midiseq/core"
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { ShownStepPreview } from "../services/StepWork"
import { useAccentAmount } from "./useAccentAmount"
import { useMobxSelector } from "./useMobxSelector"
import { usePatchSelector } from "./usePatch"
import { useStores } from "./useStores"

const sameLive = (a: ShownStepPreview | null, b: ShownStepPreview | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.notes === b.notes &&
    a.collisions === b.collisions &&
    a.dots === b.dots &&
    a.revision === b.revision &&
    a.roundId === b.roundId &&
    a.voiceDots === b.voiceDots)

/**
 * What a step plays, and the dot each voice has come round to as it lands:
 * as the sequence plays it this time round while it sounds, and otherwise
 * as it plays the first time the sequence reaches it. Voices free of the
 * steps come to a step at a different point in their patterns each time
 * round, so the notes of one time are not another's. The first time is
 * shared by everything showing the step, and made only while the step is
 * not sounding.
 */
export function useStepPreview(step: StepIndex): ShownStepPreview {
  // the patch as far as a preview hears it, so an edit none would hear —
  // the tempo, say — passes this by
  const patch = usePatchSelector((patch) => patch, [], previewsAlike)
  const { player, stepWork } = useStores()
  const { accentAmount } = useAccentAmount()
  // woken by the rounds on this step, and not by those on the others
  const live = useMobxSelector(
    () => {
      const round = player.roundNotes
      return round?.step === step && player.voiceDots !== null
        ? {
            notes: round.notes,
            collisions: round.collisions,
            dots: round.dots,
            revision: round.revision,
            roundId: round.id,
            voiceDots: player.voiceDots,
          }
        : null
    },
    [player, step],
    sameLive,
  )
  useSyncExternalStore(stepWork.subscribe, stepWork.snapshot)
  useEffect(() => {
    if (live === null) stepWork.requestPreview(patch, step, accentAmount)
  }, [stepWork, patch, step, accentAmount, live])
  return live ?? stepWork.readPreview(patch, step, accentAmount)
}

const NO_NOTES: StepNote[] = []

/**
 * A disabled voice's notes on a step, as it would play them were it on, so
 * its velocity lane has notes to show and to edit: from a preview of the
 * patch with that voice switched on, of which only its own notes are true.
 * The others' can differ, as an enabled voice draws on the shared random
 * numbers. None for an enabled voice, or none chosen.
 *
 * StepWork waits on one preview at a time, a newer request replacing the
 * one waiting, so this one is a spare request, asked again as each preview
 * lands: it never pushes out the step's own. Until it lands, the voice's
 * last notes on the step stay.
 */
export function useDisabledVoiceNotes(
  step: StepIndex,
  voice: VoiceIndex | null,
): StepNote[] {
  const patch = usePatchSelector((patch) => patch, [], previewsAlike)
  const { stepWork } = useStores()
  const { accentAmount } = useAccentAmount()
  const landed = useSyncExternalStore(stepWork.subscribe, stepWork.snapshot)
  const switchedOn = useMemo(
    () =>
      voice === null || patch.voices[voice].enabled
        ? null
        : {
            ...patch,
            voices: patch.voices.map((each, index) =>
              index === voice ? { ...each, enabled: true } : each,
            ),
          },
    [patch, voice],
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again as each preview lands, which may have freed the queue
  useEffect(() => {
    if (switchedOn !== null)
      stepWork.requestSparePreview(switchedOn, step, accentAmount)
  }, [stepWork, switchedOn, step, accentAmount, landed])
  const last = useRef<{
    step: StepIndex
    voice: VoiceIndex
    notes: StepNote[]
  }>(null)
  if (switchedOn === null || voice === null) {
    return NO_NOTES
  }
  const found = stepWork.findPreview(switchedOn, step, accentAmount)
  if (found !== undefined) {
    last.current = {
      step,
      voice,
      notes: found.notes.filter((note) => note.voice === voice),
    }
  }
  return last.current?.step === step && last.current.voice === voice
    ? last.current.notes
    : NO_NOTES
}
