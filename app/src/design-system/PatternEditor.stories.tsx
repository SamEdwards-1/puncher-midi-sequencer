import type { PaceId, PatchJSON, VoiceIndex } from "@midiseq/core"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { type FC, type ReactNode, useEffect } from "react"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { SequenceGrid } from "../components/SequenceGrid/SequenceGrid"
import { SequenceRow } from "../components/SequenceRow/SequenceRow"
import { PhoneStep } from "../components/StepEditor/PhoneStep"
import { StepEditor } from "../components/StepEditor/StepEditor"
import { VoiceLanes } from "../components/VoiceLanes/VoiceLanes"
import { usePresetsPanel } from "../hooks/useSequencerView"
import { patterned, SelectDot } from "./demoPattern"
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
      description="Compare each state at full size and as a pip. Voice lanes draw holds and ties between dots."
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
      description="Click a dot to toggle it or right-click to edit it without changing the pattern. The colored band shows which dots the step reaches."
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
      description="Compare the same open voice at three widths. Enable and mute are separate. Open More voice settings to reach controls that no longer fit. Voice 4’s Rule is modulated by a CC."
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
    // The editor caps lane width, so even a wide window may fold Channel.
    await waitFor(() =>
      expect(within(full).getByLabelText("Instrument")).toBeVisible(),
    )
    // Pattern, Pace, Rule and Velocity one joined bar
    await expect(
      [
        ...(full
          .querySelector("[data-fold-group]")
          ?.querySelectorAll('[role="spinbutton"], [role="combobox"]') ?? []),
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
    // The wand and pattern length stay available at the narrowest width.
    await expect(within(narrow).getByRole("button", more)).toBeVisible()
    await expect(within(narrow).getByLabelText("Pattern")).toBeVisible()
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
      description="Open Presets from the wand beside Pattern. Change Hits, Length or Rotate to generate a Euclidean rhythm. The panel stays open while the dots update."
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
      description="Point to a rhythm or navigate with the arrow keys to preview it on the lane. Enter applies it. Escape restores the previous pattern."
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
      description="Compare the sequence settings at three widths. The middle example opens More sequencer settings. See Workstation for the chord progression button, step navigation and audition controls alongside the row."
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
      description="Expand Step 01 to edit the notes, chord and jump. Voice 1 opens on dot 7. Its notes are highlighted in the roll below the pattern lanes."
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
  "Select a dot and open Options to edit it. The sliders button opens voice settings, and the wand opens Presets. Resize Workstation below 768 px to try both phone tabs together."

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
      description="Tap the sequence summary to open the settings sheet. The chord progression button has its own target beside the summary."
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
