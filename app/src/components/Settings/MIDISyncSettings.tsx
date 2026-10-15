import { useId } from "react"
import { useMIDIDevice } from "../../hooks/useMIDIDevice"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { Checkbox } from "../ui/Checkbox"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"

export const MIDISyncSettings = () => {
  const inputId = useId()
  const localized = useLocalization()
  const format = useFormat()
  const { midiTransport } = useStores()
  const status = useMobxGetter(midiTransport, "status")
  const source = useMobxGetter(midiTransport, "source")
  const bpm = useMobxGetter(midiTransport, "bpm")
  const { clock, setClock, connectedInputNames, connectedOutputNames } =
    useMIDIDevice()
  const inputs = [
    ...new Set([
      ...connectedInputNames,
      ...(clock.input === null ? [] : [clock.input]),
    ]),
  ]
  const outputs = [
    ...new Set([
      ...connectedOutputNames.filter((name) => name !== BUILTIN_OUTPUT),
      ...(clock.outputs ?? []),
    ]),
  ]
  const label = (name: string, connected: string[]) =>
    connected.includes(name)
      ? name
      : format("sequencer-output-disconnected", { name })

  return (
    <div className="flex flex-col gap-1">
      <output className="text-small text-fg-secondary" aria-live="polite">
        {localized[`sequencer-sync-${status}`]}
        {source === null ? "" : ` · ${source}`}
        {bpm === null ? "" : ` · ${format("sequencer-bpm-value", { bpm })}`}
      </output>
      <Checkbox
        label={localized["sequencer-clock-follow"]}
        checked={clock.followTempo}
        onChange={(followTempo) => setClock({ followTempo })}
      />
      <Checkbox
        label={localized["sequencer-sync-follow-transport"]}
        checked={clock.followTransport}
        onChange={(followTransport) => setClock({ followTransport })}
      />
      <label
        htmlFor={inputId}
        className="flex flex-col gap-1 py-1 text-small text-fg-secondary"
      >
        {localized["sequencer-sync-input"]}
        <Select
          id={inputId}
          value={clock.input ?? ""}
          onChange={(event) => setClock({ input: event.target.value || null })}
        >
          <option value="">{localized["sequencer-sync-auto"]}</option>
          {inputs.map((name) => (
            <option key={name} value={name}>
              {label(name, connectedInputNames)}
            </option>
          ))}
        </Select>
      </label>
      <p className="m-0 py-1 text-tiny text-fg-tertiary">
        {localized["sequencer-sync-hint"]}
      </p>
      <div className="max-w-64 py-1">
        <div className="pb-1 text-small text-fg-secondary">
          {localized["sequencer-sync-offset"]}
        </div>
        <Stepper
          label={localized["sequencer-sync-offset"]}
          value={clock.offsetMs}
          min={-100}
          max={100}
          onChange={(offsetMs) => setClock({ offsetMs })}
        />
      </div>
      <p className="m-0 pb-2 text-tiny text-fg-tertiary">
        {localized["sequencer-sync-offset-hint"]}
      </p>
      <Checkbox
        label={localized["sequencer-clock-send"]}
        checked={clock.send}
        disabled={clock.followTempo}
        onChange={(send) => setClock({ send })}
      />
      <Checkbox
        label={localized["sequencer-sync-send-transport"]}
        checked={clock.sendTransport}
        disabled={clock.followTransport}
        onChange={(sendTransport) => setClock({ sendTransport })}
      />
      <Checkbox
        label={localized["sequencer-sync-send-position"]}
        checked={clock.sendPosition}
        disabled={!clock.sendTransport || clock.followTransport}
        onChange={(sendPosition) => setClock({ sendPosition })}
      />
      <p className="m-0 py-1 text-tiny text-fg-tertiary">
        {localized["sequencer-sync-send-hint"]}
      </p>
      <Checkbox
        label={localized["sequencer-sync-shared"]}
        checked={clock.outputs === null}
        onChange={(shared) => setClock({ outputs: shared ? null : [] })}
      />
      {clock.outputs !== null && (
        <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0 pt-1">
          <legend className="text-small text-fg-secondary">
            {localized["sequencer-sync-outputs"]}
          </legend>
          {outputs.length === 0 && (
            <p className="text-small text-fg-secondary">
              {localized["sequencer-output-none"]}
            </p>
          )}
          {outputs.map((name) => (
            <Checkbox
              key={name}
              label={label(name, connectedOutputNames)}
              checked={clock.outputs?.includes(name) ?? false}
              onChange={(on) =>
                setClock({
                  outputs: on
                    ? [...(clock.outputs ?? []), name]
                    : clock.outputs?.filter((value) => value !== name),
                })
              }
            />
          ))}
        </fieldset>
      )}
    </div>
  )
}
