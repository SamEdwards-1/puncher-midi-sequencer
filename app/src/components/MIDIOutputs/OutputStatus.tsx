import { FC, useEffect, useRef, useState } from "react"
import { useMIDIDevice } from "../../hooks/useMIDIDevice"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePlayer } from "../../hooks/usePlayer"
import { useRecorder } from "../../hooks/useRecorder"
import { useStores } from "../../hooks/useStores"
import { docsPath } from "../../localize/localization"
import {
  Language,
  Localized,
  useCurrentLanguage,
  useLocalization,
} from "../../localize/useLocalization"
import { Toast, ToastAction, ToastLink, ToastTone } from "../ui/Toast"

// The docs' list of browsers with Web MIDI, and what to do in Safari, in
// the reader's language
const browserSupportUrl = (language: Language) =>
  `https://www.punchermidi.app${docsPath(language, "/docs/introduction")}#browser-support`

/**
 * Why nothing is happening, said in a toast rather than inside the
 * settings. Recording with no input ticked, a sequence with nowhere to play
 * and a SoundFont still loading all look exactly like a broken sequencer from
 * the outside. So does a browser without Web MIDI, which can't reach a single
 * port.
 */
export const OutputStatus: FC = () => {
  const { synthStore, recorder, settingsTab, platform } = useStores()
  // the plugin's MIDI is the host's: no Web MIDI to lack, nothing to route,
  // and its recording input is the host track's, not a port to tick (#470)
  const browser = platform === "browser"
  const state = useMobxGetter(synthStore ?? undefined, "state")
  const error = useMobxGetter(synthStore ?? undefined, "error")
  const recordingError = useMobxGetter(recorder, "recordingError")
  const { isSupported, outputNames, inputNames } = useMIDIDevice()
  const { isRecording } = useRecorder()
  const { isPlaying } = usePlayer()
  const localized = useLocalization()
  const language = useCurrentLanguage()
  // dismissed until it's something else that's wrong, or play is pressed
  // with it still wrong
  const [dismissed, setDismissed] = useState<string | null>(null)
  useEffect(() => {
    if (isPlaying) {
      setDismissed(null)
    }
  }, [isPlaying])
  // the browser won't change while the app is open, so once is enough
  const [unsupportedDismissed, setUnsupportedDismissed] = useState(false)

  const routed =
    outputNames.all.length > 0 ||
    outputNames.voices.some((name) => name !== null)

  const kind =
    browser && !isSupported && !unsupportedDismissed
      ? "midi-unsupported"
      : recordingError !== null
        ? "recording-error"
        : browser && isRecording && inputNames.length === 0
          ? "no-input"
          : state === "loading"
            ? "synth-loading"
            : state === "error"
              ? "synth-error"
              : routed || !browser
                ? null
                : "no-output"

  const open = kind !== null && kind !== dismissed
  // what it said last, kept while it slides away
  const last = useRef(kind)
  if (open) {
    last.current = kind
  }
  // Rendered even before there is anything to say, so the toast's live
  // regions are in place before the first message arrives in them (#303).
  const shown = last.current

  // nothing routed is as good as broken: play and nothing happens
  const tone: ToastTone =
    shown === null || shown === "synth-loading"
      ? "info"
      : shown === "no-input" || shown === "midi-unsupported"
        ? "warning"
        : "error"

  return (
    <Toast
      open={open}
      tone={tone}
      loading={kind === "synth-loading"}
      action={
        shown === "no-output" ? (
          <ToastAction onClick={() => settingsTab.show("midi")}>
            <Localized name="sequencer-status-open-settings" />
          </ToastAction>
        ) : shown === "midi-unsupported" ? (
          <ToastLink href={browserSupportUrl(language)}>
            <Localized name="sequencer-midi-unsupported-browsers" />
          </ToastLink>
        ) : undefined
      }
      title={recordingError ?? undefined}
      dismissLabel={localized["sequencer-status-dismiss"]}
      onDismiss={() =>
        shown === "midi-unsupported"
          ? setUnsupportedDismissed(true)
          : setDismissed(shown)
      }
    >
      {shown === null ? null : shown === "midi-unsupported" ? (
        <Localized name="sequencer-midi-unsupported-toast" />
      ) : shown === "recording-error" ? (
        recordingError
      ) : shown === "no-input" ? (
        <Localized name="sequencer-no-input" />
      ) : shown === "synth-loading" ? (
        <Localized name="sequencer-synth-loading" />
      ) : shown === "synth-error" ? (
        <>
          <Localized name="sequencer-synth-error" /> {error}
        </>
      ) : (
        <Localized name="sequencer-no-output" />
      )}
    </Toast>
  )
}
