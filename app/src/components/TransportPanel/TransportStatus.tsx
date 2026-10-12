import { FC, useEffect, useRef, useState } from "react"
import { usePlayer } from "../../hooks/usePlayer"
import { useRecorder } from "../../hooks/useRecorder"
import { useFormat } from "../../localize/useLocalization"

/**
 * Says the transport's changes out loud for screen readers: playing,
 * paused, stopped, and recording armed (and on which step) or not (WCAG
 * 4.1.3, #303). Play and Record change only their buttons' names and
 * presses, which a screen reader doesn't read out unless it's on them,
 * and the keyboard shortcuts change them from anywhere.
 *
 * One polite region, mounted with the app and empty until the first change:
 * a region that appears along with its text is often not read. Nothing is
 * said for the state the app starts in. No role, so it isn't another
 * `status` beside the toast's.
 */
export const TransportStatus: FC = () => {
  const { isPlaying, isPaused } = usePlayer()
  const { isRecording, target } = useRecorder()
  const format = useFormat()
  const [message, setMessage] = useState("")

  const transport = !isPlaying ? "stopped" : isPaused ? "paused" : "playing"
  const was = useRef({ transport, isRecording })
  useEffect(() => {
    const before = was.current
    was.current = { transport, isRecording }
    if (isRecording !== before.isRecording) {
      setMessage(
        isRecording
          ? format("sequencer-transport-recording", { step: target + 1 })
          : format("sequencer-transport-recording-off"),
      )
    } else if (transport !== before.transport) {
      setMessage(format(`sequencer-transport-${transport}`))
    }
    // the target moves on with each note recorded: not news worth a word
  }, [transport, isRecording, target, format])

  return (
    <div className="sr-only" aria-live="polite" data-transport-status>
      {message}
    </div>
  )
}
