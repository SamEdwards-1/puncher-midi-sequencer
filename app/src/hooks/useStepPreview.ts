import {
  PatchJSON,
  previewsAlike,
  StepIndex,
  StepNote,
  VoiceIndex,
} from "@midiseq/core"
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import type { PreparedStepPreview } from "../services/previewResult"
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

// Whether a disabled voice could play anything on the step: a step with
// notes, not a rest, and a disabled voice with a dot on. Most patches have
// disabled voices (a new one, all but the first), so the spare preview below
// is skipped wherever it could only come back empty.
const disabledMayPlay = (
  patch: PatchJSON,
  step: StepIndex,
  muted: readonly VoiceIndex[],
) => {
  const { notes, state } = patch.steps[step]
  return (
    notes.length > 0 &&
    state !== "rest" &&
    patch.voices.some(
      ({ enabled, pattern }, voice) =>
        (!enabled || muted.includes(voice as VoiceIndex)) &&
        pattern.some(({ on }) => on),
    )
  )
}

/**
 * The disabled voices' notes on a step, as they would play them were they
 * on, for the roll to outline: from a preview of the patch with every voice
 * switched on, of which only the disabled voices' notes are taken. (The
 * enabled voices' can differ there, as each voice switched on draws on the
 * shared random numbers.) As that patch has every voice on, muting or
 * unmuting one asks for no new preview, only a new choice of its notes.
 *
 * StepWork waits on one preview at a time, a newer request replacing the
 * one waiting, so this one is a spare request, asked again as each preview
 * lands: it never pushes out the step's own. Until it lands, the step's
 * last such notes stay.
 */
export function useDisabledVoiceNotes(step: StepIndex): StepNote[] {
  const patch = usePatchSelector((patch) => patch, [], previewsAlike)
  const { stepWork, player } = useStores()
  const muted = useMobxSelector(() => player.mutedVoices, [player])
  const { accentAmount } = useAccentAmount()
  const landed = useSyncExternalStore(stepWork.subscribe, stepWork.snapshot)
  const switchedOn = useMemo(
    () =>
      !disabledMayPlay(patch, step, muted)
        ? null
        : {
            ...patch,
            voices: patch.voices.map((each) =>
              each.enabled ? each : { ...each, enabled: true },
            ),
          },
    [patch, step, muted],
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again as each preview lands, which may have freed the queue
  useEffect(() => {
    if (switchedOn !== null)
      stepWork.requestSparePreview(switchedOn, step, accentAmount)
  }, [stepWork, switchedOn, step, accentAmount, landed])
  // the notes taken, kept with what they were taken from, so a render that
  // changes neither hands back the same array
  const last = useRef<{
    step: StepIndex
    off: string
    found: PreparedStepPreview
    notes: StepNote[]
  }>(null)
  if (switchedOn === null) {
    return NO_NOTES
  }
  const off = patch.voices
    .flatMap(({ enabled }, voice) =>
      enabled && !muted.includes(voice as VoiceIndex) ? [] : [voice],
    )
    .join()
  const found = stepWork.findPreview(switchedOn, step, accentAmount)
  if (
    found !== undefined &&
    (last.current?.found !== found || last.current.off !== off)
  ) {
    last.current = {
      step,
      off,
      found,
      notes: found.notes.filter(
        (note) =>
          !patch.voices[note.voice].enabled || muted.includes(note.voice),
      ),
    }
  }
  return last.current?.step === step && last.current.off === off
    ? last.current.notes
    : NO_NOTES
}
