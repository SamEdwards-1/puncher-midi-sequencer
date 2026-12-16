import { act, fireEvent, render, screen } from "@testing-library/react"
import { FC, useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { lazyPart } from "./lazyPart"

const Part: FC<{ onClose: () => void }> = () => <p>Part</p>

// an editor with a patch on screen and one part to open
const editorWith = (load: () => Promise<typeof Part>) => {
  const Lazy = lazyPart(load)
  return function Editor() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <p>Patch</p>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        {open && <Lazy onClose={() => setOpen(false)} />}
      </>
    )
  }
}

const clickOpen = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Open" }))
  })

const gone = () =>
  new TypeError("Failed to fetch dynamically imported module: /edit/a.js")

describe("lazyPart", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete (window as { dataLayer?: unknown[] }).dataLayer
  })

  it("keeps the editor on the page when a release took the part's file away", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {})
    const layer: unknown[] = []
    ;(window as { dataLayer?: unknown[] }).dataLayer = layer
    const Editor = editorWith(() => Promise.reject(gone()))
    render(<Editor />)

    await clickOpen()

    expect(screen.getByText("Patch")).toBeInTheDocument()
    expect(alert).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("reload the page"),
    )
    expect(layer).toContainEqual({
      event: "app_error",
      event_params: { action: "load part of the app", error_name: "TypeError" },
    })
  })

  it("tries again on the next click after a dropped connection", async () => {
    vi.spyOn(window, "alert").mockImplementation(() => {})
    const load = vi
      .fn<() => Promise<typeof Part>>()
      .mockRejectedValueOnce(gone())
      .mockResolvedValue(Part)
    const Editor = editorWith(load)
    render(<Editor />)

    await clickOpen()
    expect(screen.queryByText("Part")).toBeNull()
    await clickOpen()

    expect(screen.getByText("Part")).toBeInTheDocument()
  })
})
