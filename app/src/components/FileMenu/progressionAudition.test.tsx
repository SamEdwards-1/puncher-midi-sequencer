import { createDefaultPatch } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BROWSER_UI } from "../../platform/browserUI"
import { NO_AUDIO_UI } from "../../platform/PlatformUI"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker } from "../../test/fakes"
import { fileItem } from "../../test/menus"
import { AppShell } from "../App/AppShell"

let rootStore: RootStore

const open = async (ui = BROWSER_UI) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  // a bar a chord, which the timings below count in
  rootStore.sequencerStore.patch = { ...createDefaultPatch(), pace: "1bar" }
  render(<AppShell rootStore={rootStore} ui={ui} />)
  const item = fileItem("Insert chord progression…")
  await act(async () => {
    fireEvent.click(item)
  })
  return opened("Insert chord progression")
}

const click = (dialog: HTMLElement, name: string) =>
  act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name }))
  })

afterEach(() => {
  vi.useRealTimers()
})

describe("hearing a progression in the dialog", () => {
  it("an audition leaves the patch and undo history alone", async () => {
    const dialog = await open()
    const before = rootStore.sequencerStore.patch
    const undoable = rootStore.history.canUndo
    const preview = vi.spyOn(rootStore.player, "previewStep")
    await click(dialog, "Step 2, G major")
    expect(preview).toHaveBeenCalledTimes(1)
    const [step, candidate] = preview.mock.calls[0]
    expect(step).toBe(1)
    expect(candidate?.steps[1].notes.length).toBeGreaterThan(0)
    expect(rootStore.sequencerStore.patch).toBe(before)
    expect(rootStore.history.canUndo).toBe(undoable)
  })

  it("play goes through the chords in order, marking the one sounding", async () => {
    const dialog = await open()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const preview = vi.spyOn(rootStore.player, "previewStep")
    await click(dialog, "Play")
    within(dialog).getByRole("button", { name: "Stop" })
    const current = () =>
      within(dialog)
        .getAllByRole("button")
        .filter((each) => each.getAttribute("aria-current") === "true")
        .map((each) => each.getAttribute("aria-label"))
    expect(current()).toEqual(["Step 1, C major"])
    // 1 Bar at the default tempo of 120
    act(() => vi.advanceTimersByTime(2000))
    expect(current()).toEqual(["Step 2, G major"])
    act(() => vi.advanceTimersByTime(6000))
    expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 2, 3])
    within(dialog).getByRole("button", { name: "Play" })
    expect(current()).toEqual([])
  })

  it.each([
    "Cancel",
    "Insert",
    "Escape",
  ])("closing the dialog stops the sound: %s", async (how) => {
    const dialog = await open()
    await click(dialog, "Play")
    expect(rootStore.player.preview).not.toBeNull()
    if (how === "Escape") {
      await act(async () => {
        fireEvent.keyDown(window, { key: "Escape" })
      })
    } else {
      await click(dialog, how)
    }
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(rootStore.player.preview).toBeNull()
  })

  // In the plug-in every stopPreview reaches native (#484), so a dialog that
  // sounded nothing must not cut a step audition still ringing on close.
  it("closing a dialog that sounded nothing leaves a step audition alone", async () => {
    const dialog = await open()
    // a bar long, so still sounding when the dialog closes; handed the patch
    // so it starts at once, not after the step worker answers
    act(() => rootStore.player.previewStep(0, rootStore.sequencerStore.patch))
    expect(rootStore.player.preview?.step).toBe(0)
    await click(dialog, "Cancel")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(rootStore.player.preview?.step).toBe(0)
  })

  it("changing an option stops what is playing", async () => {
    const dialog = await open()
    await click(dialog, "Play")
    expect(rootStore.player.preview).not.toBeNull()
    await act(async () => {
      fireEvent.change(within(dialog).getByRole("combobox", { name: "Key" }), {
        target: { value: "2" },
      })
    })
    expect(rootStore.player.preview).toBeNull()
    within(dialog).getByRole("button", { name: "Play" })
  })

  it("a chord can't be auditioned while the sequence plays", async () => {
    const dialog = await open()
    await act(async () => {
      rootStore.player.play()
    })
    const preview = vi.spyOn(rootStore.player, "previewStep")
    const chord = within(dialog).getByRole<HTMLButtonElement>("button", {
      name: "Step 1, C major",
    })
    const play = within(dialog).getByRole<HTMLButtonElement>("button", {
      name: "Play",
    })
    expect(chord.disabled).toBe(true)
    expect(play.disabled).toBe(true)
    expect(chord.title).toContain("Stop the sequence")
    await act(async () => {
      fireEvent.click(chord)
      fireEvent.click(play)
    })
    expect(preview).not.toHaveBeenCalled()
    await act(async () => {
      rootStore.player.stop()
    })
  })

  // A player that can only sound the patch it holds would play the step as
  // it is, not the chord: such a platform turns progressionAudition off.
  it("offers no audition where the platform has none", async () => {
    const dialog = await open(NO_AUDIO_UI)
    expect(within(dialog).queryByRole("button", { name: "Play" })).toBeNull()
    expect(
      within(dialog).queryByRole("button", { name: "Step 1, C major" }),
    ).toBeNull()
    within(dialog).getByRole("img", { name: "Step 1, C major" })
  })
})
