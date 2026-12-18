import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

let rootStore: RootStore

const setup = (edit: (patch: PatchJSON) => PatchJSON = (patch) => patch) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = edit(createDefaultPatch())
  render(<App rootStore={rootStore} />)
}

const open = async () => {
  const row = screen.getByRole("group", { name: "Sequencer" })
  const item = within(row).getByRole("button", {
    name: "Insert chord progression",
  })
  await act(async () => {
    fireEvent.click(item)
  })
  return opened("Insert chord progression")
}

const press = (dialog: HTMLElement, name: string) =>
  act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name }))
  })

const withNotes = (patch: PatchJSON): PatchJSON => ({
  ...patch,
  pace: "16th",
  steps: patch.steps.map((step, index) =>
    index < 2 ? { ...step, notes: [60] } : step,
  ),
})

const summary = () =>
  document.querySelector("[data-chord-summary]")?.textContent ?? ""

describe("the chord progression dialog", () => {
  it("inserts the edited custom order after visiting presets and undoes it together", async () => {
    setup()
    const before = rootStore.sequencerStore.patch
    const dialog = await open()
    await press(dialog, "Custom")
    const insert = within(dialog).getByRole<HTMLButtonElement>("button", {
      name: "Insert",
    })
    expect(insert.disabled).toBe(true)
    await press(dialog, "Add C")
    await press(dialog, "Add G")
    await press(dialog, "Move earlier")
    await press(dialog, "Presets")
    await press(dialog, "Custom")
    const names = () =>
      Array.from(
        dialog.querySelectorAll("[data-chord-name]"),
        (el) => el.textContent,
      )
    expect(names()).toEqual(["G", "C"])
    await press(dialog, "Remove")
    expect(names()).toEqual(["C"])
    await press(dialog, "Add Am")
    await press(dialog, "Insert")
    const after = rootStore.sequencerStore.patch
    expect(after.steps[0].notes).toContain(60)
    expect(after.steps[1].notes.map((note) => note % 12)).toContain(9)
    act(() => rootStore.history.undo())
    expect(rootStore.sequencerStore.patch).toEqual(before)
  })

  it("inserts the borrowed minor add-nine and a secondary dominant from the palette", async () => {
    setup()
    const dialog = await open()
    await press(dialog, "Custom")
    const family = within(dialog).getByRole("combobox", {
      name: "Chord palette",
    })
    fireEvent.change(family, { target: { value: "borrowed" } })
    await press(dialog, "Add Fm(add9)")
    fireEvent.change(family, { target: { value: "dominants" } })
    await press(dialog, "Add E7")
    await press(dialog, "Insert")
    const notes = rootStore.sequencerStore.patch.steps
    expect(notes[0].notes.map((n) => n % 12).sort((a, b) => a - b)).toEqual([
      0, 5, 7, 8,
    ])
    expect(notes[1].notes.map((n) => n % 12).sort((a, b) => a - b)).toEqual([
      2, 4, 8, 11,
    ])
  })

  it("import lands as one undo", async () => {
    setup((patch) => ({ ...patch, size: 2 }))
    const before = rootStore.sequencerStore.patch
    await press(await open(), "Insert")
    const after = rootStore.sequencerStore.patch
    expect(after.steps[3].notes).toHaveLength(after.maxNotesPerStep)
    // the two empty steps fill, the other two chords extend it\n    expect(after.size).toBe(4)
    expect(after.scale?.name).toBe("major")
    act(() => rootStore.history.undo())
    expect(rootStore.sequencerStore.patch).toEqual(before)
  })

  it("cancel changes nothing", async () => {
    setup()
    const before = rootStore.sequencerStore.patch
    await press(await open(), "Cancel")
    expect(rootStore.sequencerStore.patch).toBe(before)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("escape closes the dialog though its list is always open", async () => {
    setup()
    await open()
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" })
    })
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("a sequence with notes keeps its pace and voices", async () => {
    setup(withNotes)
    const { voices } = rootStore.sequencerStore.patch
    await press(await open(), "Insert")
    const patch = rootStore.sequencerStore.patch
    expect(patch.pace).toBe("16th")
    expect(patch.voices).toBe(voices)
  })

  it("enter inserts, from the list too, but a button keeps its own Enter", async () => {
    setup()
    const before = rootStore.sequencerStore.patch
    const dialog = await open()
    fireEvent.keyDown(within(dialog).getByRole("button", { name: "Cancel" }), {
      key: "Enter",
    })
    await act(async () => {})
    expect(rootStore.sequencerStore.patch).toBe(before)
    await act(async () => {
      fireEvent.keyDown(within(dialog).getByRole("listbox"), { key: "Enter" })
    })
    expect(rootStore.sequencerStore.patch).not.toBe(before)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("enter does nothing while Insert is disabled", async () => {
    setup((patch) => ({
      ...patch,
      size: 62,
      steps: patch.steps.map((step, index) =>
        index <= 61 ? { ...step, notes: [60] } : step,
      ),
    }))
    const before = rootStore.sequencerStore.patch
    const dialog = await open()
    await act(async () => {
      fireEvent.keyDown(within(dialog).getByRole("listbox"), { key: "Enter" })
    })
    expect(rootStore.sequencerStore.patch).toBe(before)
    expect(screen.queryByRole("dialog")).not.toBeNull()
  })

  it("the summary says when an import will change the scale", async () => {
    setup((patch) => ({
      ...patch,
      scale: {
        tonic: 0,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "up",
      },
    }))
    const dialog = await open()
    expect(summary()).not.toContain("Scale")
    const list = within(dialog).getByRole("listbox")
    await act(async () => {
      fireEvent.keyDown(list, { key: "t" }) // Three-chord rock, in the scale
    })
    expect(summary()).not.toContain("Scale")
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("option", { name: /^Mixolydian vamp/ }),
      )
    })
    expect(summary()).toContain("Scale becomes C mixolydian.")
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("option", { name: /^12-bar blues/ }),
      )
    })
    expect(summary()).toContain("Scale is cleared")
  })

  it("arrow keys and a typed letter move through the list without leaving it", async () => {
    setup()
    const dialog = await open()
    const list = within(dialog).getByRole("listbox")
    list.focus()
    const chosen = () =>
      document.getElementById(list.getAttribute("aria-activedescendant") ?? "")
        ?.dataset.progression
    expect(chosen()).toBe("pop-axis")
    await act(async () => {
      fireEvent.keyDown(list, { key: "ArrowDown" })
    })
    expect(chosen()).toBe("axis-from-six")
    await act(async () => {
      fireEvent.keyDown(list, { key: "End" })
    })
    expect(chosen()).toBe("suspended")
    await act(async () => {
      fireEvent.keyDown(list, { key: "Home" })
    })
    expect(chosen()).toBe("pop-axis")
    await act(async () => {
      fireEvent.keyDown(list, { key: "f" })
    })
    expect(chosen()).toBe("fifties")
    expect(document.activeElement).toBe(list)
  })

  it("an option's name says its chords in the chosen key", async () => {
    setup()
    const dialog = await open()
    expect(
      within(dialog).getByRole("option", {
        name: "Pop axis, I V vi IV: C major, G major, A minor, F major",
      }),
    ).toBeTruthy()
    await act(async () => {
      fireEvent.change(within(dialog).getByRole("combobox", { name: "Key" }), {
        target: { value: "2" },
      })
    })
    expect(
      within(dialog).getByRole("option", {
        name: "Pop axis, I V vi IV: D major, A major, B minor, G major",
      }),
    ).toBeTruthy()
  })
})
