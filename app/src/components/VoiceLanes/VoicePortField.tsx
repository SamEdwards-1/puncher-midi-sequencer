/**
 * A voice's MIDI out port, chosen from its own settings (#572): the same
 * setting as Settings → MIDI, read and written through the platform's
 * `useVoicePorts` (platform/PlatformUI.tsx) so this stays one component for
 * the browser's Web MIDI outputs and the plug-in's voice ports. In the strip
 * it is a button between the instrument and the channel, lit while a port is
 * chosen (named in its tooltip and description), opening a small panel with
 * the one field; in ⋯'s panel and a phone's sheet it is a row, the field
 * itself.
 */
import { VoiceIndex } from "@midiseq/core"
import { FC, useEffect, useId, useRef, useState } from "react"
import { useLocalization } from "../../localize/useLocalization"
import { usePlatformUI, type VoicePortChoices } from "../../platform/PlatformUI"
import { StripPanel, StripPlain } from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { DotsVerticalIcon } from "../ui/mdi"
import { Select } from "../ui/Select"

const PortSelect: FC<{
  voiceIndex: VoiceIndex
  ports: VoicePortChoices
  className?: string
}> = ({ voiceIndex, ports, className }) => {
  const localized = useLocalization()
  const { refresh } = ports
  // the choices are read again as they show
  useEffect(() => refresh?.(), [refresh])
  return (
    <Select
      aria-label={localized["sequencer-voice-port"]}
      className={cn("min-w-0", className)}
      value={ports.chosen[voiceIndex] ?? ""}
      onChange={(event) =>
        ports.choose(
          voiceIndex,
          event.target.value === "" ? null : event.target.value,
        )
      }
    >
      <option value="">{localized["sequencer-output-none"]}</option>
      {ports.ports.map(({ name, label }) => (
        <option key={name} value={name}>
          {label}
        </option>
      ))}
    </Select>
  )
}

/** The field, where the platform has voice ports to choose from. */
export const VoicePortField: FC<{
  voiceIndex: VoiceIndex
  layout: "strip" | "panel" | "sheet"
}> = (props) => {
  const { useVoicePorts } = usePlatformUI()
  // the slot is the platform's, the same for the whole session, so the hook
  // it holds is always called or never
  return useVoicePorts === null ? null : (
    <PortField {...props} usePorts={useVoicePorts} />
  )
}

const PortField: FC<{
  voiceIndex: VoiceIndex
  usePorts: () => VoicePortChoices
  layout: "strip" | "panel" | "sheet"
}> = ({ voiceIndex, usePorts, layout }) => {
  const ports = usePorts()
  const localized = useLocalization()
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLDivElement>(null)
  const describedBy = useId()
  const label = localized["sequencer-voice-port"]
  const chosen = ports.chosen[voiceIndex] ?? null
  // a chosen port is shown by the name it is listed under
  const chosenName =
    chosen === null
      ? null
      : (ports.ports.find(({ name }) => name === chosen)?.label ?? chosen)

  if (layout !== "strip") {
    return (
      <StripPlain label={label} sheet>
        <PortSelect voiceIndex={voiceIndex} ports={ports} />
      </StripPlain>
    )
  }
  return (
    <div ref={field} className="relative flex items-end">
      <IconButton
        aria-label={label}
        aria-describedby={chosenName === null ? undefined : describedBy}
        title={chosenName ?? label}
        aria-haspopup="dialog"
        aria-expanded={open}
        active={open || chosenName !== null}
        className={cn(
          "h-7 w-7",
          open || chosenName !== null
            ? "bg-theme text-on-surface"
            : "bg-background-secondary",
        )}
        // a press on it while its panel is open is the panel's to close,
        // not a press outside that closes it for the click to reopen it
        onPointerDown={(event) => {
          if (open) event.stopPropagation()
        }}
        onClick={() => setOpen(!open)}
        data-voice-port
      >
        <DotsVerticalIcon size={16} aria-hidden="true" />
      </IconButton>
      {chosenName !== null && (
        <span id={describedBy} className="sr-only">
          {chosenName}
        </span>
      )}
      {open && (
        <StripPanel
          label={label}
          // wide enough for its name beside the field, not the button's width
          className="left-0 w-max min-w-64"
          onClose={(refocus) => {
            setOpen(false)
            if (refocus)
              field.current
                ?.querySelector<HTMLElement>("[data-voice-port]")
                ?.focus()
          }}
        >
          <StripPlain label={label} sheet>
            <PortSelect voiceIndex={voiceIndex} ports={ports} />
          </StripPlain>
        </StripPanel>
      )}
    </div>
  )
}
