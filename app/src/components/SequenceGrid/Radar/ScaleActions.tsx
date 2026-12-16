import { noteNumberToName, ScaleJSON } from "@midiseq/core"
import { useMemo, useState } from "react"
import { usePatchEditor } from "../../../actions/patch"
import { usePatch } from "../../../hooks/usePatch"
import {
  useSelectedVoice,
  useStepSelection,
} from "../../../hooks/useSequencerView"
import { useStores } from "../../../hooks/useStores"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { scaleLabel } from "../../../theory/scales"
import { Choices } from "../../Strip/Strip"
import { Button, ButtonGroup, ToolbarButton } from "../../ui/Button"
import { PlayIcon, StopIcon } from "../../ui/mdi"
import { ScaleScope, scaleCandidate } from "./scaleApplication"
import { useRadarAudition } from "./useRadarAudition"

export function ScaleActions({
  scale,
  busy,
  follow,
  onFollow,
}: {
  scale: ScaleJSON | null
  busy: boolean
  follow: boolean
  onFollow: (value: boolean) => void
}) {
  const patch = usePatch()
  const selection = useStepSelection(patch.size)
  const [currentVoice] = useSelectedVoice()
  const [scope, setScope] = useState<ScaleScope>("sequence")
  const [voices, setVoices] = useState<number[]>([currentVoice])
  const { editSequencer } = usePatchEditor()
  const { player, recorder, sequencerStore } = useStores()
  const text = useLocalization()
  const format = useFormat()
  const candidate = useMemo(
    () => scaleCandidate(patch, scale, scope, selection, voices, follow),
    [patch, scale, scope, selection, voices, follow],
  )
  const playable = useMemo(
    () =>
      selection.filter(
        (i) =>
          patch.steps[i]?.state === "normal" && patch.steps[i].notes.length,
      ),
    [patch, selection],
  )
  const enabled = !busy && !!candidate && candidate !== patch
  const audition = useRadarAudition(enabled ? candidate : null, playable)
  const apply = () => {
    if (
      !enabled ||
      !candidate ||
      sequencerStore.patch !== patch ||
      player.isPlaying ||
      recorder.isRecording
    )
      return
    audition.stop()
    if (scope === "steps") editSequencer({ steps: candidate.steps })
    else if (scope === "voices") {
      editSequencer({ voices: candidate.voices })
      onFollow(false)
    } else editSequencer({ scale: candidate.scale })
  }
  const label = (value: ScaleJSON | null) =>
    !value || value.name === "chromatic"
      ? text["sequencer-scale-chromatic"]
      : scaleLabel(value, format)
  const changes =
    candidate && scope === "steps"
      ? selection.flatMap((i) => {
          const step = candidate.steps[i]
          if (step === patch.steps[i]) return []
          const moves = step.notes.flatMap((n, k) => {
            const old = patch.steps[i].notes[k]
            return n === old
              ? []
              : [noteNumberToName(old) + " → " + noteNumberToName(n)]
          })
          return [
            <div key={i}>
              {format("sequencer-step-number", {
                step: String(i + 1).padStart(2, "0"),
              })}{" "}
              · <bdi dir="ltr">{moves.join(", ")}</bdi>
            </div>,
          ]
        })
      : []
  return (
    <div className="scale-actions grid min-w-0 gap-2 border-t border-divider pt-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-fg-secondary">{text["wheel-target"]}</span>
        <Choices<ScaleScope>
          label={text["wheel-target"]}
          value={scope}
          onPick={setScope}
          options={[
            { value: "sequence", text: text["sequencer-sequence"] },
            { value: "steps", text: text["sequencer-step-selection-edits"] },
            { value: "voices", text: text["wheel-voices"] },
          ]}
        />
      </div>
      {scope === "sequence" && (
        <span>
          {label(patch.scale)} → {label(scale)}
        </span>
      )}
      {scope === "steps" && (
        <div aria-live="polite" className="grid gap-1">
          <div>
            {format("sequencer-steps-count", { count: selection.length })} ·{" "}
            {label(scale)}
          </div>
          {changes.length > 0 && (
            <div className="max-h-24 overflow-y-auto font-mono">{changes}</div>
          )}
          {candidate === null && (
            <p className="text-error">{text["wheel-no-room"]}</p>
          )}
          {candidate === patch && (
            <p className="text-fg-secondary">{text["wheel-unchanged"]}</p>
          )}
        </div>
      )}
      {scope === "voices" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ButtonGroup aria-label={text["sequencer-voices"]}>
              {patch.voices.map((_, i) => {
                const picked = voices.includes(i)
                const name = text["sequencer-voice"] + " " + (i + 1)
                return (
                  <Button
                    // biome-ignore lint/suspicious/noArrayIndexKey: Voice numbers are fixed and channels can repeat.
                    key={i}
                    size="icon"
                    aria-label={name}
                    title={name}
                    active={picked}
                    aria-pressed={picked}
                    onClick={() =>
                      setVoices(
                        picked ? voices.filter((v) => v !== i) : [...voices, i],
                      )
                    }
                  >
                    {i + 1}
                  </Button>
                )
              })}
            </ButtonGroup>
            <Button
              size="sm"
              active={follow}
              aria-pressed={follow}
              onClick={() => onFollow(!follow)}
            >
              {text["wheel-follow"]}
            </Button>
          </div>
          <div aria-live="polite">
            {patch.voices.map(
              (voice, i) =>
                voices.includes(i) && (
                  <div
                    className="flex flex-wrap justify-between gap-1"
                    // biome-ignore lint/suspicious/noArrayIndexKey: Voice numbers are fixed and channels can repeat.
                    key={i}
                  >
                    <span>
                      {text["sequencer-voice"]} {i + 1} ·{" "}
                      {voice.scale
                        ? label(voice.scale)
                        : text["sequencer-sequence"]}{" "}
                      → {follow ? text["sequencer-sequence"] : label(scale)}
                    </span>
                    <span className="text-fg-secondary">
                      {text["sequencer-scale-fit"]} ·{" "}
                      {text[`sequencer-scale-fit-${voice.transposeFit}`]}
                    </span>
                  </div>
                ),
            )}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <ToolbarButton
          type="button"
          disabled={!enabled || !playable.length}
          onClick={() => (audition.playing ? audition.stop() : audition.play())}
        >
          {audition.playing ? <StopIcon size={16} /> : <PlayIcon size={16} />}
          {audition.playing ? text["sequencer-stop"] : text["wheel-audition"]}
        </ToolbarButton>
        <Button primary size="sm" disabled={!enabled} onClick={apply}>
          {scope === "sequence"
            ? text["wheel-apply"]
            : scope === "steps"
              ? text["wheel-apply-steps"]
              : text["wheel-apply-voices"]}
        </Button>
      </div>
    </div>
  )
}
