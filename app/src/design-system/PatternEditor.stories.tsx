import type { Meta, StoryObj } from "@storybook/react-vite"
import type { FC, ReactNode } from "react"
import {
  type DotCollision,
  type DotState,
  dotState,
  PatternDot,
} from "./PatternDot"
import {
  DotOptionsStrip,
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

const states: {
  title: string
  note: string
  state: DotState
  collisions?: DotCollision[]
}[] = [
  {
    title: "Off",
    note: "a pip; the slot stays a target",
    state: dotState({ on: false }),
  },
  { title: "On", note: "the voice's colour", state: dotState() },
  {
    title: "Probability 50%",
    note: "a wedge of the chance",
    state: dotState({ probability: 50 }),
  },
  {
    title: "Probability 25%",
    note: "never a hollow ring",
    state: dotState({ probability: 25 }),
  },
  {
    title: "Accent +",
    note: "1.15×, as today",
    state: dotState({ accent: "+" }),
  },
  {
    title: "Accent −",
    note: "0.8×, as today",
    state: dotState({ accent: "-" }),
  },
  {
    title: "Ratchet 2",
    note: "hits drawn, not counted",
    state: dotState({ ratchet: 2 }),
  },
  {
    title: "Ratchet 4 at 50%",
    note: "the hits keep the wedge",
    state: dotState({ ratchet: 4, probability: 50 }),
  },
  {
    title: "Condition",
    note: "a corner pip",
    state: dotState({ condition: true }),
  },
  {
    title: "Playing",
    note: "white underline, as today, and a glow",
    state: dotState({ playing: true }),
  },
  {
    title: "Selected",
    note: "white ring, 2 px off",
    state: dotState({ selected: true }),
  },
  {
    title: "Past the length",
    note: "25%, still toggles",
    state: dotState({ beyond: true }),
  },
  {
    title: "Pointed from the roll",
    note: "the note and a pulse, as today",
    state: dotState({ pointed: true }),
  },
  {
    title: "Collisions",
    note: "a mark per collision, in its colour",
    state: dotState(),
    collisions: [{ index: 0 }, { index: 1 }],
  },
]

const Specimen: FC<{ height: number; children: ReactNode }> = ({
  height,
  children,
}) => (
  <div
    style={{
      height,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    {children}
  </div>
)

export const DotLanguage: Story = {
  name: "Dot language",
  render: () => (
    <StoryLayout
      title="One vocabulary at two sizes."
      description="The production PatternDot. Each option gets its own channel and nothing sits on top of anything else: fill for on, a wedge for chance, size for accent, split hits for ratchet, a corner pip for a condition, an underline and glow for playing, a ring for selection. The same dot at 12 px keeps every state while its voice is not the open one; in the Voices panel it fills its column."
    >
      <div className="ds-section">
        <h2>36 px, the open voice</h2>
        <div className="ds-row" style={{ gap: 28, padding: "28px 8px 32px" }}>
          {states.map(({ title, note, state, collisions }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <Specimen height={64}>
                <PatternDot
                  state={state}
                  voice={0}
                  collisions={collisions}
                  aria-label={title}
                />
              </Specimen>
              <div style={{ fontSize: 11 }}>{title}</div>
              <div className="ds-mini-label">{note}</div>
            </div>
          ))}
          <div style={{ width: 96, textAlign: "center" }}>
            <Specimen height={64}>
              <PatternDot
                state={dotState({ selected: true })}
                voice={0}
                index={3}
                aria-label="Numbered"
              />
            </Specimen>
            <div style={{ fontSize: 11 }}>Numbered</div>
            <div className="ds-mini-label">the index under it</div>
          </div>
        </div>
      </div>
      <div className="ds-section">
        <h2>12 px, the other voices</h2>
        <div className="ds-row" style={{ gap: 28, padding: "8px" }}>
          {states.map(({ title, state, collisions }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <Specimen height={28}>
                <PatternDot
                  state={state}
                  voice={1}
                  size="pip"
                  collisions={collisions}
                  aria-label={title}
                />
              </Specimen>
              <div className="ds-mini-label">{title}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="ds-section">
        <h2>Fluid, a pattern row in the Voices panel</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${states.length}, minmax(0, 1.75rem))`,
            gap: "0.3rem",
            padding: "28px 8px 16px",
          }}
        >
          {states.map(({ title, state, collisions }) => (
            <PatternDot
              key={title}
              state={state}
              voice={2}
              fluid
              collisions={collisions}
              aria-label={title}
              title={title}
            />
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
