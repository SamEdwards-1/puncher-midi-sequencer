import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { bandBeats } from "../components/StepEditor/rulerView"
import { useRollView } from "../hooks/useSequencerView"
import type { RootStoreOptions } from "../stores/RootStore"
import { PianoRollPreview } from "./PianoRollPreview"
import { SequencerStoryScope } from "./SequencerStoryScope"

// jsdom has no module workers. Run the same preview requests synchronously.
vi.mock("../stores/RootStore", async (importOriginal) => {
  const { default: RootStore } =
    await importOriginal<typeof import("../stores/RootStore")>()
  const { immediateStepWork } = await import("../test/fakes")
  return {
    default: class extends RootStore {
      constructor(options: RootStoreOptions) {
        super({ ...options, stepWork: immediateStepWork() })
      }
      dispose() {
        super.dispose()
        this.stepWork.dispose()
      }
    },
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function RollSpan() {
  const [view] = useRollView()
  return <output data-testid="span">{view.end - view.start}</output>
}

it("changes the editor's actual ruler zoom when the story's visible beats change", async () => {
  const preview = (beats: number) => (
    <SequencerStoryScope>
      <PianoRollPreview visibleBeats={beats} />
      <RollSpan />
    </SequencerStoryScope>
  )
  const { rerender } = render(preview(1))
  await waitFor(() =>
    expect(screen.getByTestId("span")).toHaveTextContent(/^0\.25$/),
  )
  rerender(preview(4))
  await waitFor(() =>
    expect(screen.getByTestId("span")).toHaveTextContent(/^1$/),
  )
})

it("regroups tint with zoom and available width, keeping tint beneath notes", async () => {
  const whole = { start: 0, end: 1 }
  expect(bandBeats(whole, 64, 640)).toBe(8)
  expect(bandBeats(whole, 4, 640)).toBe(0.5)
  expect(bandBeats(whole, 4, 320)).toBe(1)
  expect(bandBeats({ start: 0, end: 0.25 }, 4, 320)).toBe(0.25)

  const { container } = render(
    <SequencerStoryScope>
      <PianoRollPreview />
    </SequencerStoryScope>,
  )
  await waitFor(() => {
    const band = container.querySelector("rect[data-band]")
    expect(band).toHaveAttribute("fill", "var(--midiseq-roll-band)")
    const note = container.querySelector("rect[data-note]")
    expect(note).toBeInTheDocument()
    expect(band?.compareDocumentPosition(note as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })
})
