import {
  createDefaultPatch,
  deleteStep,
  insertStep,
  setStepNotes,
} from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { describe, expect, it, vi } from "vitest"
import en from "../../localize/en"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { tabs } from "./Radar/shared/tabs"

const key = (n: number, key: string, shiftKey = false) =>
  fireEvent.keyDown(
    document.querySelector(`[data-roll-pitch="${n}"]`) as HTMLButtonElement,
    { key, shiftKey },
  )
const setup = () => {
  const root = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  const first = setStepNotes(
    { ...createDefaultPatch(), size: 17 },
    0,
    [50, 53, 57, 60],
  )
  root.sequencerStore.patch = setStepNotes(first, 1, [45, 52, 55, 60])
  render(
    <Provider>
      <App rootStore={root} />
    </Provider>,
  )
  fireEvent.click(pad(0))
  return root
}
const pad = (index: number) =>
  document.querySelector(`[data-step-index="${index}"]`) as HTMLButtonElement
const button = (name: string) =>
  within(screen.getByRole("region", { name: "Grid" })).getByRole("button", {
    name,
  })
const choose = (name: string) => fireEvent.click(button(name))

const viewTab = (name: string) =>
  within(screen.getByRole("tablist", { name: "Step view" })).getByRole("tab", {
    name,
  })
const showView = (name: string) => fireEvent.click(viewTab(name))

describe("Radar step view", () => {
  it("keeps keyboard focus on the same chord when a preceding step is deleted and inserted", () => {
    const { sequencerStore } = setup()
    showView("Voice leading")
    const chord = pad(1)
    act(() => chord.focus())
    act(() => {
      sequencerStore.patch = deleteStep(sequencerStore.patch, 0)
    })
    expect(pad(0)).toBe(chord)
    expect(chord).toHaveFocus()
    act(() => {
      sequencerStore.patch = insertStep(sequencerStore.patch, 0)
    })
    expect(pad(1)).toBe(chord)
    expect(chord).toHaveFocus()
  })
  it("keeps wheel instructions out of the editor while showing the active metric", () => {
    setup()
    for (const tab of tabs) {
      showView(en[tab.label])
      for (const metric of tab.metrics) {
        choose(en[metric.label])
        expect(document.querySelector(".morph-adjust")).toHaveTextContent(
          en[metric.label],
        )
        expect(
          screen.queryAllByText(
            /Read the steps clockwise|Read one step per spoke|Drag to move · Tap/,
          ),
        ).toHaveLength(0)
      }
    }
  })
  it("drops wheel drafts on a tab change but keeps the range, selection and each tab's metric", () => {
    const root = setup()
    const original = root.sequencerStore.patch
    fireEvent.click(pad(1))
    showView("Voice leading")
    fireEvent.keyDown(
      screen.getByRole("slider", { name: "Last displayed step" }),
      {
        key: "ArrowLeft",
      },
    )
    // Visit every registered wheel, including when only part of the epic has landed.
    const choices = tabs.map(({ label, metrics }) => ({
      name: en[label],
      metric: en[metrics[metrics.length - 1].label],
    }))
    for (const { name, metric } of choices) {
      showView(name)
      expect(button("Apply to step")).toBeDisabled()
      choose(metric)
      key(60, "ArrowUp")
      expect(button("Apply to step")).toBeEnabled()
    }
    showView("Grid")
    for (const { name, metric } of choices) {
      showView(name)
      expect(button(metric)).toHaveAttribute("aria-pressed", "true")
      expect(pad(1)).toHaveAttribute("aria-pressed", "true")
      expect(pad(14)).toBeInTheDocument()
      expect(pad(15)).toBeNull()
      expect(button("Apply to step")).toBeDisabled()
    }
    expect(root.sequencerStore.patch).toBe(original)
  })
  it("blocks roll additions at the configured note limit but lets imported extra notes move", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = {
        ...setStepNotes(root.sequencerStore.patch, 0, [60, 64]),
        maxNotesPerStep: 2,
      }
    })
    showView("Voice leading")
    key(67, " ")
    expect(button("Apply to step")).toBeDisabled()
    expect(screen.getByText("Move or remove a note first.")).toBeInTheDocument()
    fireEvent.click(pad(1))
    key(60, "ArrowUp")
    choose("Apply to step")
    expect(root.sequencerStore.patch.steps[1].notes).toEqual([45, 52, 55, 61])
    expect(root.sequencerStore.patch.steps[0].notes).toEqual([60, 64])
  })
  it("retains the custom stride through both partial pages, rewind and view changes", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = { ...root.sequencerStore.patch, size: 48 }
    })
    const patch = root.sequencerStore.patch
    showView("Voice leading")
    const edge = (name: string, key: string) =>
      fireEvent.keyDown(screen.getByRole("slider", { name }), { key })
    edge("Last displayed step", "PageUp")
    edge("Last displayed step", "PageUp")
    edge("Last displayed step", "PageUp")
    edge("First displayed step", "PageUp")
    for (let i = 0; i < 3; i++) edge("First displayed step", "ArrowRight")
    const check = (a: number, b: number) => {
      expect(pad(a - 1)).toBeInTheDocument()
      expect(pad(b - 1)).toBeInTheDocument()
      expect(document.querySelectorAll(".motion-pad")).toHaveLength(b - a + 1)
    }
    check(20, 28)
    choose("Next page")
    check(29, 37)
    choose("Previous page")
    check(20, 28)
    choose("Steps 47–48")
    check(47, 48)
    choose("Rewind to beginning")
    check(1, 1)
    expect(pad(0)).toHaveAttribute("aria-pressed", "true")
    showView("Grid")
    showView("Voice leading")
    choose("Next page")
    check(2, 10)
    fireEvent.keyDown(pad(1), { key: "ArrowLeft" })
    expect(pad(0)).toHaveFocus()
    expect(root.sequencerStore.patch).toBe(patch)
  })
  it("hides jump chords until switched on and keeps the continuation and rules intact", () => {
    const root = setup()
    act(() => {
      const p = root.sequencerStore.patch
      root.sequencerStore.patch = {
        ...p,
        steps: p.steps.map((s, i) =>
          i === 1 ? { ...s, jump: { ...s.jump, dest: 0 } } : s,
        ),
      }
    })
    const before = root.sequencerStore.patch
    showView("Voice leading")
    const toggle = screen.getByRole("switch", { name: "Show jumps" })
    const link = () => document.querySelector('[data-jump-link="2-1"]')
    expect(link()).toBeNull()
    fireEvent.click(toggle)
    expect(link()).toBeInTheDocument()
    showView("Grid")
    showView("Voice leading")
    expect(link()).toBeInTheDocument()
    fireEvent.click(screen.getByRole("switch", { name: "Show jumps" }))
    expect(link()).toBeNull()
    expect(document.querySelector("[data-continuation]")).toBeInTheDocument()
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("previews an off-page jump with a shorter chord and cancels before a single undoable apply", () => {
    const root = setup()
    act(() => {
      const p = setStepNotes(root.sequencerStore.patch, 16, [60, 62, 64])
      root.sequencerStore.patch = {
        ...p,
        steps: p.steps.map((s, i) =>
          i === 1 ? { ...s, jump: { ...s.jump, dest: 16 } } : s,
        ),
      }
    })
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1))
    showView("Voice leading")
    fireEvent.click(screen.getByRole("button", { name: /Preview jump to 17/ }))
    expect(
      document.querySelector('.mini-ghost [data-ghost-pitch="62"]'),
    ).toBeInTheDocument()
    key(60, "Delete")
    expect(button("Apply to step")).toBeEnabled()
    expect(document.querySelector(".motion-route")).toHaveTextContent(/02.*17/)
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      choose("Play in context")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 16])
      expect(preview.mock.calls[1][1]?.steps[1].notes).toEqual([45, 52, 55])
    } finally {
      vi.useRealTimers()
    }
    showView("Intervals")
    showView("Voice leading")
    expect(button("Apply to step")).toBeDisabled()
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    expect(root.sequencerStore.patch).toBe(before)
    key(60, "Delete")
    choose("Apply to step")
    expect(root.sequencerStore.patch.steps[1].notes).toEqual([45, 52, 55])
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(before)
  })
  it("enforces both pitch lock switches and guards duplicates and the last note while retaining focus", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        0,
        [60, 61],
      )
    })
    showView("Voice leading")
    const bass = screen.getByRole("switch", { name: "Keep bass" })
    const pitches = screen.getByRole("switch", { name: "Keep pitch classes" })
    fireEvent.click(bass)
    expect(bass).toBeChecked()
    expect(pitches).not.toBeChecked()
    key(60, "ArrowDown")
    expect(button("Apply to step")).toBeDisabled()
    fireEvent.click(bass)
    key(60, "ArrowUp")
    expect(button("Apply to step")).toBeDisabled()
    fireEvent.click(pitches)
    expect(pitches).toBeChecked()
    expect(bass).not.toBeChecked()
    key(61, "ArrowUp")
    expect(button("Apply to step")).toBeDisabled()
    key(61, "PageUp")
    expect(document.querySelector('[data-roll-pitch="73"]')).toHaveFocus()
    key(73, "ArrowDown", true)
    expect(document.querySelector('[data-roll-pitch="72"]')).toHaveFocus()
    key(72, "Escape")
    expect(button("Apply to step")).toBeDisabled()
    fireEvent.click(pitches)
    key(61, "Delete")
    key(60, "Delete")
    choose("Apply to step")
    expect(root.sequencerStore.patch.steps[0].notes).toEqual([])
  })
  it("removes the Chords rail and its reserved space outside Grid", () => {
    setup()
    const rail = () => document.querySelector("[data-swatch-toggle]")
    expect(rail()).toBeInTheDocument()
    for (const view of ["Pitch classes", "Intervals", "Voice leading"]) {
      showView(view)
      expect(rail()).toBeNull()
      expect(
        pad(0)
          .closest<HTMLElement>("[data-grid-scroller]")
          ?.style.getPropertyValue("--swatch-space"),
      ).toBe("0px")
    }
    showView("Grid")
    expect(rail()).toBeInTheDocument()
  })
  it("marks only out-of-scale Voice leading notes without adding a warning row", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = {
        ...setStepNotes(root.sequencerStore.patch, 0, [53, 61, 63, 69]),
        scale: {
          tonic: 0,
          name: "major",
          steps: [0, 2, 4, 5, 7, 9, 11],
          fit: "up",
        },
      }
    })
    showView("Voice leading")
    const panel = document.querySelector(".morph-panel") as HTMLElement
    for (const selector of [".morph-pitches", ".mini-edit"]) {
      const warnings = within(
        panel.querySelector(selector) as HTMLElement,
      ).getAllByRole("img", { name: "Not in the scale" })
      expect(
        warnings.map((icon) => icon.closest(".text-error")?.textContent),
      ).toEqual(selector === ".mini-edit" ? ["D#4", "C#4"] : ["C#4", "D#4"])
    }
    expect(panel.querySelector("p.text-error")).toBeNull()
  })
  it("keeps Play in context beside the chord in both Radar headings", () => {
    setup()
    fireEvent.click(pad(1))
    for (const view of ["Intervals", "Voice leading"]) {
      showView(view)
      expect(
        button("Play in context").closest(".radar-heading"),
      ).toHaveTextContent("Am7")
    }
  })
  it("keeps the step editor notes in sync with Voice leading selection and uncommitted voicings", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    showView("Voice leading")
    const checkNotes = () => {
      const pitches = document.querySelector(".morph-pitches div")?.textContent
      expect(pitches).toBeTruthy()
      pitches?.split(" ").forEach((note, i) => {
        expect(screen.getByLabelText(`Note ${i + 1}`)).toHaveValue(note)
      })
    }
    fireEvent.click(pad(1))
    checkNotes()
    choose("Movement up")
    checkNotes()
    expect(screen.getByLabelText("Note 1")).toBeDisabled()
    expect(root.sequencerStore.patch).toBe(before)
    choose("Cancel")
    checkNotes()
    expect(screen.getByLabelText("Note 1")).toBeEnabled()
    choose("Movement up")
    fireEvent.click(pad(0))
    checkNotes()
    expect(screen.getByLabelText("Note 1")).toHaveValue("D3")
    fireEvent.click(pad(1))
    choose("Movement up")
    showView("Grid")
    expect(screen.getByLabelText("Note 2")).toHaveValue("E3")
    expect(screen.getByLabelText("Note 2")).toBeEnabled()
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("keeps Movement and Tension as separate pills with a single active metric", () => {
    setup()
    showView("Voice leading")
    for (const name of ["Movement", "Tension"]) {
      expect(button(name)).toHaveAttribute("data-size", "pill")
      choose(name)
      expect(button(name)).toHaveAttribute("aria-pressed", "true")
      expect(
        button(name === "Movement" ? "Tension" : "Movement"),
      ).toHaveAttribute("aria-pressed", "false")
    }
  })
  it("centers the step view tabs and underlines only the selected view", () => {
    setup()
    showView("Intervals")
    const row = screen.getByRole("tablist", { name: "Step view" })
    expect(row).toHaveClass("justify-center")
    expect(row).not.toHaveClass("ds-button-group")
    for (const tab of within(row).getAllByRole("tab")) {
      expect(tab).toHaveClass(
        tab.textContent === "Intervals" ? "border-theme" : "border-transparent",
      )
    }
  })
  it("opens every step view directly and keeps keyboard focus on the active tab", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    const row = screen.getByRole("tablist", { name: "Step view" })
    expect(
      within(row)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual([
      "Grid",
      "Pitch classes",
      "Intervals",
      ...tabs.map((t) => en[t.label]),
    ])
    const last = en[tabs[tabs.length - 1].label]
    expect(screen.queryByRole("button", { name: "Radar" })).toBeNull()
    const check = (name: string) => {
      const tab = viewTab(name)
      expect(tab).toHaveAttribute("aria-selected", "true")
      expect(tab).toHaveAttribute("tabindex", "0")
      expect(
        within(row)
          .getAllByRole("tab")
          .filter((t) => t.tabIndex === 0),
      ).toEqual([tab])
      expect(
        document.getElementById(tab.getAttribute("aria-controls") ?? ""),
      ).toHaveAccessibleName(name)
      expect(
        document.getElementById(tab.getAttribute("aria-controls") ?? ""),
      ).toContainElement(pad(0))
    }
    check("Grid")
    for (const [key, name] of [
      ["ArrowLeft", last],
      ["ArrowRight", "Grid"],
      ["End", last],
      ["Home", "Grid"],
      ["ArrowRight", "Pitch classes"],
    ]) {
      fireEvent.keyDown(within(row).getByRole("tab", { selected: true }), {
        key,
      })
      expect(viewTab(name)).toHaveFocus()
      check(name)
    }
    showView("Voice leading")
    check("Voice leading")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("auditions the following chord after an Intervals pad without moving the selection or crossing a gap", () => {
    const root = setup()
    act(() => {
      const patch = setStepNotes(root.sequencerStore.patch, 2, [48, 55])
      root.sequencerStore.patch = setStepNotes(patch, 4, [55])
    })
    showView("Intervals")
    const before = root.sequencerStore.patch
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      fireEvent.click(pad(1))
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1])
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1, 2])
      expect(pad(1)).toHaveAttribute("aria-pressed", "true")
      fireEvent.click(pad(2))
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1, 2, 2])
      expect(root.sequencerStore.patch).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
  it("hears both sides of an edited chord and never follows beyond the active grid or into a rest or skip", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        2,
        [55],
      )
    })
    fireEvent.click(pad(1))
    showView("Intervals")
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      const hear = () => {
        preview.mockClear()
        choose("Play in context")
        act(() => {
          vi.advanceTimersByTime(5000)
        })
        return preview.mock.calls.map(([step]) => step)
      }
      expect(hear()).toEqual([0, 1, 2])
      const patch = root.sequencerStore.patch
      for (const state of ["rest", "skip"] as const) {
        act(() => {
          root.sequencerStore.patch = {
            ...patch,
            steps: patch.steps.map((s, i) => (i === 2 ? { ...s, state } : s)),
          }
        })
        expect(hear()).toEqual([0, 1])
      }
      act(() => {
        root.sequencerStore.patch = { ...patch, size: 2 }
      })
      expect(hear()).toEqual([0, 1])
    } finally {
      vi.useRealTimers()
    }
  })
  it("plays the resolution after a Voice leading draft and cancels it when the draft is discarded", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        2,
        [55],
      )
    })
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1))
    showView("Voice leading")
    choose("Movement up")
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      choose("Play in context")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 2])
      expect(preview.mock.calls[1][1]?.steps[1].notes).not.toEqual(
        before.steps[1].notes,
      )
      expect(preview.mock.calls[2][1]?.steps[2]).toBe(before.steps[2])
      choose("Play in context")
      choose("Cancel")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 2, 0])
      expect(root.sequencerStore.patch).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
  it("can move one note by a semitone even when both chords score zero tension", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        0,
        [60, 64, 67],
      )
    })
    const before = root.sequencerStore.patch
    showView("Voice leading")
    choose("Tension")
    key(64, "ArrowDown")
    expect(root.sequencerStore.patch).toBe(before)
    expect(pad(0)).toHaveAccessibleName(/Cm$/)
    key(63, "ArrowUp")
    expect(button("Apply to step")).toBeDisabled()
    key(64, "ArrowDown")
    choose("Apply to step")
    expect(root.sequencerStore.patch.steps[0].notes).toEqual([60, 63, 67])
  })
  it("auditions a revoicing without writing it and applies only that step as one undo", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    showView("Voice leading")
    fireEvent.click(pad(1))
    choose("Movement up")
    expect(root.sequencerStore.patch).toBe(before)
    const preview = vi.spyOn(root.player, "previewStep")
    choose("Play in context")
    const draft = preview.mock.calls.at(-1)?.[1]
    expect(draft?.steps[1].notes).not.toEqual(before.steps[1].notes)
    choose("Apply to step")
    expect(root.sequencerStore.patch).toEqual(draft)
    expect(root.sequencerStore.patch.voices).toEqual(before.voices)
    expect(root.sequencerStore.patch.steps[0]).toEqual(before.steps[0])
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(before)
  })
  it("can change tension after a gap and drops the draft on cancel or selection change", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    showView("Voice leading")
    choose("Tension")
    choose("Tension up")
    expect(button("Apply to step")).toBeEnabled()
    choose("Cancel")
    expect(button("Apply to step")).toBeDisabled()
    choose("Tension up")
    fireEvent.click(pad(1))
    fireEvent.click(pad(0))
    expect(button("Apply to step")).toBeDisabled()
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("still hears the second step when a ticker stall shifts the first preview", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = { ...root.sequencerStore.patch, pace: "1bar" }
    })
    showView("Voice leading")
    fireEvent.click(pad(1))
    vi.useFakeTimers()
    try {
      choose("Play in context")
      const first = root.player.preview
      if (!first) throw new Error("First step did not start")
      expect(first.step).toBe(0)
      act(() => {
        vi.advanceTimersByTime(600)
        root.player.tick()
      })
      expect(root.player.preview?.end).toBeGreaterThan(first.end)
      act(() => {
        vi.advanceTimersByTime(4000)
      })
      expect(root.player.preview?.step).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it("extends the selection beyond step 16 without moving the voice-leading anchor", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = { ...root.sequencerStore.patch, size: 64 }
    })
    showView("Voice leading")
    fireEvent.click(pad(15))
    fireEvent.keyDown(pad(15), { key: "ArrowRight", shiftKey: true })
    expect(pad(16)).toHaveFocus()
    fireEvent.keyDown(pad(16), { key: "ArrowRight", shiftKey: true })
    expect(pad(17)).toHaveFocus()
    showView("Grid")
    for (const index of [15, 16, 17])
      expect(pad(index)).toHaveAttribute("aria-pressed", "true")
    expect(pad(15)).toHaveAttribute("tabindex", "0")
  })
  it("keeps the chosen step view after editing in the phone's Step tab", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      setup()
      showView("Intervals")
      fireEvent.click(screen.getByRole("tab", { name: "Step" }))
      fireEvent.click(screen.getByRole("tab", { name: "Grid" }))
      expect(viewTab("Intervals")).toHaveAttribute("aria-selected", "true")
      showView("Grid")
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("keeps the selected group across analysis tabs and the numbered grid", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1), { shiftKey: true })
    showView("Pitch classes")
    expect(viewTab("Pitch classes")).toHaveAttribute("aria-selected", "true")
    expect(pad(0)).toHaveAccessibleName(/Dm7/)
    showView("Intervals")
    expect(pad(1)).toHaveAttribute("data-match", "true")
    showView("Grid")
    expect(pad(0)).not.toHaveAccessibleName(/Dm7/)
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    showView("Intervals")
    expect(viewTab("Intervals")).toHaveAttribute("aria-selected", "true")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("updates the chord after an edit and keeps keyboard and menu actions on the same pad", () => {
    const root = setup()
    showView("Pitch classes")
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        1,
        [48, 52, 55],
      )
    })
    expect(pad(1)).toHaveAccessibleName(/C$/)
    fireEvent.keyDown(pad(0), { key: "ArrowRight" })
    expect(pad(1)).toHaveFocus()
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    fireEvent.contextMenu(pad(1))
    expect(screen.getByRole("menu", { name: "Step 2" })).toBeInTheDocument()
  })
  it("keeps focus when keyboard navigation crosses a voice leading page boundary", () => {
    setup()
    showView("Voice leading")
    fireEvent.keyDown(pad(0), { key: "End" })
    expect(pad(16)).toHaveFocus()
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
    showView("Grid")
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
  })
})
