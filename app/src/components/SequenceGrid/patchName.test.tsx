import { createDefaultPatch, createFile, serializeFile } from "@midiseq/core"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FileService } from "../../services/FileService"
import { firstPatch } from "../../stores/firstPatch"
import RootStore from "../../stores/RootStore"
import { fakeFiles, immediateStepWork, ManualTicker } from "../../test/fakes"
import { editItem, fileItem } from "../../test/menus"
import { stepName } from "../../test/names"
import { App } from "../App/App"

// nothing the name generator could make up, so a new name always differs
const NAME = "Existing Patch #42"

const grid = () => within(screen.getByRole("region", { name: "Grid" }))
const title = () => grid().getByRole("button", { name: /^Patch name: / })
const field = () => grid().getByRole("textbox", { name: "Patch name" })

const setup = ({
  name = NAME,
  fileService,
}: {
  name?: string
  fileService?: FileService
} = {}) => {
  const rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    fileService,
    storage: null,
    stepWork: immediateStepWork(),
  })
  rootStore.sequencerStore.patch = { ...createDefaultPatch(), name }
  rootStore.sequencerStore.isSaved = true
  render(<App rootStore={rootStore} />)
  return { rootStore, patch: () => rootStore.sequencerStore.patch }
}

// types a name in place of the one shown, and ends the edit with `key`
const rename = (name: string, key: "Enter" | "Escape") => {
  fireEvent.click(title())
  fireEvent.change(field(), { target: { value: name } })
  fireEvent.keyDown(field(), { key })
}

// the download a step dragged out of the browser carries
const dragStep = async (step: number) => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test/1")
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
  const data = new Map<string, string>()
  const pad = grid().getByRole("button", { name: stepName(step) })
  fireEvent.pointerEnter(pad)
  await act(async () => {})
  fireEvent.dragStart(pad, {
    dataTransfer: {
      effectAllowed: "all",
      setData: (type: string, value: string) => data.set(type, value),
    },
  })
  return data.get("DownloadURL")
}

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true)
  vi.spyOn(window, "alert").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the patch's name", () => {
  it("starts out as the opening patch's own, shown in the grid", () => {
    const rootStore = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage: null,
    })
    render(<App rootStore={rootStore} />)
    const { name } = firstPatch()
    expect(name).toBeTruthy()
    expect(rootStore.sequencerStore.patch.name).toBe(name)
    expect(title()).toHaveTextContent(name)
  })

  it("is the grid's title", () => {
    setup()
    expect(title()).toHaveTextContent(NAME)
  })

  it("comes before the pads under it in the Tab order (2.4.3)", () => {
    setup()
    const pad = grid().getByRole("button", { name: stepName(1) })
    // Tab goes in DOM order between elements whose tabIndex is 0
    expect(title().tabIndex).toBe(0)
    expect(pad.tabIndex).toBe(0)
    expect(
      title().compareDocumentPosition(pad) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it("is renamed with a click to any text, as one undoable edit", () => {
    const { rootStore, patch } = setup()
    const name = "drums #2 – café mix (v1.3)"
    fireEvent.click(title())
    expect(field()).toHaveValue(NAME)
    expect(field()).toHaveFocus()

    fireEvent.change(field(), { target: { value: `  ${name}  ` } })
    fireEvent.keyDown(field(), { key: "Enter" })

    expect(title()).toHaveTextContent(name)
    expect(title()).toHaveFocus()
    expect(patch().name).toBe(name)
    expect(rootStore.sequencerStore.isSaved).toBe(false)

    fireEvent.click(editItem("Undo"))
    expect(patch().name).toBe(NAME)
    expect(rootStore.history.canUndo).toBe(false)
  })

  it("keeps a rename when the field is left", () => {
    const { patch } = setup()
    fireEvent.click(title())
    fireEvent.change(field(), { target: { value: "Bassline" } })
    fireEvent.blur(field())
    expect(patch().name).toBe("Bassline")
  })

  it.each([
    ["on Escape", "Bassline", "Escape"],
    ["when left empty", "   ", "Enter"],
    ["when entered unchanged", NAME, "Enter"],
  ] as const)("is let be %s, with nothing to save or undo", (_, text, key) => {
    const { rootStore, patch } = setup()
    rename(text, key)
    expect(patch().name).toBe(NAME)
    expect(title()).toHaveFocus()
    expect(rootStore.sequencerStore.isSaved).toBe(true)
    expect(rootStore.history.canUndo).toBe(false)
  })

  it("takes no more than 200 characters", () => {
    setup()
    fireEvent.click(title())
    // the browser holds typing to it; fireEvent sets a value past it
    expect(field()).toHaveAttribute("maxlength", "200")
  })

  it("is saved with the patch", async () => {
    const files = fakeFiles()
    setup({ fileService: files.service })
    rename("Bassline", "Enter")

    fireEvent.click(fileItem("Save"))
    await waitFor(() => expect(files.written).toHaveLength(1))
    expect(JSON.parse(files.written[0]).patch.name).toBe("Bassline")
  })

  it("is made up afresh for a new patch", async () => {
    const { patch } = setup()
    fireEvent.click(fileItem("New"))
    await waitFor(() => expect(patch().name).not.toBe(NAME))
    expect(patch().name.trim()).not.toBe("")
    expect(title()).toHaveTextContent(patch().name)
  })

  it.each([
    ["the file's for a patch saved without one", "", "Bassline"],
    ["the patch's own over the file's", "Night take", "Night take"],
  ])("is %s", async (_, savedName, shown) => {
    const saved = { ...createDefaultPatch(), tempo: 96, name: savedName }
    const files = fakeFiles(
      serializeFile(createFile(saved)),
      "Bassline.midiseq.json",
    )
    const { rootStore, patch } = setup({ fileService: files.service })
    fireEvent.click(fileItem("Open…"))
    await waitFor(() => expect(patch().tempo).toBe(96))
    expect(patch().name).toBe(shown)
    expect(rootStore.sequencerStore.isSaved).toBe(true)
  })

  it("starts the name of a step dragged out as MIDI, not the file's", async () => {
    const { rootStore } = setup()
    rootStore.sequencerStore.fileName = "Other.midiseq.json"
    expect(await dragStep(3)).toBe(`audio/midi:${NAME} step 3.mid:blob:test/1`)
  })

  it("leaves out what a file's name can't hold", async () => {
    setup({ name: "A/B: take?" })
    expect(await dragStep(1)).toBe(
      "audio/midi:A-B- take- step 1.mid:blob:test/1",
    )
  })
})
