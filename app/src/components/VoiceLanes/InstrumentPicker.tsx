/**
 * A voice's instrument: the General MIDI program picker and the link that
 * gives every voice this one's instrument, one filled field (a
 * ds-field-button group, components.css). Shared by the browser's
 * InstrumentField, which adds the built-in synth's mute as the group's last
 * part, and the plug-in's (plugin/PluginInstrumentField.tsx, #466), where the
 * built-in sound plays the instrument for auditions. Imports no synth or
 * device code, so the plug-in editor can bundle it.
 */
import { GM_PROGRAMS, VoiceSetting } from "@midiseq/core"
import { FC, ReactNode, useMemo } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useLinkedInstruments } from "../../hooks/useSequencerView"
import { instrumentName } from "../../localize/instrument"
import { useLocalization } from "../../localize/useLocalization"
import type { InstrumentFieldProps } from "../../platform/PlatformUI"
import { COMPACT, StripPart, StripRow } from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { LinkVariantIcon, LinkVariantOffIcon } from "../ui/mdi"

// the 128 General MIDI programs, named in the language shown
const instrumentOptions = (localized: Parameters<typeof instrumentName>[0]) =>
  GM_PROGRAMS.map((_, value) => ({
    value,
    label: instrumentName(localized, value),
  }))

export interface InstrumentPickerProps extends InstrumentFieldProps {
  /** false: shown, but nothing would play it, so it can't be changed */
  enabled: boolean
  /** the group's last parts, after the link (the browser's synth mute) */
  trailing?: ReactNode
}

/** The size a sheet's buttons take: as wide as the controls are tall. */
export const sheetButton = (layout: InstrumentFieldProps["layout"]) => ({
  button: layout === "sheet" ? "w-11!" : undefined,
  icon: layout === "sheet" ? 18 : 16,
})

export const InstrumentPicker: FC<InstrumentPickerProps> = ({
  voiceIndex,
  layout,
  enabled,
  trailing,
}) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const voice = voices[voiceIndex]
  const { editVoice, editVoicesProgram, editVoicesPrograms } = usePatchEditor()
  const localized = useLocalization()
  const options = useMemo(() => instrumentOptions(localized), [localized])
  // linked, a voice's instrument is every voice's; each voice's own from
  // before is kept, to give back when they are unlinked
  const [linkedFrom, setLinkedFrom] = useLinkedInstruments()
  const syncInstruments = linkedFrom !== null
  const setProgram = (program: number) =>
    syncInstruments
      ? editVoicesProgram(program)
      : editVoice(voiceIndex, { program })
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: voiceIndex, setting }) as const
  const rows = layout !== "strip"
  const sheet = layout === "sheet"
  const { button, icon } = sheetButton(layout)

  return (
    <StripRow
      label={localized["sequencer-voice-instrument"]}
      sheet={rows}
      target={target("program")}
    >
      <div
        className={cn(
          "flex min-w-0 items-center",
          sheet ? "gap-group" : "gap-bar",
        )}
      >
        {/* the instrument, the link that gives it to every voice and what
              trails them, one filled field as the others are (a
              ds-field-button, components.css): square where they meet */}
        <div
          className={cn(
            "flex min-w-0 items-stretch",
            sheet && "flex-1",
            // on the ⋯ panel's ground, which is the buttons' own, the
            // buttons take the field's, so the group still reads as one
            layout === "panel" &&
              "[--midiseq-button-bg:var(--midiseq-field-bg,var(--midiseq-background))]",
          )}
          data-instrument-group
        >
          <StripPart
            target={target("program")}
            gearInName
            className={sheet ? "min-w-0 flex-1" : "w-[9.5rem]"}
          >
            {(shown) => (
              <ComboBox
                aria-label={localized["sequencer-voice-instrument"]}
                className={cn(COMPACT, "rounded-e-none")}
                value={shown(voice.program)}
                options={options}
                disabled={!enabled}
                onChange={setProgram}
              />
            )}
          </StripPart>
          {/* a broken link while each voice has its own, as they do to
                begin with */}
          <IconButton
            aria-label={localized["sequencer-voice-sync-instruments"]}
            aria-pressed={syncInstruments}
            title={localized["sequencer-voice-sync-instruments"]}
            active={syncInstruments}
            disabled={!enabled}
            data-instrument-link
            className={cn(
              "ds-field-button h-auto",
              trailing === undefined ? "rounded-s-none" : "rounded-none",
              button,
            )}
            onClick={() => {
              if (linkedFrom === null) {
                // linked, the voices take this one's instrument, keeping
                // their own
                const own = voices.map((each) => each.program)
                if (own.some((program) => program !== voice.program)) {
                  editVoicesProgram(voice.program)
                }
                setLinkedFrom(own)
              } else {
                // unlinked, each still on the shared instrument has its own
                // back; one added while linked has none to go back to, and
                // one that left it since (an undo, another file) keeps
                // what it has
                const back = voices.map((each, index) =>
                  each.program === voice.program &&
                  linkedFrom[index] !== undefined
                    ? linkedFrom[index]
                    : each.program,
                )
                if (
                  back.some(
                    (program, index) => program !== voices[index].program,
                  )
                ) {
                  editVoicesPrograms(back)
                }
                setLinkedFrom(null)
              }
            }}
          >
            {syncInstruments ? (
              <LinkVariantIcon size={icon} />
            ) : (
              <LinkVariantOffIcon size={icon} />
            )}
          </IconButton>
          {trailing}
        </div>
      </div>
    </StripRow>
  )
}
