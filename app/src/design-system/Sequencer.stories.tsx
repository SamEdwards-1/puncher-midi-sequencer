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
        "The next step MIDI recording writes into; its red border takes precedence over selection.",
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
      <div style={{ width: 120 }}>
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
                "Visited in sequence. Its notes are available to the voices; a filled rounded rectangle indicates note content.",
              props: {},
            },
            {
              title: "Normal · empty",
              description:
                "Still visited, but contains no notes. An outlined rounded rectangle distinguishes it from a filled step.",
              props: { hasNotes: false },
            },
            {
              title: "Rest",
              description:
                "Visited for its normal duration without note playback. CC envelopes can still run. A quarter-rest icon, the height of the number's digits, appears at the lower left; the muted fill sits close to Skip.",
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
                "Open in the step editor. A high-contrast 3px outline and bold number remain visible without implying playback.",
              props: { selected: true },
            },
            {
              title: "Playing / auditioning",
              description:
                "Stays the same size. A 15-degree spinner in the theme's darkest color circles the number clockwise once per step, clear of its digits and timed to the step pace.",
              props: { playing: true },
            },
            {
              title: "Selected + playing",
              description:
                "The bold number and 3px focus outline retain selection, including while paused. The accent fill and spinner around the number show playback.",
              props: { selected: true, playing: true },
            },
            {
              title: "Recording target",
              description:
                "The step incoming MIDI will record into. Its red border takes precedence over the selection border while stopped; playback hides the recording border, while selection retains its focus outline.",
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
          workstation uses the player clock and the current step pace. Hold
          repeats the arc, pause freezes it, and stop removes it. Reduced motion
          stops the catalog’s automatic animation.
        </p>
        <p>
          Keyboard focus adds a 3px outline with a 150ms CSS transition. Colored
          target icons inside the pad mark jump sources at the upper right and
          destinations in a row along the bottom, right-justified, one for each
          jump that leads to the step; they are annotations, independent of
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
export const JumpIndicators: Story = {
  render: () => (
    <StoryLayout
      title="Follow the target."
      description="Matching colors link a jump source at the upper right to its destination at the lower right. Target icons stay inside the pad, clear of the playback spinner. The two-digit number at the upper left top-aligns with the jump source icon."
    >
      <div className="ds-grid">
        <div className="ds-card">
          <StepPad step={1} jumpSource={1} />
          <h2>Jump source</h2>
        </div>
        <div className="ds-card">
          <StepPad step={2} jumpDestination={1} />
          <h2>Destination</h2>
        </div>
        <div className="ds-card">
          <StepPad step={3} jumpSource={4} jumpDestination={1} playing />
          <h2>Both, playing</h2>
        </div>
        <div className="ds-card">
          <StepPad step={4} jumpDestination={[1, 4, 6]} />
          <h2>Three jumps lead here</h2>
        </div>
        <div className="ds-card">
          <StepPad step={6} jumpSource={2} jumpSourcePhase="pending" playing />
          <h2>Jump pending</h2>
        </div>
        <div className="ds-card">
          <StepPad
            step={7}
            jumpDestination={2}
            jumpDestinationPhases={["landed"]}
          />
          <h2>Jump landed</h2>
        </div>
        <div className="ds-card">
          <StepPad step={5} state="rest" autoRest hasNotes={false} />
          <h2>Rest between steps with notes</h2>
        </div>
      </div>
    </StoryLayout>
  ),
}
// Keep the original deep link and transport interaction in the pad catalog.
export const Workstation: Story = {
  parameters: { workstation: true, controls: { disable: true } },
  render: () => <SequencerDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const step = await canvas.findByRole("button", { name: /^Step 05,/ })
    await userEvent.click(step)
    await expect(step).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Play" }))
    await expect(
      await canvas.findByRole("button", { name: "Pause" }),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Stop" }))
  },
}
