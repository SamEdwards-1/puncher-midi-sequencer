import type { Meta, StoryObj } from "@storybook/react-vite"
import { useArgs } from "storybook/preview-api"
import { expect, userEvent, within } from "storybook/test"
import { SequencerDemo } from "./SequencerDemo"
import { StepPad, type StepPadProps } from "./SequencerPrimitives"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Sequencer/Step pad",
  component: StepPad,
  tags: ["autodocs"],
  args: {
    step: 1,
    state: "note",
    selected: false,
    playing: false,
    disabled: false,
    hasNotes: true,
    recordingTarget: false,
    durationMs: 2000,
    voices: [0, 2],
  },
  argTypes: {
    selected: { control: "boolean" },
    playing: { control: "boolean" },
    disabled: { control: "boolean" },
    hasNotes: {
      control: "boolean",
      description: "A normal step is hollow when it contains no notes.",
    },
    recordingTarget: {
      control: "boolean",
      description:
        "The next step MIDI recording writes into; its red ring takes precedence over selection.",
    },
    progress: {
      control: { type: "range", min: 0, max: 1, step: 0.01 },
      description:
        "Playback progress from 0 to 1. Leave unset for the silent looping preview.",
    },
    durationMs: {
      control: { type: "number", min: 1 },
      description:
        "Milliseconds per revolution in the preview. The app uses its audio playhead.",
    },
    state: { control: "select", options: ["note", "rest", "skip"] },
    step: { control: { type: "number", min: 1 } },
    voices: { control: "check", options: [0, 1, 2, 3] },
  },
} satisfies Meta<typeof StepPad>
export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {
  render: function Pad(args) {
    const [, updateArgs] = useArgs()
    return (
      <div style={{ width: 80 }}>
        <StepPad
          {...args}
          onClick={() => updateArgs({ selected: !args.selected })}
        />
      </div>
    )
  },
}
export const States: Story = {
  render: () => (
    <StoryLayout
      title="A readable musical grid."
      description="Normal, rest and skip determine how the sequencer visits a step. Selection, playback and recording are independent indicators that can overlap. Each example below names its state."
    >
      <div className="ds-grid ds-step-states">
        {(
          [
            {
              title: "Normal · notes",
              description:
                "Visited in sequence. Its notes are available to the voices; a filled circle indicates note content.",
              props: {},
            },
            {
              title: "Normal · empty",
              description:
                "Still visited, but contains no notes. A hollow circle distinguishes it from a filled step.",
              props: { hasNotes: false },
            },
            {
              title: "Rest",
              description:
                "Visited for its normal duration without note playback. CC envelopes can still run. A quarter-rest icon replaces the number; the muted fill sits close to Skip.",
              props: { state: "rest" },
            },
            {
              title: "Skip",
              description:
                "Bypassed by the sequencer. Uses the dim skip fill and number; never shows playback progress.",
              props: { state: "skip" },
            },
            {
              title: "Selected",
              description:
                "Open in the step editor. A high-contrast ring and bold number remain visible without implying playback.",
              props: { selected: true },
            },
            {
              title: "Playing / auditioning",
              description:
                "Grows to 1.12× with the app’s bounce. A 15° arc starts at the top and travels clockwise once per step.",
              props: { playing: true },
            },
            {
              title: "Selected + playing",
              description:
                "The selection ring stays visible while the accent fill and rotating arc show playback.",
              props: { selected: true, playing: true },
            },
            {
              title: "Recording target",
              description:
                "The step incoming MIDI will record into. Its red ring takes precedence over the selection ring.",
              props: { recordingTarget: true, selected: true },
            },
            {
              title: "Disabled control",
              description:
                "Unavailable for interaction. Dimmed and excluded from keyboard focus; this is a UI state, not a sequencer step mode.",
              props: { disabled: true },
            },
          ] satisfies {
            title: string
            description: string
            props: Partial<StepPadProps>
          }[]
        ).map(({ title, description, props }, index) => (
          <div className="ds-card" key={title}>
            <div className="ds-step-example">
              <StepPad step={index + 1} {...props} />
            </div>
            <h2>{title}</h2>
            <p className="ds-muted">{description}</p>
          </div>
        ))}
      </div>
      <section className="ds-section">
        <h2>Progress, focus and annotations</h2>
        <p>
          The preview arc repeats every two seconds without audio. The
          workstation follows its BPM at four beats per step. In the app, the
          audio playhead drives the arc; Hold repeats it, pause freezes it, and
          stop removes it. Reduced motion stops the catalog’s automatic
          rotation.
        </p>
        <p>
          Keyboard focus adds a separate focus outline. In the app, colored dots
          outside the circle mark jump sources at the upper right and
          destinations at the lower left; they are annotations, independent of
          selection and playback.
        </p>
      </section>
    </StoryLayout>
  ),
}
export const Progress: Story = {
  ...Playground,
  args: { playing: true, selected: true, progress: 0.25 },
}
export const Workstation: Story = {
  render: () => (
    <StoryLayout
      title="In the sequencer."
      description="A composition of production controls and new musical primitives. Select steps, change tempo and adjust voice settings to explore the system."
    >
      <div className="ds-card">
        <SequencerDemo />
      </div>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const step = canvas.getByRole("button", { name: /^Step 5,/ })
    await userEvent.click(step)
    await expect(step).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Play" }))
    await expect(canvas.getByRole("button", { name: "Pause" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  },
}
