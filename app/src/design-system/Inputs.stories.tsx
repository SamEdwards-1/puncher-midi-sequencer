import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, userEvent, within } from "storybook/test"
import { Checkbox } from "../components/ui/Checkbox"
import { ComboBox } from "../components/ui/ComboBox"
import { Field, Fields } from "../components/ui/Field"
import { Panel, PanelHeader } from "../components/ui/Panel"
import { Slider } from "../components/ui/Slider"
import { Stepper } from "../components/ui/Stepper"
import { Toggle } from "../components/ui/Toggle"
import { StoryLayout } from "./StoryLayout"

const meta = { title: "Controls/Inputs" } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const midiChannels = Array.from({ length: 16 }, (_, index) => index + 1)

export const SharedHover: Story = {
  render: function SharedHoverInputs() {
    const [tempo, setTempo] = useState(120)
    const [channel, setChannel] = useState("1")
    return (
      <StoryLayout
        title="One hover treatment."
        description="Text, numeric values and split dropdowns share the field-hover background token. Hover the value to see the same subtle tint, including while typing. Stepper buttons keep their own hover; disabled fields stay unchanged."
      >
        <Panel style={{ maxWidth: 440 }}>
          <PanelHeader>Shared field hover</PanelHeader>
          <Fields>
            <Field label="Name">
              <input
                type="text"
                defaultValue="Misty Sparrow"
                className="ds-text-input h-8 min-w-0 rounded-sm border border-divider px-2"
              />
            </Field>
            <Field label="Tempo">
              <Stepper
                label="Tempo"
                value={tempo}
                min={20}
                max={400}
                onChange={setTempo}
              />
            </Field>
            <Field label="Channel">
              <ComboBox
                value={channel}
                onChange={setChannel}
                options={midiChannels.map((value) => ({
                  value: String(value),
                  label: `Channel ${value}`,
                }))}
              />
            </Field>
            <Field label="Unavailable">
              <input
                type="text"
                defaultValue="Disabled text field"
                disabled
                className="ds-text-input h-8 min-w-0 rounded-sm border border-divider px-2 opacity-40"
              />
            </Field>
          </Fields>
        </Panel>
      </StoryLayout>
    )
  },
}

export const ActiveModulation: Story = {
  render: function ModulationInputs() {
    const [live, setLive] = useState(true)
    const [length, setLength] = useState(65)
    const [transpose, setTranspose] = useState(7)
    const [pace, setPace] = useState("8th")
    return (
      <StoryLayout
        title="One accent for live modulation."
        description="Preview the playback modulation state. Slider tracks and thumbs, numeric values and dropdown text share the envelope accent. In the app, this state follows the playing step; stopping or pointing at a control restores its own value and normal color."
      >
        <div className="ds-row">
          <Toggle
            label="Show active modulation"
            checked={live}
            onChange={setLive}
          />
          <span>Show active modulation</span>
        </div>
        <Panel style={{ maxWidth: 440 }}>
          <PanelHeader>Modulated parameters</PanelHeader>
          <Fields>
            <Field label="Length" live={live}>
              <Slider
                min={10}
                max={100}
                value={length}
                onChange={(event) => setLength(Number(event.target.value))}
              />
            </Field>
            <Field label="Transpose" live={live}>
              <Stepper
                label="Transpose"
                min={-24}
                max={24}
                value={transpose}
                onChange={setTranspose}
              />
            </Field>
            <Field label="Pace" live={live}>
              <ComboBox
                value={pace}
                onChange={setPace}
                options={[
                  { value: "4th", label: "Quarter" },
                  { value: "8th", label: "Eighth" },
                  { value: "16th", label: "Sixteenth" },
                ]}
              />
            </Field>
          </Fields>
        </Panel>
      </StoryLayout>
    )
  },
}

export const MusicalParameters: Story = {
  render: function Inputs() {
    const [tempo, setTempo] = useState(120)
    const [velocity, setVelocity] = useState(96)
    const [channel, setChannel] = useState("1")
    const [output, setOutput] = useState("internal")
    const [enabled, setEnabled] = useState(true)
    const [clock, setClock] = useState(false)
    return (
      <StoryLayout
        title="Precision without friction."
        description="Typed, dragged and selected musical values. Labels, keyboard focus and disabled states are part of the controls."
      >
        <div className="ds-grid">
          <Panel className="ds-card">
            <PanelHeader>Numeric parameters</PanelHeader>
            <Fields>
              <Field label="Tempo">
                <Stepper
                  label="Tempo"
                  min={20}
                  max={300}
                  value={tempo}
                  onChange={setTempo}
                />
              </Field>
              <Field label="Velocity">
                <Slider
                  min={0}
                  max={127}
                  value={velocity}
                  onChange={(event) => setVelocity(Number(event.target.value))}
                />
              </Field>
              <Field label="Modulation" live>
                <Slider min={0} max={127} defaultValue={72} />
              </Field>
              <Field label="Invalid">
                <Stepper
                  label="Invalid note"
                  value={128}
                  min={0}
                  max={127}
                  invalid
                  onChange={() => {}}
                />
              </Field>
              <output className="ds-code" aria-live="polite">
                {tempo} BPM · velocity {velocity}
              </output>
            </Fields>
          </Panel>
          <Panel className="ds-card">
            <PanelHeader>Routing</PanelHeader>
            <Fields>
              <Field label="Channel">
                <ComboBox
                  value={channel}
                  onChange={setChannel}
                  options={midiChannels.map((channel) => ({
                    value: String(channel),
                    label: `Channel ${channel}`,
                  }))}
                />
              </Field>
              <Field label="Output">
                <ComboBox
                  value={output}
                  onChange={setOutput}
                  options={[
                    {
                      value: "internal",
                      label: "Internal synth",
                      group: "Software",
                    },
                    { value: "usb", label: "USB MIDI", group: "Hardware" },
                    {
                      value: "virtual",
                      label: "Virtual port",
                      group: "Software",
                    },
                  ]}
                />
              </Field>
              <Field label="Unavailable">
                <ComboBox
                  disabled
                  value="none"
                  options={[{ value: "none", label: "No MIDI device" }]}
                  onChange={() => {}}
                />
              </Field>
            </Fields>
          </Panel>
          <div className="ds-card">
            <h2>Switches & selection</h2>
            <div className="ds-row">
              <Toggle
                label="Enable voice"
                checked={enabled}
                onChange={setEnabled}
              />
              <span>Enable voice</span>
              <Toggle
                label="Disabled switch"
                checked
                disabled
                onChange={() => {}}
              />
            </div>
            <Checkbox
              label="Send MIDI clock"
              checked={clock}
              onChange={setClock}
            />
            <Checkbox
              label="Some voices selected"
              checked={false}
              mixed
              onChange={() => {}}
            />
            <Checkbox
              label="Unavailable input"
              checked={false}
              disabled
              onChange={() => {}}
              note="Connect a device"
            />
          </div>
        </div>
      </StoryLayout>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("switch", { name: "Enable voice" }))
    await expect(
      canvas.getByRole("switch", { name: "Enable voice" }),
    ).not.toBeChecked()
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Send MIDI clock" }),
    )
    await expect(
      canvas.getByRole("checkbox", { name: "Send MIDI clock" }),
    ).toBeChecked()
  },
}
