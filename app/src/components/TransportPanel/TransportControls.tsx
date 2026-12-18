import { stepCount } from "@midiseq/core"
import { FC, ReactNode } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useAuditioned } from "../../hooks/useAuditioned"
import { useMIDIDevice } from "../../hooks/useMIDIDevice"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import { usePlayer } from "../../hooks/usePlayer"
import { useRecorder } from "../../hooks/useRecorder"
import { useSelectedStep } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { usePlatformUI } from "../../platform/PlatformUI"
import { ToolbarButton, ToolbarButtonProps } from "../ui/Button"
import { cn } from "../ui/cn"
import {
  AlertOutlineIcon,
  PauseIcon,
  PlayIcon,
  RecordIcon,
  StopIcon,
} from "../ui/mdi"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"
import { ClockCounter } from "./ClockCounter"
import { PlayStepIcon } from "./PlayStepIcon"
import { SignatureControl } from "./SignatureControl"
import { StopStepIcon } from "./StopStepIcon"

/**
 * A transport button: its glyph and name, or with `compact` the glyph alone,
 * named for screen readers and in a tooltip. With `text` it shows that word
 * beside the glyph at either size (a short word for the longer `label`,
 * which stays its accessible name and tooltip).
 */
const TransportButton: FC<
  ToolbarButtonProps & {
    icon: ReactNode
    label: string
    compact: boolean
    text?: string
    /** classes for the word, e.g. to hide it where the bar has no room */
    textClassName?: string
  }
> = ({ icon, label, compact, text, textClassName, ...props }) =>
  text !== undefined ? (
    <Tooltip content={label}>
      <ToolbarButton type="button" aria-label={label} {...props}>
        {icon}
        <span className={textClassName}>{text}</span>
      </ToolbarButton>
    </Tooltip>
  ) : compact ? (
    <Tooltip content={label}>
      <ToolbarButton type="button" aria-label={label} round {...props}>
        {icon}
      </ToolbarButton>
    </Tooltip>
  ) : (
    <ToolbarButton type="button" {...props}>
      {icon}
      {label}
    </ToolbarButton>
  )

// A host's tempo is fractional (123.45): two decimals at most, none for a
// whole number (120, not 120.00).
const shownTempo = (bpm: number) => Number(bpm.toFixed(2))

// On a `phone`, closer together, the tempo a bare number, its field the
// narrower for it, so the bar fits a 320 px window while playing.
export const TransportControls: FC<{
  compact?: boolean
  phone?: boolean
  // out of sight and out of reach, keeping its place in the bar: while the
  // Settings dialog is open over the app
  hidden?: boolean
}> = ({ compact = false, phone = false, hidden = false }) => {
  const { isPlaying, isPaused, play, pause, stop, panic } = usePlayer()
  const { hostTransport, ownPlay } = usePlatformUI()
  const { isRecording, toggleRecording } = useRecorder()
  const { editSequencer } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const tempo = usePatchSelector((patch) => patch.tempo)
  const size = usePatchSelector((patch) => patch.size)
  const { player, recorder, midiTransport } = useStores()
  // inside a host, the host's signature plays (#457): shown, not edited
  const hostSignature = useMobxGetter(player, "hostMeter")
  // and so does the host's tempo (#468): null until its first snapshot
  const hostTempo = useMobxGetter(player, "hostTempo")
  // the host's own play (#473): the sequence may play on native's clock
  const hostPlaying = useMobxGetter(player, "hostPlaying")
  const { clock } = useMIDIDevice()
  const syncStatus = useMobxGetter(midiTransport, "status")
  const [selected] = useSelectedStep()
  const auditioned = useAuditioned()
  // the step selected, as the grid shows it within the sequence's size
  const step = Math.min(selected, stepCount(size) - 1)
  // Pause in Play's place while the sequence moves; Play then plays on
  const running = isPlaying && !isPaused

  return (
    <div
      data-transport-controls
      className={cn(
        "flex items-center",
        phone ? "gap-label" : "gap-group",
        hidden && "invisible",
      )}
    >
      <ClockCounter phone={phone} />
      {hostTransport && hostPlaying && (
        // read only: the host's state; its Play takes over own play (#473).
        // Shown only while it plays: a stopped host is the bar without it
        // (#571), not words
        <Tooltip content={localized["sequencer-host-transport"]}>
          <output
            aria-label={localized["sequencer-host-transport"]}
            className="flex items-center gap-1 text-body text-fg-secondary"
          >
            <PlayIcon size={16} />
            {/* a phone's bar has no room for the words at 320 px: icon
                only, the state still read out */}
            <span className={cn(phone && "sr-only")}>
              {localized["sequencer-host-playing"]}
            </span>
          </output>
        </Tooltip>
      )}
      {/* Stop's place: all notes off through the host's MIDI out (R6) */}
      {hostTransport && (
        <TransportButton
          compact={compact}
          icon={<AlertOutlineIcon size={16} />}
          label={localized["sequencer-all-notes-off"]}
          text={localized["sequencer-panic"]}
          // #571 wants the word wherever the button is. The plug-in window
          // goes down to 400 px (plugin/config.h), where a phone's bar holds
          // "Panic" with 4 px to spare and a longer word ("Panique",
          // "パニック") not at all; at 320 px even "Panic" runs the bar to
          // 344 px. So in that bar the word shows from 28rem (448 px) up
          // (34 px to spare there), and below it the button is its icon,
          // still named for a reader.
          textClassName={phone ? "max-[28rem]:hidden" : undefined}
          onClick={panic}
        />
      )}
      {/* Own play (#473): with the host stopped, Play and Stop run the
          sequence on native's clock; off while the host plays, and Play
          while record is armed, as the host's Play is then */}
      {hostTransport && ownPlay && !hostPlaying && isPlaying && (
        <TransportButton
          compact={compact}
          icon={<StopIcon size={16} />}
          label={localized["sequencer-stop"]}
          onClick={stop}
        />
      )}
      {hostTransport && ownPlay && !hostPlaying && !isPlaying && (
        <TransportButton
          compact={compact}
          icon={<PlayIcon size={16} />}
          label={localized["sequencer-play"]}
          stateInLabel
          disabled={isRecording}
          onClick={() => play(step)}
        />
      )}
      {/* to Play's left, so Play stays where it was */}
      {!hostTransport && isPlaying && (
        <TransportButton
          compact={compact}
          icon={<StopIcon size={16} />}
          label={localized["sequencer-stop"]}
          onClick={stop}
        />
      )}
      {!hostTransport && (
        <TransportButton
          compact={compact}
          icon={running ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          label={localized[running ? "sequencer-pause" : "sequencer-play"]}
          active={running}
          stateInLabel
          disabled={clock.followTempo && clock.followTransport && !running}
          onClick={running ? pause : () => play(step)}
        />
      )}
      {/* sounds the step selected as Audition step's copy of it does; off
          while the sequence plays, as auditioning is. A phone's bar drops
          it then, Stop taking its room, so the bar is no wider playing */}
      {!(phone && isPlaying) && (
        <TransportButton
          compact={compact}
          icon={
            auditioned === null ? (
              <PlayStepIcon size={16} />
            ) : (
              <StopStepIcon size={16} />
            )
          }
          // named for what a press does: Stop step while the step sounds
          label={
            localized[
              auditioned === null
                ? "sequencer-play-step"
                : "sequencer-play-step-stop"
            ]
          }
          disabled={isPlaying || step < 0}
          // while a step sounds from a click, it stops it
          onClick={() => {
            if (auditioned !== null) {
              player.stopPreview()
              return
            }
            player.previewStep(step)
            recorder.setTarget(step)
          }}
        />
      )}
      <TransportButton
        compact={compact}
        icon={<RecordIcon size={16} />}
        label={localized["sequencer-record"]}
        accent="record"
        active={isRecording}
        // a take starts on the step selected, as Play does
        onClick={() => {
          if (!isRecording) {
            recorder.setTarget(step)
          }
          toggleRecording()
        }}
      />
      <div className={phone ? "w-[4.75rem] [&_input]:px-0" : "w-32"}>
        {hostTransport ? (
          // The host's tempo plays, so editing the patch's would do nothing.
          // Until the first snapshot, the patch's (a file keeps it for the
          // browser app; this never writes it).
          <output
            aria-label={localized["sequencer-tempo"]}
            className="flex h-full items-center justify-center font-mono text-body text-fg-secondary"
          >
            {phone
              ? shownTempo(hostTempo ?? tempo)
              : format("sequencer-bpm-value", {
                  bpm: shownTempo(hostTempo ?? tempo),
                })}
          </output>
        ) : clock.followTempo ? (
          <output
            aria-label={localized["sequencer-tempo"]}
            title={localized[`sequencer-sync-${syncStatus}`]}
            className="flex items-center justify-center gap-1 font-mono text-body text-fg-secondary"
          >
            <span className="text-tiny">MIDI</span>
            {tempo}
          </output>
        ) : (
          <Stepper
            label={localized["sequencer-tempo"]}
            value={tempo}
            min={20}
            max={400}
            format={(value) =>
              phone
                ? String(value)
                : format("sequencer-bpm-value", { bpm: value })
            }
            // typing "96", "96 BPM" or "96.4" all mean the same thing
            parse={(text) => {
              const number = Number.parseFloat(text.replace(/[^0-9.]/g, ""))
              return Number.isFinite(number) ? Math.round(number) : null
            }}
            onChange={(tempo) => editSequencer({ tempo }, "tempo")}
          />
        )}
      </div>
      {/* the song's time signature (#457); a phone's bar drops it while
          playing, as it does Play step, so the bar is no wider then */}
      {!(phone && isPlaying) && (
        <SignatureControl phone={phone} host={hostSignature} />
      )}
    </div>
  )
}
