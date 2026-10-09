import {
  createDefaultPatternStep,
  defaultModulation,
  type PaceId,
  type PatchJSON,
  type PatternStepJSON,
  setVoice,
  type VoiceIndex,
} from "@midiseq/core"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { type FC, type ReactNode, useEffect } from "react"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { PhoneStep } from "../components/StepEditor/PhoneStep"
import { StepEditor } from "../components/StepEditor/StepEditor"
import { VoiceLanes } from "../components/VoiceLanes/VoiceLanes"
import { usePhoneOpenVoice, useSetSelectedDot } from "../hooks/useSequencerView"
import {
  type DotCollision,
  type DotState,
  dotState,
  PatternDot,
} from "./PatternDot"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Sequencer/Pattern editor",
  parameters: {
    docs: {
      description: {
        component:
          "The pattern editor (direction A, Timeline, from the design canvas linked in the design-system README) as the app draws it: the dot vocabulary, the voice lanes with their reach bands, a voice open with its settings over its dots and the dot's options under them, the step editor over the lanes and the roll, and the phone's Step tab and options sheet. Each story has a disposable RootStore and Jotai scope, so edits stay in it.",
      },
    },
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

/**
 * The stories' voices: all four on, at four paces and lengths, their dots
 * carrying every option the lanes draw, so a step plays through a band, a
 * wrap, holds and ties, chances, ratchets, accents and conditions.
 */
const patterned = (patch: PatchJSON): PatchJSON => {
  const pattern = (
    length: number,
    changes: Record<number, Partial<PatternStepJSON>>,
  ) => ({
    patternLength: length,
    pattern: Array.from({ length: 16 }, (_, index) => ({
      ...createDefaultPatternStep(),
      ...(index < length ? changes[index] : undefined),
    })),
  })
  let next = setVoice(patch, 0, {
    enabled: true,
    pace: "16th",
    rule: "updown",
    velocity: 80,
    program: 4,
    ...pattern(16, {
      0: { accent: "+" },
      3: { accent: "-" },
      5: { on: false },
      6: { ratchet: 2 },
      8: { accent: "+" },
      10: { probability: 50 },
      12: { condition: "2:2" },
      14: { ratchet: 3 },
    }),
  })
  next = setVoice(next, 1, {
    enabled: true,
    pace: "8th",
    rule: "lowest",
    velocity: 100,
    transposeAmt: -12,
    program: 38,
    ...pattern(8, {
      0: { accent: "+" },
      1: { articulation: "hold" },
      2: { on: false },
      3: { articulation: "tie" },
      5: { on: false },
      6: { ratchet: 2 },
    }),
  })
  next = setVoice(next, 2, {
    enabled: true,
    pace: "8thD",
    rule: "random",
    velocity: 70,
    transposeAmt: 12,
    program: 81,
    ...pattern(5, {
      2: { probability: 50 },
      3: { condition: "notLast" },
      4: { on: false },
    }),
  })
  next = setVoice(next, 3, {
    enabled: true,
    pace: "2nd",
    rule: "highest",
    velocity: 56,
    program: 89,
    ...pattern(4, {
      1: { probability: 75 },
      2: { accent: "-" },
      3: { articulation: "tie", condition: "3:3" },
    }),
  })
  // voice 4's rule driven by a CC, its gear lit in the envelopes' colour
  return {
    ...next,
    modulations: [
      defaultModulation(next, { kind: "voice", voice: 3, setting: "rule" }, 21),
    ],
  }
}

/** Selects a dot, as a right-click on it does, opening its voice. */
const SelectDot: FC<{ voice: VoiceIndex; dot: number }> = ({ voice, dot }) => {
  const select = useSetSelectedDot()
  const [, setPhoneOpen] = usePhoneOpenVoice()
  useEffect(() => {
    select({ voice, dot })
    setPhoneOpen(voice)
  }, [voice, dot, select, setPhoneOpen])
  return null
}

/**
 * The editor's column, at a 1100 px window's, or exactly `width`,
 * scrolling sideways in a narrower canvas.
 */
const Column: FC<{ width?: number; children: ReactNode }> = ({
  width,
  children,
}) => (
  <div
    style={{
      maxWidth: width ?? 1100,
      minWidth: width,
      border: "1px solid var(--midiseq-divider)",
      borderRadius: 8,
      overflow: "hidden",
      background: "var(--midiseq-background)",
    }}
  >
    {children}
  </div>
)

const states: {
  title: string
  note: string
  state: DotState
  collisions?: DotCollision[]
  pace?: PaceId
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
  { title: "Accent +", note: "1.15×", state: dotState({ accent: "+" }) },
  { title: "Accent −", note: "0.8×", state: dotState({ accent: "-" }) },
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
    note: "white underline and a glow",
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
    note: "its voice's pace and a pulse",
    state: dotState({ pointed: true }),
    pace: "16th",
  },
  {
    title: "Pointed, dotted 8th",
    note: "whatever pace played it",
    state: dotState({ pointed: true, probability: 50 }),
    pace: "8thD",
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
      description="PatternDot, which the lanes draw every dot with. Each option gets its own channel and nothing sits on top of anything else: fill for on, a wedge for chance, size for accent, split hits for ratchet, a corner pip for a condition, an underline and glow for playing, a ring for selection, and its voice's pace as a note (in the PUNCHER Notes font) while a note it played is pointed at in the roll. The same dot at 12 px keeps every state while its voice is not the open one, its collisions as small marks inside its 28 px lane. A hold's bridge and a tie's slur are the lane's to draw, not the dot's."
    >
      <div className="ds-section">
        <h2>36 px, the open voice</h2>
        <div className="ds-row" style={{ gap: 28, padding: "28px 8px 32px" }}>
          {states.map(({ title, note, state, collisions, pace }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <Specimen height={64}>
                <PatternDot
                  state={state}
                  voice={0}
                  collisions={collisions}
                  pace={pace}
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
          {states.map(({ title, state, collisions, pace }) => (
            <div key={title} style={{ width: 96, textAlign: "center" }}>
              <Specimen height={28}>
                <PatternDot
                  state={state}
                  voice={1}
                  size="pip"
                  collisions={collisions}
                  pace={pace}
                  aria-label={title}
                />
              </Specimen>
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
      description="VoiceLanes: every voice keeps its sixteen cyclic dots in columns the voices share, so the patterns line up whatever their pace. The reach band, the dots step 1 plays from wherever the voice has got to, is the accent at 14%, cut square where the pattern's end breaks it. A header per voice carries its number, instrument, mute and solo; the margin shows how many times its cycle plays in a step. Click a dot to switch it and open its voice on it; right-click it to open the voice without switching it, or click a voice's header."
    >
      <SequencerStoryScope patch={patterned}>
        <Column>
          <VoiceLanes />
        </Column>
      </SequencerStoryScope>
    </StoryLayout>
  ),
}

export const OpenVoice: Story = {
  name: "Open voice",
  render: () => (
    <StoryLayout
      title="Select a dot, and its voice opens."
      description="The voice grows into a bordered card, three rows on the lanes' own columns. At the top, the voice: its name, mute and solo in the name column, mute with Enable's gear, then the VoiceOptions strip from the dots' first column — Pace with its note, Rule, Length as a slider with its value in its name, Transpose with its Scale fit, Velocity, and at the far end Channel and Instrument with the sync-instruments and built-in-synth buttons. Then the 36 px numbered dots, the Pattern stepper at their head where a closed lane has its name, the cycles in the margin. Then the selected dot's options in the DotOptions strip, Dot n · of m and its switch leading. Every setting a CC can drive has its gear (voice 4's Rule is driven, so its gear stays lit). Close is a bare × at the card's corner. Measured on each strip's own width: at full width (1416 px, the editor as the window's one column) everything is inline; narrower (1100 px) Channel and Instrument go behind ⋯, a panel of the same controls, and the dot's edits behind theirs; narrow (560 px) the strips wrap, the name first. The arrow keys, Home and End move along the dots; the close button or Escape closes the voice."
    >
      <SequencerStoryScope patch={patterned}>
        <div style={{ display: "grid", gap: 16, overflowX: "auto" }}>
          <Column width={1416}>
            <VoiceLanes />
          </Column>
          <Column width={1100}>
            <VoiceLanes />
          </Column>
          <Column width={560}>
            <VoiceLanes />
          </Column>
        </div>
        <SelectDot voice={3} dot={3} />
      </SequencerStoryScope>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [full, narrower, narrow] = await canvas.findAllByRole("group", {
      name: "Voice 4 settings",
    })
    for (const lane of canvas.getAllByRole("group", {
      name: "Voice 4 pattern",
    })) {
      await expect(lane).toHaveAttribute("data-open", "true")
    }
    const more = { name: "Channel, instrument" }
    // all of it inline at full width, the dot's edits too, once the card
    // has unfolded and its controls dropped in
    await waitFor(() =>
      expect(within(full).getByLabelText("Instrument")).toBeVisible(),
    )
    await expect(within(full).queryByRole("button", more)).toBeNull()
    const [fullDot] = canvas.getAllByRole("group", { name: "Voice 4 Dot 4" })
    await waitFor(() =>
      expect(
        within(fullDot).getByRole("button", { name: "Shift right" }),
      ).toBeVisible(),
    )
    // narrower, channel and instrument behind ⋯, a panel of the same
    await expect(within(narrower).queryByLabelText("Instrument")).toBeNull()
    await userEvent.click(within(narrower).getByRole("button", more))
    await waitFor(() =>
      expect(
        within(canvas.getByRole("dialog", more)).getByLabelText("Instrument"),
      ).toBeVisible(),
    )
    await userEvent.click(within(narrower).getByRole("button", more))
    // narrow, the strip wraps onto more than one row
    await expect(within(narrow).getByRole("button", more)).toBeVisible()
    await expect(narrow.getBoundingClientRect().height).toBeGreaterThan(
      full.getBoundingClientRect().height,
    )
  },
}

export const Timeline: Story = {
  name: "Timeline",
  render: () => (
    <StoryLayout
      title="The step editor, the lanes and the roll."
      description="StepEditor as the desktop centre column has it under the grid: the step's header (fold it with the chevron), its notes against the scale and its jump, then the lanes, the lane tabs, the CC tools and the ruler, and the roll across the column's full width, the keys and the value axis at their own widths. Voice 1 is open on its seventh dot, whose notes the roll rings and names. In the app the roll grows to the window's bottom as the column scrolls."
    >
      <SequencerStoryScope patch={patterned}>
        <Column>
          <StepEditor />
        </Column>
        <SelectDot voice={0} dot={6} />
      </SequencerStoryScope>
    </StoryLayout>
  ),
}

/** A 390 × 780 phone screen, its sheet kept inside it. */
const Phone: FC<{ children: ReactNode }> = ({ children }) => (
  <div
    style={{
      width: 390,
      height: 780,
      display: "flex",
      flexDirection: "column",
      border: "1px solid var(--midiseq-divider)",
      borderRadius: 18,
      overflow: "hidden",
      background: "var(--midiseq-background)",
      // fixed popups, as the sheet is, stay inside the screen
      transform: "translateZ(0)",
    }}
  >
    {children}
  </div>
)

const phoneDescription =
  "Below 768 px the window is one column with Grid · Step · Voices · Setup tabs. The Step tab is PhoneStep: the step editor folded to its header, with its menu in place of Copy · Paste · Clear, the open voice as two rows of eight 36 px dots with 44 px targets, the other voices as pip rows in sixteen columns, the roll taking the height left, and once a dot is selected, a bar naming it. Options opens the dot's options as a bottom sheet, DotOptions laid out as rows. A tap switches a dot and opens its voice on it; a press held on one opens its voice without switching it; a finger drawn across a voice's dots paints them, opening nothing."

export const PhoneStepTab: Story = {
  name: "Phone / Step tab",
  render: () => (
    <StoryLayout
      title="On a phone, the open voice is two rows of eight."
      description={phoneDescription}
    >
      <SequencerStoryScope patch={patterned}>
        <Phone>
          <PhoneStep className="min-h-0 flex-1" />
        </Phone>
        <SelectDot voice={0} dot={6} />
      </SequencerStoryScope>
    </StoryLayout>
  ),
}

export const PhoneSheet: Story = {
  name: "Phone / Options sheet",
  render: PhoneStepTab.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Options for voice 1 dot 7",
      }),
    )
    await expect(
      canvas.getByRole("dialog", { name: "Options for voice 1 dot 7" }),
    ).toBeVisible()
  },
}
