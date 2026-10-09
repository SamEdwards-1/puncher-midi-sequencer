import PauseIcon from "mdi-react/PauseIcon"
import PlayIcon from "mdi-react/PlayIcon"
import RecordIcon from "mdi-react/RecordIcon"
import StopIcon from "mdi-react/StopIcon"
import { FC, ReactNode } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { usePlayer } from "../../hooks/usePlayer"
import { useRecorder } from "../../hooks/useRecorder"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { ToolbarButton, ToolbarButtonProps } from "../ui/Button"
import { cn } from "../ui/cn"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"

/**
 * A transport button: its glyph and name, or with `compact` the glyph alone,
 * named for screen readers and in a tooltip.
 */
const TransportButton: FC<
  ToolbarButtonProps & { icon: ReactNode; label: string; compact: boolean }
> = ({ icon, label, compact, ...props }) =>
  compact ? (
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

// On a `phone`, closer together, the tempo a bare number, its field the
// narrower for it, so the bar fits a 320 px window while playing.
export const TransportControls: FC<{ compact?: boolean; phone?: boolean }> = ({
  compact = false,
  phone = false,
}) => {
  const { isPlaying, isPaused, play, pause, stop } = usePlayer()
  const { isRecording, toggleRecording } = useRecorder()
  const { editSequencer } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const tempo = usePatchSelector((patch) => patch.tempo)
  // Pause in Play's place while the sequence moves; Play then plays on
  const running = isPlaying && !isPaused

  return (
    <div className={cn("flex items-center", phone ? "gap-label" : "gap-group")}>
      {/* to Play's left, so Play stays where it was */}
      {isPlaying && (
        <TransportButton
          compact={compact}
          icon={<StopIcon size={16} />}
          label={localized["sequencer-stop"]}
          onClick={stop}
        />
      )}
      <TransportButton
        compact={compact}
        icon={running ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
        label={localized[running ? "sequencer-pause" : "sequencer-play"]}
        active={running}
        onClick={running ? pause : play}
      />
      <TransportButton
        compact={compact}
        icon={<RecordIcon size={16} />}
        label={localized["sequencer-record"]}
        accent="record"
        active={isRecording}
        onClick={toggleRecording}
      />
      <div className={phone ? "w-[5.5rem]" : "w-32"}>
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
      </div>
    </div>
  )
}
