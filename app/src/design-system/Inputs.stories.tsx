import { noteNumberToName, VoiceIndex } from "@midiseq/core"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, userEvent, within } from "storybook/test"
import { Checkbox } from "../components/ui/Checkbox"
import { ComboBox } from "../components/ui/ComboBox"
import { Field, Fields } from "../components/ui/Field"
import { parseNoteText, sanitizeNoteText } from "../components/ui/noteInput"
import { Panel, PanelHeader } from "../components/ui/Panel"
import { Select } from "../components/ui/Select"
import { Slider } from "../components/ui/Slider"
import { Stepper } from "../components/ui/Stepper"
import { Toggle } from "../components/ui/Toggle"
import { themePresets } from "./presets"
import { voiceStyle } from "./SequencerPrimitives"
import { StoryLayout } from "./StoryLayout"
import { ThemeScope } from "./ThemeScope"

const meta = { title: "Controls/Inputs" } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const midiChannels = Array.from({ length: 16 }, (_, index) => index + 1)

// The voices that play a note, as the step editor marks them over its value.
const VoiceDots = ({ voices }: { voices: VoiceIndex[] }) => (
  <span
    role="img"
    aria-label={`Voices ${voices.map((voice) => voice + 1).join(", ")}`}
    className="flex gap-[0.2rem]"
  >
    {voices.map((voice) => (
      <span
        key={voice}
        className="h-2 w-2 rounded-full bg-voice"
        style={voiceStyle(voice)}
      />
    ))}
  </span>
)

// One panel of every kind of stepper the app has, in whichever theme
// surrounds it.
function StepperFields({ theme }: { theme: string }) {
  const [size, setSize] = useState(16)
  const [transpose, setTranspose] = useState(-7)
  const [tempo, setTempo] = useState(112)
  const [note, setNote] = useState(57)
  const [channel, setChannel] = useState(1)
  const [offset, setOffset] = useState(12)
  const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`
  return (
    <Panel>
      <PanelHeader>Steppers</PanelHeader>
      <Fields>
        <Field label="Size">
          <Stepper
            label={`Size, ${theme}`}
            value={size}
            min={1}
            max={64}
            onChange={setSize}
          />
        </Field>
        <Field label="Transpose">
          <Stepper
            label={`Transpose, ${theme}`}
            value={transpose}
            min={-48}
            max={48}
            format={signed}
            parse={(text) => Number.parseInt(text, 10) || 0}
            onChange={setTranspose}
          />
        </Field>
        <Field label="Tempo">
          <Stepper
            label={`Tempo, ${theme}`}
            value={tempo}
            min={20}
            max={400}
            format={(value) => `${value} BPM`}
            parse={(text) => {
              const number = Number.parseFloat(text.replace(/[^0-9.]/g, ""))
              return Number.isFinite(number) ? Math.round(number) : null
            }}
            onChange={setTempo}
          />
        </Field>
        <Field label="Note">
          <Stepper
            label={`Note, ${theme}`}
            value={note}
            min={0}
            max={127}
            format={noteNumberToName}
            parse={(text) => parseNoteText(text, note)}
            sanitize={sanitizeNoteText}
            marker={<VoiceDots voices={[0, 1]} />}
            onChange={setNote}
          />
        </Field>
        <Field label="Out of scale">
          <Stepper
            label={`Out of scale, ${theme}`}
            value={61}
            min={0}
            max={127}
            format={noteNumberToName}
            invalid
            onChange={() => {}}
          />
        </Field>
        <Field label="Channel">
          <Stepper
            label={`Channel, ${theme}`}
            value={channel}
            min={1}
            max={16}
            onChange={setChannel}
          />
        </Field>
        <Field label="Velocity offset" live>
          <Stepper
            label={`Velocity offset, ${theme}`}
            value={offset}
            min={-127}
            max={127}
            format={signed}
            parse={(text) => Number.parseInt(text, 10) || 0}
            onChange={setOffset}
          />
        </Field>
      </Fields>
    </Panel>
  )
}

export const GroupedSteppers: Story = {
  render: () => (
    <StoryLayout
      title="One stepper, grouped."
      description="Every numeric value in the app is the same grouped field: one border, − and + inside at its ends, the value centred in the mono font. Drag the value up or down, click to type, or press the buttons; a button at its limit dims. Hovering the value lights the field; typing turns its border the focus colour. A marker (here a note's voices) sits over the value's left end; an invalid value takes the error colour; a live value takes the envelope accent, frame included."
    >
      <div className="ds-grid">
        {themePresets.map((preset) => (
          <ThemeScope
            key={preset.id}
            tokens={preset.tokens}
            colorScheme={preset.type}
            className="ds-theme-tile"
          >
            <h3>{preset.name}</h3>
            <StepperFields theme={preset.type} />
          </ThemeScope>
        ))}
      </div>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Size, dark up" }))
    await expect(
      canvas.getByRole("textbox", { name: "Size, dark" }),
    ).toHaveValue("17")
    await expect(
      canvas.getByRole("button", { name: "Channel, light down" }),
    ).toBeDisabled()
    const tempo = canvas.getByRole("textbox", { name: "Tempo, light" })
    // pressed, the value would drag; focused, it takes typing
    tempo.focus()
    await userEvent.keyboard("{Control>}a{/Control}96{Enter}")
    await expect(tempo).toHaveValue("96 BPM")
  },
}

export const SharedHover: Story = {
  render: function SharedHoverInputs() {
    const [tempo, setTempo] = useState(120)
    const [channel, setChannel] = useState("1")
    return (
      <StoryLayout
        title="One hover treatment."
        description="Text, numeric values and split dropdowns share the field-hover background token. Hover the value to see the same subtle tint across the whole field, including while typing. Steppers and selects are filled with a darker tint and drawn without a border; the stepper's − and + sit together at its right end and keep their own hover. Disabled fields stay unchanged."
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
            <Field label="Scale">
              <Select defaultValue="major">
                <option value="major">Major</option>
                <option value="minor">Minor</option>
                <option value="dorian">Dorian</option>
              </Select>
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
    const [gate, setGate] = useState(65)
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
            <Field label="Gate" live={live}>
              <Slider
                min={10}
                max={100}
                value={gate}
                onChange={(event) => setGate(Number(event.target.value))}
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
