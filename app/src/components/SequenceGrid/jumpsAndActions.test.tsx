import { createDefaultPatch, Engine } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose, comboOptions } from "../../test/combobox"
import { opened } from "../../test/dialogs"
import { dotEdit, dotOptions, pick } from "../../test/dotOptions"
import { ManualTicker } from "../../test/fakes"
import { auditionName, stepName } from "../../test/names"
import { App } from "../App/App"

let rootStore: RootStore

const patch = () => rootStore.sequencerStore.patch
// The grid's panel holds the steps, the action buttons and the step editor.
// Queries look there rather than the whole app: a role query names every
// button it passes, and in jsdom that takes a computed style per element.
const grid = () => within(screen.getByRole("region", { name: "Grid" }))
const click = (name: string | RegExp) =>
  fireEvent.click(grid().getByRole("button", { name }))
// the step editor, and so a step's jump, sits under the grid
const stepEditor = grid

const setup = () => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  render(<App rootStore={rootStore} />, { wrapper: Provider })
  click(stepName(1))
}

// a step shows its jump once "Jump rule" is clicked
const openJump = () =>
  fireEvent.click(stepEditor().getByRole("button", { name: "Jump rule" }))

describe("jumps", () => {
  it("hides a step's jump until Jump rule is clicked, and allows one", () => {
    setup()
    expect(stepEditor().queryByLabelText("Rule")).toBeNull()

    openJump()
    expect(stepEditor().getByLabelText("Rule")).toBeInTheDocument()
    // the step has its one jump, so there is no adding another
    expect(stepEditor().queryByRole("button", { name: "Jump rule" })).toBeNull()

    // another step starts without one showing
    click(stepName(2))
    expect(stepEditor().queryByLabelText("Rule")).toBeNull()
  })

  it("picks a destination from the grid", () => {
    setup()
    openJump()
    expect(stepEditor().getByText("None")).toBeInTheDocument()

    click("Pick destination")
    click(stepName(5))

    expect(patch().steps[0].jump.dest).toBe(4)
    // picking ends after one step, so the grid goes back to selecting
    click(stepName(3))
    expect(patch().steps[0].jump.dest).toBe(4)
  })

  it("keeps a set jump showing, and removes the whole of it at once", () => {
    setup()
    openJump()
    click("Pick destination")
    click(stepName(5))
    click("Pick normal")
    click(stepName(7))
    choose(stepEditor().getByLabelText("Rule"), "3:3")
    fireEvent.change(stepEditor().getByLabelText("Probability"), {
      target: { value: "50" },
    })

    click(stepName(2))
    click(stepName(1))
    expect(stepEditor().getByLabelText("Rule")).toBeInTheDocument()

    // a bare glyph, as every remove is
    expect(
      stepEditor().getByRole("button", { name: "Remove jump" }),
    ).toHaveAttribute("data-bare", "true")
    click("Remove jump")
    expect(patch().steps[0].jump).toEqual({
      rule: { kind: "always" },
      probability: 100,
      dest: null,
      normal: null,
    })
    expect(stepEditor().queryByLabelText("Rule")).toBeNull()
    expect(
      stepEditor().getByRole("button", { name: "Jump rule" }),
    ).toBeInTheDocument()
  })

  it("marks a jump's source and destination in one colour", () => {
    setup()
    openJump()
    click("Pick destination")
    click(stepName(5))

    const source = grid().getByRole("button", { name: stepName(1) })
    const dest = grid().getByRole("button", { name: stepName(5) })
    const colour = source.getAttribute("data-jump-source")

    expect(colour).toBeTruthy()
    // the pair shares its colour, and each marks its own corner
    expect(dest.getAttribute("data-jump-dest")).toBe(colour)
    expect(source.getAttribute("data-jump-dest")).toBeNull()
    expect(dest.getAttribute("data-jump-source")).toBeNull()
  })

  it("gives each jump its own colour", () => {
    setup()
    openJump()
    click("Pick destination")
    click(stepName(5))

    click(stepName(2))
    openJump()
    click("Pick destination")
    click(stepName(6))

    const first = grid()
      .getByRole("button", { name: stepName(1) })
      .getAttribute("data-jump-source")
    const second = grid()
      .getByRole("button", { name: stepName(2) })
      .getAttribute("data-jump-source")
    expect(first).not.toBe(second)
  })

  it("gives steps a palette's length apart colours of their own", () => {
    setup()
    openJump()
    click("Pick destination")
    click(stepName(5))

    click(stepName(9))
    openJump()
    click("Pick destination")
    click(stepName(13))

    const colour = (name: RegExp) =>
      grid().getByRole("button", { name }).getAttribute("data-jump-source")
    expect(colour(stepName(9))).toBeTruthy()
    expect(colour(stepName(9))).not.toBe(colour(stepName(1)))
    expect(
      grid()
        .getByRole("button", { name: stepName(13) })
        .getAttribute("data-jump-dest"),
    ).toBe(colour(stepName(9)))
  })

  it("keeps a jump's colour when another is added before it", () => {
    setup()
    click(stepName(3))
    openJump()
    click("Pick destination")
    click(stepName(7))
    const colour = () =>
      grid()
        .getByRole("button", { name: stepName(3) })
        .getAttribute("data-jump-source")
    const before = colour()

    click(stepName(1))
    openJump()
    click("Pick destination")
    click(stepName(5))
    expect(colour()).toBe(before)
  })

  it("changes the jump rule", () => {
    setup()
    openJump()
    choose(stepEditor().getByLabelText("Rule"), "3:3")
    expect(patch().steps[0].jump.rule).toEqual({ kind: "every", n: 3 })

    choose(stepEditor().getByLabelText("Rule"), "7x")
    expect(patch().steps[0].jump.rule).toEqual({ kind: "times", n: 7 })
  })

  it("draws each cycling rule's first eight visits beside it", () => {
    setup()
    openJump()
    const option = comboOptions(stepEditor().getByLabelText("Rule")).find(
      (each) => each.textContent === "2x",
    )
    const dots = option?.querySelectorAll("[data-plays]") ?? []
    expect([...dots].map((dot) => dot.getAttribute("data-plays"))).toEqual([
      "true",
      "true",
      "false",
      "true",
      "true",
      "false",
      "true",
      "true",
    ])
  })

  it("rolls a jump's probability apart from its rule", () => {
    setup()
    openJump()
    fireEvent.change(stepEditor().getByLabelText("Probability"), {
      target: { value: "25" },
    })
    expect(patch().steps[0].jump).toMatchObject({
      rule: { kind: "always" },
      probability: 25,
    })
  })
})

describe("preview on click", () => {
  // preview is remembered between visits, so it is set explicitly
  const setPreview = (on: boolean) => {
    const toggle = screen.getByRole("switch", {
      name: "Audition step",
    }) as HTMLInputElement
    if (toggle.checked !== on) {
      fireEvent.click(toggle)
    }
  }

  it("sounds a clicked step while it is on", () => {
    setup()
    const preview = vi.spyOn(rootStore.player, "previewStep")
    setPreview(true)

    click(stepName(4))
    expect(preview).toHaveBeenCalledWith(3)
  })

  it("stays quiet while it is off, but still selects", () => {
    setup()
    const preview = vi.spyOn(rootStore.player, "previewStep")
    setPreview(false)

    click(stepName(4))
    expect(preview).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { name: "Step 04" })).toBeInTheDocument()
  })

  it("is off while the sequence plays, a click queueing the step instead", () => {
    setup()
    patch().steps[3].notes = [60]
    const preview = vi.spyOn(rootStore.player, "previewStep")
    const queue = vi.spyOn(rootStore.player, "queueStep")
    setPreview(true)
    const toggle = screen.getByRole("switch", { name: "Audition step" })

    act(() => rootStore.player.play())
    expect(toggle).toBeDisabled()
    click(stepName(4))
    expect(preview).not.toHaveBeenCalled()
    expect(queue).toHaveBeenCalledWith(3)
    // an empty step isn't queued, though the click still selects it
    queue.mockClear()
    click(stepName(6))
    expect(queue).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { name: "Step 06" })).toBeInTheDocument()

    // stopped, it is back as it was
    act(() => rootStore.player.stop())
    expect(toggle).toBeEnabled()
    expect(toggle).toBeChecked()
    click(stepName(5))
    expect(preview).toHaveBeenCalledWith(4)
  })

  it("shows the pitch classes the sequence uses as a scale by the grid", async () => {
    rootStore = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
    })
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    patch.steps[1].notes = [79, 76]
    rootStore.sequencerStore.patch = patch
    render(<App rootStore={rootStore} />, { wrapper: Provider })

    const scale = document.querySelector("[data-sequence-scale] svg")
    expect(scale).toHaveAccessibleName("The notes the sequence uses: C E G")
    // hovered, it says what it shows
    fireEvent.mouseEnter(scale?.parentElement as HTMLElement)
    expect(
      await screen.findByText(/^Every note the steps use/),
    ).toBeInTheDocument()

    // with no scale nothing is outside; D major leaves out C, and only C
    expect(
      document.querySelectorAll("[data-sequence-scale] [data-outside]"),
    ).toHaveLength(0)
    act(() => {
      rootStore.sequencerStore.patch = {
        ...patch,
        scale: {
          tonic: 2,
          name: "major",
          steps: [0, 2, 4, 5, 7, 9, 11],
          fit: "up",
        },
      }
    })
    const outside = document.querySelectorAll(
      "[data-sequence-scale] [data-outside]",
    )
    expect([...outside].map((key) => key.getAttribute("data-pitch"))).toEqual([
      "0",
    ])
  })

  // jsdom lays nothing out: the measured boxes (no wrap, clear of the steps
  // at 1024 x 720) are in the PR; this holds the contract they rest on.
  it("keeps a scale tag's name on one line, cut short rather than wrapped out of its pill", () => {
    rootStore = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
    })
    const patch = createDefaultPatch()
    // A# minor pentatonic, the longest name the tags can show
    patch.steps[0].notes = [58, 61, 63, 65, 68]
    rootStore.sequencerStore.patch = patch
    render(<App rootStore={rootStore} />)

    const panel = document
      .querySelector("[data-sequence-scale]")
      ?.closest(".flex-wrap") as HTMLElement
    const tags = [
      ...panel.querySelectorAll<HTMLElement>("[data-scale-guesses] button"),
    ]
    expect(tags.map((tag) => tag.textContent)).toContain("A# minor pentatonic")
    for (const tag of tags) {
      const name = tag.firstElementChild as HTMLElement
      expect(name).toHaveClass("truncate")
      // one cut short still says its whole name
      expect(tag).toHaveAttribute("title", tag.textContent)
    }
  })

  it("starts Play from selection and Record from step 01 after Stop", () => {
    setup()
    const start = vi.spyOn(Engine.prototype, "start")
    click(stepName(5))

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(start).toHaveBeenCalledWith(0, 4)
    act(() => rootStore.player.stop())

    fireEvent.click(screen.getByRole("button", { name: "Record" }))
    expect(rootStore.recorder.isRecording).toBe(true)
    expect(rootStore.recorder.target).toBe(0)
    // a screen reader hears that Record is on, not only sees it red
    expect(screen.getByRole("button", { name: "Record" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  it("puts a copy of the selected step at the sequence row's end, on or off", () => {
    setup()
    const preview = vi.spyOn(rootStore.player, "previewStep")
    const row = () =>
      within(document.querySelector("[data-sequence-row]") as HTMLElement)
    setPreview(false)
    click(stepName(4))
    preview.mockClear()
    const copy = row().getByRole("button", { name: auditionName(4) })
    // drawn as the grid's step is
    expect(copy).toHaveClass("ds-step")
    // a button that sounds it, not one that is pressed or not
    expect(copy).not.toHaveAttribute("aria-pressed")
    // and, as a click on it in the grid does, moves the record target back
    // to it, recording or not
    act(() => {
      rootStore.recorder.setRecording(true)
      rootStore.recorder.setTarget(7)
    })
    fireEvent.click(copy)
    expect(preview).toHaveBeenCalledWith(3)
    expect(rootStore.recorder.target).toBe(3)
    act(() => rootStore.recorder.setRecording(false))

    // it follows the selection
    click(stepName(6))
    expect(
      row().getByRole("button", { name: auditionName(6) }),
    ).toBeInTheDocument()

    // and waits while the sequence plays, as the switch does
    act(() => rootStore.player.play())
    expect(row().getByRole("button", { name: auditionName(6) })).toBeDisabled()
    act(() => rootStore.player.stop())
  })
})

describe("action buttons", () => {
  it("shows the compact action icons alongside all four full-size labels", () => {
    setup()
    const row = within(
      document.querySelector("[data-action-buttons]") as HTMLElement,
    )
    for (const name of ["Hold", "Sync", "Flip", "Transpose"]) {
      const button = row.getByRole("button", { name })
      expect(button).toHaveTextContent(name)
      expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    }
  })
  it("holds an action while the button is down", () => {
    setup()
    const hold = grid().getByRole("button", { name: "Hold" })

    fireEvent.pointerDown(hold)
    expect(rootStore.player.actions.hold).toBe(true)

    fireEvent.pointerUp(hold)
    expect(rootStore.player.actions.hold).toBe(false)
  })

  it("drops the actions into the title bar once they are under the grid", async () => {
    setup()
    const icons = () =>
      document.querySelector("[data-action-icons]") as HTMLElement
    // at the top, only the row's buttons
    expect(icons().getAttribute("aria-hidden")).toBe("true")
    expect(grid().getAllByRole("button", { name: "Hold" })).toHaveLength(1)

    // jsdom lays nothing out, so the scroll puts the row under the grid
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height }) as DOMRect
    const frame = document.querySelector("[data-grid-frame]") as HTMLElement
    const row = grid()
      .getByRole("button", { name: "Hold" })
      .closest("[data-action-buttons]")?.parentElement as HTMLElement
    vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(rect(0, 300))
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue(rect(250, 60))
    fireEvent.scroll(
      document.querySelector("[data-grid-scroller]") as HTMLElement,
    )
    // the scroll is handled in the next animation frame
    await act(() => new Promise(requestAnimationFrame))

    expect(icons().getAttribute("aria-hidden")).toBe("false")
    const hold = within(icons()).getByRole("button", { name: "Hold" })
    fireEvent.pointerDown(hold)
    expect(rootStore.player.actions.hold).toBe(true)
    fireEvent.pointerUp(hold)
    expect(rootStore.player.actions.hold).toBe(false)
    // and Latch with them
    expect(within(icons()).getByRole("switch", { name: "Latch" })).toBeTruthy()
  })

  it("holds an action while its key is down", () => {
    setup()
    fireEvent.keyDown(window, { code: "KeyF" })
    expect(rootStore.player.actions.flip).toBe(true)

    fireEvent.keyUp(window, { code: "KeyF" })
    expect(rootStore.player.actions.flip).toBe(false)
  })

  it("holds Sync with Y", () => {
    setup()
    fireEvent.keyDown(window, { code: "KeyY" })
    expect(rootStore.player.actions.sync).toBe(true)
    fireEvent.keyUp(window, { code: "KeyY" })
    expect(rootStore.player.actions.sync).toBe(false)
  })

  // a title shows only to a mouse; the tooltip shows to the keyboard too
  it("says what each action does, and its key, to the keyboard as well as the mouse", () => {
    setup()
    const sync = grid().getByRole("button", { name: "Sync" })
    expect(sync).not.toHaveAttribute("title")
    act(() => sync.focus())
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Plays the selected voice at the sequencer's pace, a note each step (Y)",
    )
    expect(sync).toHaveAccessibleDescription(/\(Y\)$/)
    act(() => sync.blur())
  })

  it("holds an action while Space or Enter is down on its button", () => {
    setup()
    const hold = grid().getByRole("button", { name: "Hold" })
    for (const key of [" ", "Enter"]) {
      fireEvent.keyDown(hold, { key })
      expect(rootStore.player.actions.hold).toBe(true)
      fireEvent.keyUp(hold, { key })
      expect(rootStore.player.actions.hold).toBe(false)
    }
  })

  it("tells screen readers whether an action is on, and its key", () => {
    setup()
    const flip = grid().getByRole("button", { name: "Flip" })
    expect(flip).toHaveAttribute("aria-keyshortcuts", "F")
    expect(flip).toHaveAttribute("aria-pressed", "false")
    fireEvent.pointerDown(flip)
    expect(flip).toHaveAttribute("aria-pressed", "true")
    fireEvent.pointerUp(flip)
    expect(flip).toHaveAttribute("aria-pressed", "false")
  })

  // 2.1.4: a single-key shortcut can be turned off
  it("lets the single-key action shortcuts be turned off in Settings", async () => {
    setup()
    const toggleKeys = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }))
      const dialog = within(await opened("Settings"))
      fireEvent.click(
        dialog.getByRole("checkbox", { name: /single-key action shortcuts/i }),
      )
      fireEvent.click(dialog.getByRole("button", { name: "Close" }))
    }
    await toggleKeys()
    try {
      fireEvent.keyDown(window, { code: "KeyF" })
      expect(rootStore.player.actions.flip).toBe(false)
      expect(grid().getByRole("button", { name: "Flip" })).not.toHaveAttribute(
        "aria-keyshortcuts",
      )
    } finally {
      fireEvent.keyUp(window, { code: "KeyF" })
      // the setting is kept between tests, so it goes back on
      await toggleKeys()
    }
  })

  const setLatch = (on: boolean) => {
    const latch = screen.getByRole("switch", {
      name: "Latch",
    }) as HTMLInputElement
    if (latch.checked !== on) {
      fireEvent.click(latch)
    }
    return latch
  }

  // on a click, so a press slid off the button is let go of (2.5.2), and
  // Enter and Space, which click a button, latch it too
  it("latches an action on and off with a click, not on the press", () => {
    setup()
    setLatch(true)

    const sync = grid().getByRole("button", { name: "Sync" })
    fireEvent.pointerDown(sync)
    expect(rootStore.player.actions.sync).toBe(false)
    fireEvent.pointerUp(sync)
    fireEvent.click(sync)
    expect(rootStore.player.actions.sync).toBe(true)
    expect(sync).toHaveAttribute("aria-pressed", "true")

    fireEvent.click(sync)
    expect(rootStore.player.actions.sync).toBe(false)
  })

  it("drops held actions when latch is switched off", () => {
    setup()
    setLatch(true)

    fireEvent.click(grid().getByRole("button", { name: "Transpose" }))
    expect(rootStore.player.actions.transpose).toBe(true)

    setLatch(false)
    expect(rootStore.player.actions.transpose).toBe(false)
  })
})

describe("step options", () => {
  // a voice's dots sit in the patterns' panel
  const patternDot = (n: number) =>
    within(screen.getByRole("region", { name: "Patterns" })).getByRole(
      "button",
      { name: `Voice 1 Dot ${n}` },
    )

  it("opens on a right-click and edits the dot", () => {
    setup()
    const dot = patternDot(2)
    fireEvent.contextMenu(dot)

    const options = dotOptions(1, 2)
    pick(options, "Ratchet", "Played 3 times")
    expect(patch().voices[0].pattern[1].ratchet).toBe(3)

    choose(options.getByLabelText("Condition"), "7:7")
    expect(patch().voices[0].pattern[1].condition).toBe("7:7")

    dotEdit(options, "Reset dot")
    expect(patch().voices[0].pattern[1]).toMatchObject({
      ratchet: 1,
      condition: "always",
      on: true,
    })
    // the voice stays open on the dot, for more
    expect(screen.queryByRole("menu")).toBeNull()
    expect(dot).toHaveAttribute("data-selected", "true")
  })

  it("shows a dot's options on the dot itself", () => {
    setup()
    const dot = () => patternDot(2)
    expect(dot()).toHaveAttribute("data-articulation", "none")
    expect(dot()).toHaveAttribute("data-chance", "false")
    expect(dot().textContent).toBe("")

    fireEvent.contextMenu(dot())
    const options = () => dotOptions(1, 2)
    pick(options(), "Ratchet", "Played 3 times")
    pick(options(), "Articulation", "Hold")
    pick(options(), "Accent", "Louder")
    choose(options().getByLabelText("Probability"), "50%")
    choose(options().getByLabelText("Condition"), "2:2")

    // each option shows on a mark of its own: the ratchet as its hits
    expect(dot()).toHaveAttribute("data-ratchet", "3")
    expect(dot()).toHaveAttribute("data-articulation", "hold")
    // a hold bridges it into the dot after, behind them both
    const joins =
      dot().parentElement?.querySelectorAll<HTMLElement>("[data-join='hold']")
    expect(joins).toHaveLength(1)
    // from the middle of the first dot's column to the middle of the second's
    expect(joins?.[0].style.left).toBe("9.375%")
    expect(joins?.[0].style.width).toBe("6.25%")
    expect(dot()).toHaveAttribute("data-accent", "+")
    expect(dot()).toHaveAttribute("data-chance", "true")
    expect(dot()).toHaveAttribute("data-condition", "true")
    expect(dot().title).toBe(
      "Hold · Accent + · Ratchet 3x · 50% · 2:2\n○ ● ○ ● ○ ● ○ ●",
    )
  })

  it("marks the dot being edited", () => {
    setup()
    const dot = patternDot(5)
    expect(dot).toHaveAttribute("data-selected", "false")

    fireEvent.contextMenu(dot)
    expect(dot).toHaveAttribute("data-selected", "true")
    expect(patternDot(6)).toHaveAttribute("data-selected", "false")

    fireEvent.keyDown(window, { key: "Escape" })
    expect(dot).toHaveAttribute("data-selected", "false")
  })

  it("closes on Escape", () => {
    setup()
    fireEvent.contextMenu(patternDot(1))
    expect(dotOptions(1, 1).getByLabelText("Velocity")).toBeInTheDocument()

    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.queryByRole("group", { name: "Voice 1 Dot 1" }),
    ).not.toBeInTheDocument()
  })
})
