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
import { SequenceGrid } from "../components/SequenceGrid/SequenceGrid"
import { SequenceRow } from "../components/SequenceRow/SequenceRow"
import { PhoneStep } from "../components/StepEditor/PhoneStep"
import { StepEditor } from "../components/StepEditor/StepEditor"
import { VoiceLanes } from "../components/VoiceLanes/VoiceLanes"
import {
  usePhoneOpenVoice,
  usePresetsPanel,
  useSetSelectedDot,
} from "../hooks/useSequencerView"
import {
  type DotCollision,
  type DotState,
  dotState,
  PatternDot,
} from "./PatternDot"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

// the spacing scale's steps (styles.css), which the specimens are set out by
const SECTION = "var(--midiseq-space-section)"
const PANEL = "var(--midiseq-space-panel)"
const STRIP = "var(--midiseq-space-strip)"
const GROUP = "var(--midiseq-space-group)"

const meta = {
  title: "Sequencer/Pattern editor",
  parameters: {
    docs: {
      description: {
        component:
          "The pattern editor (direction A, Timeline, from the design canvas linked in the design-system README) as the app draws it: the dot vocabulary, the voice lanes with their reach bands, a voice open with its settings in a strip over its dots and the dot's options in one under them, its Presets panel from the wand with the presets list and a pointed-at preset tried on the card, the sequencer's settings in a strip over the grid, the step editor over the lanes and the roll, and the phone's Step tab and its options, voice, Presets, preset list and Sequence sheets. Each story has a disposable RootStore and Jotai scope, so edits stay in it.",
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
      0: { accent: "+", articulation: "hold" },
      2: { on: false, articulation: "tie" },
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
      2: { accent: "-", articulation: "tie" },
      3: { condition: "3:3" },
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
        <div
          className="ds-row"
          style={{ gap: SECTION, padding: `${SECTION} ${STRIP}` }}
        >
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
        <div className="ds-row" style={{ gap: SECTION, padding: STRIP }}>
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
      description="The voice grows into a bordered card, three rows on the lanes' own columns. At the top, the voice: its name, mute and solo in the name column, mute with Enable's gear, then the VoiceOptions strip from the dots' first column — the Presets wand, which never folds, then three groups each joined into one bar as a button group is, every field under its own name: Pattern, which never folds, with Pace and its note, Rule and Velocity; Gate alone, a slider in a field's frame with its value in its name; Transpose with its Scale fit. At the far end Instrument grouped with its link (a broken link while unlinked) and the built-in synth's mute, one field, then Channel. Then the 36 px numbered dots, numbered under the reach band in the roll ruler's type, the cycles just before the first. With the column scrolled to its end, opening another voice keeps this one open. Then the selected dot's options in the DotOptions strip, Dot n · of m and its switch leading. Every setting a CC can drive has its gear (voice 4's Rule is driven, so its gear stays lit). Close is a bare × at the card's corner. Measured on each strip's own width: at full width (1416 px, the editor as the window's one column) all of them are inline; narrower (1100 px) Channel and Instrument go behind ⋯, a panel of the same controls, and the dot's edits behind theirs; narrow (560 px) the voice's settings fold behind ⋯ one after another, the least used first (Channel, Instrument, Velocity, Gate, Transpose with its fit, Rule), the Pattern group losing its parts from its far end so what is left stays one bar, leaving Pattern, Pace and Rule, and the dot's strip wraps, the name first. The arrow keys, Home and End move along the dots; the close button or Escape closes the voice."
    >
      <SequencerStoryScope patch={patterned}>
        <div style={{ display: "grid", gap: PANEL, overflowX: "auto" }}>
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
    const more = { name: "More voice settings" }
    // all of it inline at full width, the dot's edits too, once the card
    // has unfolded and its controls dropped in
    await waitFor(() =>
      expect(within(full).getByLabelText("Channel")).toBeVisible(),
    )
    await expect(within(full).queryByRole("button", more)).toBeNull()
    // Pattern, Pace, Rule and Velocity one joined bar
    await expect(
      [
        ...(full
          .querySelector("[data-fold-group]")
          ?.querySelectorAll("input") ?? []),
      ].map((input) => input.getAttribute("aria-label")),
    ).toEqual(["Pattern", "Pace", "Rule", "Velocity"])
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
        within(
          canvas.getByRole("dialog", { name: "More voice settings" }),
        ).getByLabelText("Instrument"),
      ).toBeVisible(),
    )
    await userEvent.click(within(narrower).getByRole("button", more))
    // narrow, all but the Pattern group's Pace and Rule behind ⋯, still one
    // row, the wand still there
    await expect(within(narrow).getByRole("button", more)).toBeVisible()
    await expect(within(narrow).getByLabelText("Pace")).toBeVisible()
    await expect(within(narrow).getByLabelText("Rule")).toBeVisible()
    await expect(
      within(narrow).getByRole("button", { name: "Presets" }),
    ).toBeVisible()
    await expect(within(narrow).queryByLabelText("Velocity")).toBeNull()
    await expect(within(narrow).queryByLabelText("Gate")).toBeNull()
    await expect(narrow.getBoundingClientRect().height).toBe(
      full.getBoundingClientRect().height,
    )
  },
}

/** Opens the Presets panel of `voice`, whose card is open. */
const OpenPresets: FC<{ voice: VoiceIndex }> = ({ voice }) => {
  const [, setPresets] = usePresetsPanel()
  useEffect(() => {
    setPresets(voice)
  }, [voice, setPresets])
  return null
}

export const PresetsPanel: Story = {
  name: "Presets panel",
  render: () => (
    <StoryLayout
      title="The wand before Pattern opens the voice's Presets."
      description="PresetsPanel, from the wand that leads the open voice's strip, a bare icon with Presets its tooltip and its name read out, lit in the voice's colour while the panel is open; the wand never folds behind ⋯, staying with Pattern as the strip narrows. The panel hangs below the card in the top layer, its left edge on the wand, so the dots stay in view while it changes them; where it doesn't fit below and there is more room above, it stands on the card's top instead, and where it fits on neither side it takes the roomier one and its list scrolls. At the top, Preset names the rhythm the dots are or says Custom, over the presets list (see Presets list): Percussion and Melody side by side where the panel has room, one over the other at 560 px. Under it the Euclidean steppers Hits, Length and Rotate, read from the dots (how many are on, the pattern's length, how far they are E(hits, length) turned) and redrawing them as E(hits, length) at once; then the voice's own Pace, the strip's control, and the Edit bar, Reverse, Invert, Mirror, Double, Halve, Random, beside Clear and Fill. The footer says what the dots are — n of m on and not Euclidean, or E(h, l) and the rhythm it names — and how many dots one step reaches. Every change is one undo, a held stepper's run one too. Escape or a press outside closes it, Escape giving the wand the focus. At 1416, 1100 and 560 px."
    >
      <SequencerStoryScope patch={patterned}>
        <div style={{ display: "grid", gap: PANEL, overflowX: "auto" }}>
          {[1416, 1100, 560].map((width) => (
            <Column key={width} width={width}>
              <VoiceLanes />
              {/* room for the panel under the card */}
              <Ground height={width === 560 ? 640 : 600} />
            </Column>
          ))}
        </div>
        <SelectDot voice={1} dot={0} />
        <OpenPresets voice={1} />
      </SequencerStoryScope>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const panels = await canvas.findAllByRole("dialog", {
      name: "Voice 2 · Presets",
    })
    await expect(panels).toHaveLength(3)
    for (const wand of canvas.getAllByRole("button", { name: "Presets" })) {
      await expect(wand).toHaveAttribute("aria-expanded", "true")
    }
    const [panel] = panels
    await expect(
      panel.querySelector("[data-preset-current]")?.textContent,
    ).toBe("Custom")
    await expect(
      within(panel).getByRole("listbox", { name: "Preset" }),
    ).toBeInTheDocument()
    await expect(within(panel).getByLabelText("Hits")).toHaveValue("6")
    await expect(within(panel).getByLabelText("Length")).toHaveValue("8")
  },
}

export const PresetsList: Story = {
  name: "Presets list",
  render: () => (
    <StoryLayout
      title="The Presets panel lists the named rhythms at its top, and previews one on the card."
      description="PresetList, the top of the Presets panel: the presets under Percussion (Drums, Clave & Latin, Polymeters, Variations) and Melody (Pulses, Phrases), side by side where the panel has room and one over the other where it hasn't, scrolling past 384 px or the room the panel has. Each option is its name in the language shown (clave, tresillo, bossa nova, cáscara and habanera kept as they are), its dots drawn as the condition menu draws passes (filled for on, hollow for off, larger for an accent, dashed for a ghost note, a short bar for a dot held from the one before), and at the right its pace with its note and, where it has one, its rule; the rhythm the dots are has a check, and its name is beside Preset (Custom where they are none). One listbox: Up and Down move through it, Left and Right across to the same place in the other section, Home, End and a letter as a list's do, Enter or Space chooses. Pointing at an option, or lighting it with the keys, shows it on the card's own 36 px dots, dashed, with the reach band at the preset's pace against the step; the strip's Pattern and Pace and the panel's footer stay as the voice has them until it is chosen, and leaving the list, its losing the focus or Escape puts the dots back without an undo. Choosing it sets the dots, the pattern length, the pace and any rule, one undo. Here Son clave 3–2 is pointed at."
    >
      <SequencerStoryScope patch={patterned}>
        <Column width={1416}>
          <VoiceLanes />
          {/* room for the panel and its list under the card */}
          <Ground height={620} />
        </Column>
        <SelectDot voice={1} dot={0} />
        <OpenPresets voice={1} />
      </SequencerStoryScope>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const panel = await canvas.findByRole("dialog", {
      name: "Voice 2 · Presets",
    })
    const list = within(panel).getByRole("listbox", { name: "Preset" })
    const clave = list.querySelector("[data-preset='son-clave-3-2']")
    if (!(clave instanceof HTMLElement)) throw new Error("no Son clave 3–2")
    await userEvent.hover(clave)
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll(
          "[data-dot-of^='1:'][data-previewed='true']",
        ),
      ).toHaveLength(16),
    )
    // nothing chosen yet
    await expect(
      panel.querySelector("[data-preset-current]")?.textContent,
    ).toBe("Custom")
  },
}

/**
 * The grid's pane under the row: just its dotted ground, the steps left
 * out, as tall as what opens over it needs.
 */
const Ground: FC<{ height: number }> = ({ height }) => (
  <div
    style={{
      height,
      backgroundImage:
        "radial-gradient(var(--midiseq-grid-dot) 1px, transparent 1px)",
      backgroundSize: "12px 12px",
    }}
  />
)

/** A custom loop, so its end stepper comes in beside it, and a transpose. */
const rowPatch = (patch: PatchJSON): PatchJSON => ({
  ...patterned(patch),
  loop: { mode: "custom", end: 11 },
  transposeAmt: 7,
})

export const SequenceRowWidths: Story = {
  name: "Sequence row",
  render: () => (
    <StoryLayout
      title="The sequencer's settings, as a strip over the grid."
      description="SequenceRow, between the top bar and the grid in the grid's column, built as the dot strip is: a small name over each control, what is lit in the theme colour. Its steps (Size, Pace with its note, Direction as six glyphs with the chosen one named, Loop, a custom loop's end beside it), a hairline, its pitch (Scale's tonic and name with the detect wand, Transpose, Recording fit), a hairline, and the two set once and left (Notes per step, Sync voices). Where the strip itself hasn't the room — measured on its own width, as the voice strip is — they go behind ⋯ one after another, the least used first (Sync voices, Notes per step, Recording fit, Transpose, Loop, Direction, Pace, Scale, Size), so the row never wraps, and ⋯ opens a small panel of the same controls in the row's order, gears and all (the second strip, a 1440 px window's grid column, has it open; the third, 520 px, a narrow one-column window, keeps the fewest). A hairline with all of a group on one side of it behind ⋯ goes unseen. In the app, while Audition step is on, a copy of the selected step closes the row at its far right, after ⋯. The scales found in the notes head the scale menu, each with a bar for how well it fits; the wand takes the best. Every setting a CC can drive has its gear at the control's corner while hovered, and shows a step's value in the envelopes' colour while one drives it. In the app the row is stuck to the column's top, the grid shrinking under it as the column scrolls; the patch's name and Audition step sit on chips in the grid pane's top corners."
    >
      <SequencerStoryScope patch={rowPatch}>
        <div style={{ display: "grid", gap: SECTION, overflowX: "auto" }}>
          {[1344, 1100, 520].map((width) => (
            <div key={width} style={{ display: "grid", gap: GROUP }}>
              <div className="ds-mini-label">{width} px</div>
              <Column width={width}>
                <SequenceRow />
                {/* room under the middle one for its ⋯ panel */}
                <Ground height={width === 1100 ? 140 : 44} />
              </Column>
            </div>
          ))}
        </div>
      </SequencerStoryScope>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [wide, middle, narrow] = await canvas.findAllByRole("group", {
      name: "Sequencer",
    })
    const more = { name: "More sequencer settings" }
    await expect(
      within(wide).getByRole("group", { name: "Notes per step" }),
    ).toBeVisible()
    await expect(within(wide).queryByRole("button", more)).toBeNull()
    await expect(within(narrow).getByRole("button", more)).toBeVisible()
    await userEvent.click(within(middle).getByRole("button", more))
    await expect(
      within(middle).getByRole("dialog", { name: "More sequencer settings" }),
    ).toBeVisible()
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
  "Below 768 px the window is one column with Grid · Step tabs. The Step tab is PhoneStep: the step editor folded to its header, with its menu in place of Copy · Paste · Clear, the open voice as two rows of eight 36 px dots with 44 px targets, its summary and its settings button beside its name, the other voices as pip rows in sixteen columns, the roll taking the height left, and once a dot is selected, a bar naming it. Options opens the dot's options as a bottom sheet, DotOptions laid out as rows; the settings button opens the voice's, VoiceOptions laid out as rows; the wand beside it opens the Presets sheet, the Presets panel as rows — Preset, a field whose list is a sheet of its own grouped under Percussion and Melody, Hits, Length and Rotate with 44 px steppers, Pace, and the edits as a bar that wraps — which stays open as each change lands on the card behind it. A tap switches a dot and opens its voice on it; a press held on one opens its voice without switching it; a finger drawn across a voice's dots paints them, opening nothing."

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

export const PhoneVoiceSheet: Story = {
  name: "Phone / Voice sheet",
  render: PhoneStepTab.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Voice 1 settings" }),
    )
    await expect(
      canvas.getByRole("dialog", { name: "Voice 1 settings" }),
    ).toBeVisible()
  },
}

const openPresetsSheet = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await userEvent.click(
    await canvas.findByRole("button", { name: "Voice 1 · Presets" }),
  )
  const sheet = canvas.getByRole("dialog", { name: "Voice 1 · Presets" })
  await expect(sheet).toBeVisible()
  return { canvas, sheet }
}

export const PhonePresetsSheet: Story = {
  name: "Phone / Presets sheet",
  render: PhoneStepTab.render,
  play: async ({ canvasElement }) => {
    const { sheet } = await openPresetsSheet(canvasElement)
    await expect(
      within(sheet).getByRole("button", { name: "Hits up" }),
    ).toBeVisible()
  },
}

export const PhonePresetListSheet: Story = {
  name: "Phone / Preset list sheet",
  render: PhoneStepTab.render,
  play: async ({ canvasElement }) => {
    const { canvas, sheet } = await openPresetsSheet(canvasElement)
    await userEvent.click(
      within(sheet).getByRole("button", { name: /^Preset / }),
    )
    const list = canvas.getByRole("dialog", { name: "Preset" })
    await expect(
      within(list).getByRole("listbox", { name: "Preset" }),
    ).toBeVisible()
  },
}

export const PhoneSequenceSheet: Story = {
  name: "Phone / Sequence sheet",
  render: () => (
    <StoryLayout
      title="On a phone, the sequencer's settings are a line over the grid."
      description="The Grid tab: the patch's name and Audition step in a title bar, then SequenceSummary, one 56 px line, all of it one target, saying what the sequencer's settings are — size, the pace with its note, the direction's glyph, the loop (Rec, All, or a custom loop's steps), the scale and the transpose — over the grid and its actions. A tap opens the Sequence sheet (opened here): the sequence row's controls as rows, 44 px tall beside their names, in its order and groups — Size, Pace, Direction as six glyphs with the chosen one named under its name, Loop (Custom brings its end in a row under it); Scale's tonic and name with the wand, the scales found in the notes as chips under them, Transpose, Recording fit; Notes per step and Sync voices — gears and all, then Done. The close × is a bare glyph."
    >
      <SequencerStoryScope patch={rowPatch}>
        <Phone>
          <SequenceGrid
            className="min-h-0 flex-1"
            stepEditor={false}
            sequenceRow={false}
          />
        </Phone>
      </SequencerStoryScope>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Sequencer settings:/ }),
    )
    const sheet = canvas.getByRole("dialog", { name: "Sequencer settings" })
    await expect(sheet).toBeVisible()
    await expect(
      within(sheet).getByRole("button", { name: "Loop end up" }),
    ).toBeVisible()
  },
}
