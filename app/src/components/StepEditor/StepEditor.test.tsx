import {
  createDefaultPatch,
  ScaleJSON,
  setStepNotes,
  VoiceRule,
} from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { editItem } from "../../test/menus"
import { stepName } from "../../test/names"
import { makeScale } from "../../theory/scales"
import { App } from "../App/App"

let rootStore: RootStore

const patch = () => rootStore.sequencerStore.patch
const selectStep = (number: number) =>
  fireEvent.click(screen.getByRole("button", { name: stepName(number) }))
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))

const setup = (notes: number[] = [], scale: ScaleJSON | null = null) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
  })
  rootStore.sequencerStore.patch = {
    ...setStepNotes(createDefaultPatch(), 0, notes),
    scale,
  }
  render(<App rootStore={rootStore} />)
  selectStep(1)
}

describe("step editor", () => {
  it("follows the step picked in the grid", () => {
    setup()
    selectStep(5)
    expect(screen.getByRole("heading", { name: "Step 05" })).toBeInTheDocument()
  })

  it("folds away to its header, and remembers it", () => {
    setup([60, 64], makeScale(9, "minor", "ignore"))
    const fold = () =>
      screen.getByRole("button", { name: /(Collapse|Expand) the step editor/ })
    expect(fold()).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByLabelText("Note 1")).toBeInTheDocument()

    click("Collapse the step editor")
    expect(fold()).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByLabelText("Note 1")).toBeNull()
    expect(screen.queryByRole("button", { name: "Add note" })).toBeNull()
    // the header stays, with the step's state, and the envelope editor
    expect(screen.getByRole("heading", { name: "Step 01" })).toBeInTheDocument()
    expect(screen.getByLabelText("State")).toBeInTheDocument()
    expect(
      screen.getByRole("region", { name: "Velocity & CCs" }),
    ).toBeInTheDocument()
    expect(localStorage.getItem("midiseq.stepEditorOpen")).toBe("false")

    click("Expand the step editor")
    expect(fold()).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByLabelText("Note 1")).toHaveValue("C4")
    expect(localStorage.getItem("midiseq.stepEditorOpen")).toBe("true")
  })

  it("heads the step with its scale, pace and notes", () => {
    setup([57, 60, 64], makeScale(9, "minor", "ignore"))
    const editor = within(screen.getByRole("region", { name: "Step Editor" }))
    expect(document.querySelector("[data-step-scale]")?.textContent).toMatch(
      /^A .* · /,
    )
    expect(
      within(editor.getByRole("list", { name: "Notes" }))
        .getAllByRole("listitem")
        .map((chip) => chip.textContent),
    ).toEqual(["A3", "C4", "E4"])
    expect(document.querySelector("[data-note-count]")).toHaveTextContent(
      "3 of 4",
    )
  })

  it("keeps room for four notes, so the editor holds its height as steps change", () => {
    setup([60])
    const empty = () => document.querySelectorAll("[data-empty-note]").length
    expect(empty()).toBe(3)
    click("Add note")
    expect(empty()).toBe(2)
    selectStep(2)
    expect(empty()).toBe(4)
  })

  it("adds, edits and removes notes", () => {
    setup()
    expect(screen.getByText(/No notes\./)).toBeInTheDocument()

    click("Add note")
    expect(patch().steps[0].notes).toEqual([60])
    // the field shows the name, and is one that can be typed into
    expect(screen.getByLabelText("Note 1")).toHaveValue("C4")

    click("Note 1 up")
    expect(patch().steps[0].notes).toEqual([61])
    expect(screen.getByLabelText("Note 1")).toHaveValue("C#4")

    // a bare glyph, as every remove is
    expect(
      screen.getByRole("button", { name: "Remove note 1" }),
    ).toHaveAttribute("data-bare", "true")
    click("Remove note 1")
    expect(patch().steps[0].notes).toEqual([])
  })

  it("keeps every note while one is stepped up past another", () => {
    setup([57, 60, 64])

    // 58, 59, then 60 is taken so it carries on to 61, then 62
    for (let click = 0; click < 4; click++) {
      fireEvent.click(screen.getByRole("button", { name: "Note 1 up" }))
    }
    expect(patch().steps[0].notes).toEqual([62, 60, 64])

    // and the row stays where it is, so the same button keeps the same note
    fireEvent.click(screen.getByRole("button", { name: "Note 2 up" }))
    expect(patch().steps[0].notes).toEqual([62, 61, 64])
  })

  it("takes a note name typed into the field", () => {
    setup([60])
    const type = (text: string) => {
      const field = screen.getByLabelText("Note 1")
      fireEvent.focus(field)
      fireEvent.change(field, { target: { value: text } })
      fireEvent.keyDown(field, { key: "Enter" })
    }

    type("G#5")
    expect(patch().steps[0].notes).toEqual([80])

    // a bare letter stays in the octave the field is on
    type("D")
    expect(patch().steps[0].notes).toEqual([74])

    // what isn't a note leaves it alone, as does an octave out of range
    type("H4")
    expect(patch().steps[0].notes).toEqual([74])
    type("C10")
    expect(patch().steps[0].notes).toEqual([74])

    // and the field only ever holds note-name characters
    const field = screen.getByLabelText("Note 1")
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: "x!F#2" } })
    expect((field as HTMLInputElement).value).toBe("F#2")
    fireEvent.keyDown(field, { key: "Escape" })
    expect(patch().steps[0].notes).toEqual([74])
  })

  it("transposes the whole step", () => {
    setup([60, 64])
    click("Transpose up an octave")
    expect(patch().steps[0].notes).toEqual([72, 76])
    click("Transpose down a semitone")
    expect(patch().steps[0].notes).toEqual([71, 75])
  })

  it("changes a step's state", () => {
    setup()
    fireEvent.change(screen.getByLabelText("State"), {
      target: { value: "skip" },
    })
    expect(patch().steps[0].state).toBe("skip")
  })

  it("shows the step's chord diagram, not the scale's keys", () => {
    setup([57, 60, 64], makeScale(0, "major", "ignore"))
    // every voice on, each playing a note of its own, so all three sound
    act(() => {
      const voices = patch().voices.map((voice) => ({
        ...voice,
        enabled: true,
      }))
      rootStore.sequencerStore.patch = { ...patch(), voices }
    })
    const editor = screen.getByRole("region", { name: "Step Editor" })
    const keys = within(editor).getByRole("img", { name: "Am: A C E" })
    expect(keys).toHaveAttribute("data-chord-keys")
    expect(within(editor).queryByRole("img", { name: /^C major/ })).toBeNull()
    expect(
      [...keys.querySelectorAll('[data-lit="true"]')].map((key) =>
        key.getAttribute("data-pitch"),
      ),
    ).toEqual(["0", "4", "9"])
    expect(keys.querySelector("[data-mark]")?.parentElement).toHaveAttribute(
      "data-pitch",
      "9",
    )
    expect(editor.querySelector("[data-chord-name]")).toHaveTextContent("Am")

    // the lowest note under another root is the bass after a slash
    act(() => {
      rootStore.sequencerStore.patch = setStepNotes(patch(), 0, [52, 55, 60])
    })
    expect(within(editor).getByRole("img", { name: "C/E: C E G" })).toBe(
      editor.querySelector("[data-chord-keys]"),
    )
  })

  it("names only the notes the voices that are on play", () => {
    // only the first voice is on, and it plays the lowest note
    setup([57, 60, 64])
    const editor = screen.getByRole("region", { name: "Step Editor" })
    expect(editor.querySelector("[data-chord-keys]")).toHaveAccessibleName("A")
  })

  it("keeps the chord diagram in place, greyed with none lit, with no notes", () => {
    setup([], makeScale(0, "major", "ignore"))
    const keys = document.querySelector("[data-chord-keys]")
    expect(keys).toHaveAttribute("data-muted", "true")
    expect(keys).toHaveAccessibleName("No notes")
    expect(keys?.querySelector('[data-lit="true"]')).toBeNull()
    expect(keys?.querySelector("[data-mark]")).toBeNull()
  })

  it("marks the notes out of the scale", () => {
    // a scale that only names the notes, so C# is kept as it is
    setup([61, 62], makeScale(0, "major", "ignore"))
    expect(screen.getByLabelText("Note 1")).toHaveAttribute(
      "aria-invalid",
      "true",
    )
    expect(screen.getByLabelText("Note 2")).not.toHaveAttribute("aria-invalid")
    expect(
      screen.getAllByRole("img", { name: "Not in the scale" }),
    ).toHaveLength(1)
  })

  it("marks notes past the limit and trims them on request", () => {
    setup([48, 52, 55, 60, 64])
    expect(screen.getByText(/past the limit/)).toBeInTheDocument()

    click("Trim to limit")
    expect(patch().steps[0].notes).toEqual([48, 52, 55, 60])
    expect(screen.queryByText(/past the limit/)).toBeNull()
  })

  it("marks the notes too high to be played, whatever order they came in", () => {
    setup([64, 48, 52, 55, 60])
    const row = (name: string) =>
      screen.getByLabelText(name).closest("[data-beyond]")
    expect(row("Note 1")).toHaveAttribute("data-beyond", "true")
    expect(row("Note 5")).toHaveAttribute("data-beyond", "false")
  })

  it("dots each note with the voices whose rules can play it", () => {
    setup([64, 60, 67])
    const voicesOf = (name: string) =>
      within(screen.getByLabelText(name).parentElement as HTMLElement)
        .queryByRole("img")
        ?.getAttribute("aria-label") ?? null

    // only the first voice is on, and it plays the lowest note
    expect(voicesOf("Note 1")).toBeNull()
    expect(voicesOf("Note 2")).toBe("Voices 1")
    expect(voicesOf("Note 3")).toBeNull()

    const rule = (index: number, voiceRule: VoiceRule, enabled = true) =>
      act(() => {
        const voices = [...patch().voices]
        voices[index] = { ...voices[index], rule: voiceRule, enabled }
        rootStore.sequencerStore.patch = { ...patch(), voices }
      })
    rule(1, "highest")
    rule(2, "ends")
    expect(voicesOf("Note 1")).toBeNull()
    expect(voicesOf("Note 2")).toBe("Voices 1, 3")
    expect(voicesOf("Note 3")).toBe("Voices 2, 3")

    // a rule that moves about can come to any of them
    rule(3, "random")
    expect(voicesOf("Note 1")).toBe("Voices 4")
    expect(voicesOf("Note 2")).toBe("Voices 1, 3, 4")

    // and a voice that is off plays none
    rule(3, "random", false)
    expect(voicesOf("Note 1")).toBeNull()
  })

  it("copies a step onto another and clears one", () => {
    setup([60, 64])
    click("Copy")
    selectStep(3)
    click("Paste")
    expect(patch().steps[2].notes).toEqual([60, 64])

    click("Clear")
    expect(patch().steps[2].notes).toEqual([])
    // the copy is still on the clipboard
    click("Paste")
    expect(patch().steps[2].notes).toEqual([60, 64])
  })

  it("undoes an edit made here", () => {
    setup()
    click("Add note")
    expect(patch().steps[0].notes).toEqual([60])

    fireEvent.click(editItem("Undo"))
    expect(patch().steps[0].notes).toEqual([])
  })
})
