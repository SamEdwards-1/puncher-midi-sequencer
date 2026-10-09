import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  DotOptionsStrip,
  type DotSpec,
  dot,
  PatternDot,
  PhonePreview,
  specimenVoices,
  TimelinePreview,
  VoiceLane,
} from "./PatternEditorPreview"
import { StoryLayout } from "./StoryLayout"
import "./pattern-editor.css"

const meta = {
  title: "Redesign/Pattern editor",
  parameters: {
    docs: {
      description: {
        component:
          "The pattern editor overhaul (direction A, Timeline) as specimens: the dot vocabulary, a voice lane with its reach band, the open voice with its options under the dots, the lanes over the roll, and the phone. One set of pattern data drives every specimen, so the lanes and the roll agree. The canvas with the full rationale is linked from the design-system README.",
      },
    },
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const states: { title: string; note: string; spec: DotSpec }[] = [
  {
    title: "Off",
    note: "a pip; the slot stays a target",
    spec: dot({ on: false }),
  },
  { title: "On", note: "the voice's colour", spec: dot() },
  {
    title: "Probability 50%",
    note: "a wedge of the chance",
    spec: dot({ probability: 50 }),
  },
  {
    title: "Probability 25%",
    note: "never a hollow ring",
    spec: dot({ probability: 25 }),
  },
  { title: "Accent +", note: "1.15×, as today", spec: dot({ accent: "+" }) },
  { title: "Accent −", note: "0.8×, as today", spec: dot({ accent: "-" }) },
  {
    title: "Ratchet 2",
    note: "hits drawn, not counted",
    spec: dot({ ratchet: 2 }),
  },
  { title: "Ratchet 4", note: "", spec: dot({ ratchet: 4 }) },
  { title: "Condition", note: "a corner pip", spec: dot({ condition: "3:3" }) },
  {
    title: "Playing",
    note: "white underline, as today, and a glow",
    spec: dot({ playing: true }),
  },
  {
    title: "Selected",
    note: "white ring, 2 px off",
    spec: dot({ selected: true }),
  },
]

export const DotLanguage: Story = {
  name: "Dot language",
  render: () => (
    <StoryLayout
      title="One vocabulary at two sizes."
      description="Each option gets its own channel and nothing sits on top of anything else: fill for on, a wedge for chance, size for accent, split hits for ratchet, a corner pip for a condition, an underline and glow for playing, a ring for selection. The same dot at 12 px keeps every state while its voice is not the open one."
    >
      <div className="ds-section">
        <h2>36 px, the open voice</h2>
        <div className="ds-row" style={{ gap: 28, padding: "20px 8px 32px" }}>
          {states.map(({ title, note, spec }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <div
                style={{
                  height: 56,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PatternDot spec={spec} voice={0} index={0} />
              </div>
              <div style={{ fontSize: 11 }}>{title}</div>
              <div className="ds-mini-label">{note}</div>
            </div>
          ))}
          <div style={{ width: 96, textAlign: "center" }}>
            <div
              style={{
                height: 56,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PatternDot spec={dot()} voice={0} index={7} length={6} />
            </div>
            <div style={{ fontSize: 11 }}>Past the length</div>
            <div className="ds-mini-label">25%, still toggles</div>
          </div>
        </div>
      </div>
      <div className="ds-section">
        <h2>12 px, the other voices</h2>
        <div className="ds-row" style={{ gap: 28, padding: "8px" }}>
          {states.map(({ title, spec }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <div
                style={{
                  height: 28,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PatternDot spec={spec} voice={1} index={0} size="pip" />
              </div>
              <div className="ds-mini-label">{title}</div>
            </div>
          ))}
        </div>
      </div>
    </StoryLayout>
  ),
}

export const Lanes: Story = {
  name: "Voice lanes",
  render: () => (
    <StoryLayout
      title="Four voices in the same sixteen columns."
      description="Every voice keeps its sixteen cyclic dots. The columns are shared, so the patterns line up schematically whatever their pace, and the reach band, the dots this step plays from wherever the voice has got to, is a soft fill in the accent colour rather than a hairline. A header per voice carries its number, name, mute and solo; the margin shows how many times its cycle plays in a step."
    >
      <div
        style={{
          border: "1px solid var(--midiseq-divider)",
          borderRadius: 8,
          overflow: "hidden",
        }}
      >
        {specimenVoices.map((voice) => (
          <VoiceLane key={voice.voice} voice={voice} />
        ))}
      </div>
    </StoryLayout>
  ),
}

export const OpenVoice: Story = {
  name: "Open voice",
  render: () => {
    const voice = specimenVoices[0]
    const index = voice?.dots.findIndex((spec) => spec.selected) ?? -1
    const selected = voice?.dots[index]
    if (voice === undefined || selected === undefined)
      throw new Error("the specimen has no selected dot")
    return (
      <StoryLayout
        title="Select a dot, and its voice opens."
        description="The voice grows into a bordered card: 36 px dots with their indices, the pace, length and rule under the name, and the selected dot's options in a strip under the dots, using the app's toggle, button groups, grouped stepper and selects. Copy, shift, swap, insert and reset sit behind the ⋯ button. The close button at the corner returns the voice to a pip row. Nothing here needs a right-click."
      >
        <div
          style={{
            border: "1px solid var(--midiseq-divider)",
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <VoiceLane voice={voice} open>
            <DotOptionsStrip voice={voice} index={index} spec={selected} />
          </VoiceLane>
        </div>
      </StoryLayout>
    )
  },
}

export const Timeline: Story = {
  name: "Timeline",
  render: () => (
    <StoryLayout
      title="The lanes sit over the roll."
      description="The desktop centre column, below the grid and the step editor: the open voice with its options, the other voices as pip rows, then the lane tabs, the ruler and the roll, which takes all the height that is left. The roll's notes are derived from the same dots, so a dot's notes can be found straight under it: the selected dot's notes are ringed, the playing dot's note glows under the playhead. Close the open voice to see every voice as a pip row."
    >
      <TimelinePreview />
    </StoryLayout>
  ),
}

export const Phone: Story = {
  name: "Phone",
  render: () => (
    <StoryLayout
      title="On a phone, the open voice is two rows of eight."
      description="Grid, Step, Voices and Setup tabs replace the columns. The open voice shows its sixteen dots as 2 × 8 with 44 px targets around 36 px dots; the other voices stay as pip rows in sixteen columns; the roll takes the remaining height; the selected dot's options are one tap away in the bottom bar, as a sheet. Tap a dot to toggle it, tap it again or long-press to open its voice, drag across dots to paint them."
    >
      <div className="ds-row" style={{ gap: 32, alignItems: "flex-start" }}>
        <PhonePreview />
        <PhonePreview sheet />
      </div>
    </StoryLayout>
  ),
}
