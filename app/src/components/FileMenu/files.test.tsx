import {
  createDefaultPatch,
  createDemoPatch,
  createFile,
  createPatternsFile,
  FILE_VERSION,
  parseFile,
  serializeFile,
  serializePatterns,
} from "@midiseq/core"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { AutoSaveService } from "../../services/AutoSaveService"
import {
  FileService,
  MIDI_FILE,
  PATTERNS_FILE,
} from "../../services/FileService"
import RootStore from "../../stores/RootStore"
import { choose } from "../../test/combobox"
import { fakeFiles, ManualTicker } from "../../test/fakes"
import { editItem } from "../../test/menus"
import { stepName } from "../../test/names"
import { voiceSettings } from "../../test/voices"
import { App } from "../App/App"

const memoryStorage = (): Storage => {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size
    },
  }
}

let rootStore: RootStore
const patch = () => rootStore.sequencerStore.patch
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))
// an item of the open File menu, a menuitem since #312's real menus
const menuItem = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("menuitem", { name }))

const setup = (
  options: Partial<ConstructorParameters<typeof RootStore>[0]> = {},
) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    ...options,
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  rootStore.sequencerStore.isSaved = true
  render(<App rootStore={rootStore} />)
}

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true)
  vi.spyOn(window, "alert").mockImplementation(() => {})
})

describe("files", () => {
  it("marks the patch unsaved once it is edited", () => {
    setup()
    expect(rootStore.sequencerStore.isSaved).toBe(true)

    click("Tempo up")
    expect(rootStore.sequencerStore.isSaved).toBe(false)
  })

  it("saves the patch to a file", async () => {
    const files = fakeFiles()
    setup({ fileService: files.service })
    click("Tempo up")

    click("File")
    menuItem("Save")

    await waitFor(() => expect(files.written).toHaveLength(1))
    expect(JSON.parse(files.written[0])).toMatchObject({
      format: "midiseq",
      version: FILE_VERSION,
      patch: { tempo: 121 },
    })
    expect(rootStore.sequencerStore.isSaved).toBe(true)
    expect(rootStore.sequencerStore.fileName).toBe("song.midiseq.json")
  })

  it("opens a file and replaces the patch", async () => {
    const saved = { ...createDefaultPatch(), tempo: 96, name: "Opened" }
    const files = fakeFiles(serializeFile(createFile(saved)))
    setup({ fileService: files.service })

    click("File")
    menuItem("Open…")

    await waitFor(() => expect(patch().tempo).toBe(96))
    expect(rootStore.sequencerStore.isSaved).toBe(true)
    // opening starts a fresh history
    expect(rootStore.history.canUndo).toBe(false)
  })

  it("explains when a file can't be read", async () => {
    const files = fakeFiles("nonsense")
    setup({ fileService: files.service })
    const alert = vi.mocked(window.alert)

    click("File")
    menuItem("Open…")

    await waitFor(() => expect(alert).toHaveBeenCalled())
    expect(alert.mock.calls[0][0]).toMatch(/Couldn't open that file/)
    // the patch is left alone
    expect(patch().tempo).toBe(120)
  })

  it("starts a new patch, resetting its contents, history, file and recording", () => {
    setup()
    act(() => {
      rootStore.sequencerStore.patch = createDemoPatch()
    })
    rootStore.sequencerStore.fileName = "song.midiseq.json"
    click("Tempo up")
    click("Record")

    click("File")
    menuItem("New")

    expect(patch().tempo).toBe(120)
    expect(patch().steps.every((step) => step.notes.length === 0)).toBe(true)
    expect(patch().steps.every((step) => step.jump.dest === null)).toBe(true)
    expect(patch().voices[0].rule).toBe("nth")
    expect(patch().voices[1].enabled).toBe(false)
    expect(rootStore.history.canUndo).toBe(false)
    expect(rootStore.sequencerStore.fileName).toBeNull()
    expect(rootStore.recorder.isRecording).toBe(false)
  })
})

describe("autosave", () => {
  it("finishes startup and still autosaves when reading recovery storage is denied", () => {
    const storage = memoryStorage()
    const read = storage.getItem.bind(storage)
    vi.spyOn(storage, "getItem").mockImplementation((key) => {
      if (key === "midiseq.autosave")
        throw new DOMException("blocked", "SecurityError")
      return read(key)
    })
    const store = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage,
    })
    try {
      store.init()
      store.sequencerStore.patch = { ...createDefaultPatch(), tempo: 133 }
      store.sequencerStore.isSaved = false
      window.dispatchEvent(new Event("pagehide"))
      const recovered = parseFile(read("midiseq.autosave") ?? "")
      expect(recovered.ok && recovered.patch.tempo).toBe(133)
    } finally {
      store.dispose()
    }
  })

  it.each([
    false,
    true,
  ])("closes without a prompt after saving the latest patch (DEV=%s)", (dev) => {
    const storage = memoryStorage()
    const store = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage,
    })
    store.sequencerStore.patch = { ...createDefaultPatch(), tempo: 132 }
    render(<App rootStore={store} />)
    const leave = () =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
    try {
      vi.stubEnv("DEV", dev)
      vi.spyOn(storage, "setItem").mockImplementationOnce(() => {
        throw new Error("Storage full")
      })
      expect(leave()).toBe(false)
      expect(leave()).toBe(true)
      expect(store.autoSave.restore()?.tempo).toBe(132)
      expect(store.sequencerStore.isSaved).toBe(false)
      storage.clear()
      expect(leave()).toBe(true)
      expect(store.autoSave.restore()?.tempo).toBe(132)
    } finally {
      vi.unstubAllEnvs()
      store.dispose()
    }
  })

  it("keeps Chromatic on recovery even when the notes suggest a scale", async () => {
    const storage = memoryStorage()
    const patch = { ...createDemoPatch(), scale: null }
    new AutoSaveService(
      () => patch,
      () => false,
      storage,
    ).save()
    const reopened = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage,
    })
    try {
      await act(async () => reopened.init())
      render(<App rootStore={reopened} />)
      expect(reopened.sequencerStore.patch.scale).toBeNull()
    } finally {
      reopened.dispose()
    }
  })

  it("keeps unsaved work and brings it back", () => {
    const storage = memoryStorage()
    const store = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage,
    })
    store.sequencerStore.patch = { ...createDefaultPatch(), tempo: 132 }
    store.autoSave.save()

    const reopened = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage,
    })
    act(() => reopened.init())

    expect(reopened.sequencerStore.patch.tempo).toBe(132)
    // it comes back as work still to be saved
    expect(reopened.sequencerStore.isSaved).toBe(false)
    reopened.dispose()
  })

  it("writes nothing once the patch is saved", () => {
    const storage = memoryStorage()
    const autoSave = new AutoSaveService(
      () => createDefaultPatch(),
      () => true,
      storage,
    )
    autoSave.save()
    expect(storage.getItem("midiseq.autosave")).toBeNull()
  })

  it("writes an unchanged patch once, and retries after a failure", () => {
    const storage = memoryStorage()
    const setItem = vi.spyOn(storage, "setItem")
    let patch = createDefaultPatch()
    const autoSave = new AutoSaveService(
      () => patch,
      () => false,
      storage,
    )
    autoSave.save()
    autoSave.save()
    expect(setItem).toHaveBeenCalledTimes(1)

    patch = { ...patch, tempo: 99 }
    setItem.mockImplementationOnce(() => {
      throw new Error("full")
    })
    autoSave.save()
    autoSave.save()
    expect(setItem).toHaveBeenCalledTimes(3)
    autoSave.save()
    expect(setItem).toHaveBeenCalledTimes(3)
  })
})

// Pickers that record what they were asked for, and hand over one file.
const recordingPickers = (opened = "") => {
  const saves: { suggestedName: string; extension: string }[] = []
  const opens: string[] = []
  const written: string[] = []
  const extensionOf = (options: unknown) =>
    (options as { types: { accept: Record<string, string[]> }[] }).types[0]
      .accept["application/json"][0]
  const handle = (name: string) =>
    ({
      name,
      getFile: async () => ({ name, text: async () => opened }),
      createWritable: async () => ({
        write: async (text: string) => {
          written.push(text)
        },
        close: async () => {},
      }),
    }) as unknown as FileSystemFileHandle

  return {
    saves,
    opens,
    written,
    service: new FileService({
      showOpenFilePicker: async (options) => {
        opens.push(extensionOf(options))
        return [handle("picked.json")]
      },
      showSaveFilePicker: async (options) => {
        const { suggestedName } = options as { suggestedName: string }
        saves.push({ suggestedName, extension: extensionOf(options) })
        return handle(suggestedName)
      },
    }),
  }
}

it("a delayed first write cannot overwrite a newer Save to the same file", async () => {
  let release!: () => void
  const firstClose = new Promise<void>((resolve) => {
    release = resolve
  })
  let contents = ""
  const handle = {
    name: "song.json",
    createWritable: async () => {
      let draft = ""
      return {
        write: async (text: string) => {
          draft = text
        },
        close: async () => {
          if (draft === "older") await firstClose
          contents = draft
        },
      }
    },
  } as unknown as FileSystemFileHandle
  const service = new FileService({ showSaveFilePicker: async () => handle })
  await service.saveAs("original", handle.name)
  const first = service.save("older", handle.name)
  const second = service.save("newer", handle.name)
  await new Promise((resolve) => setTimeout(resolve, 0))
  release()
  await Promise.all([first, second])
  expect(contents).toBe("newer")
})

it("shares the remembered folder across Open and Import without Save as redirecting it", async () => {
  const cancel = async (_options?: unknown): Promise<never> => {
    throw new DOMException("Cancelled", "AbortError")
  }
  const showOpenFilePicker = vi.fn(cancel)
  const showSaveFilePicker = vi.fn(cancel)
  const service = () =>
    new FileService({ showOpenFilePicker, showSaveFilePicker })
  await service().open()
  await service().saveAs("", "test.midiseq.json")
  await service().openCopy(PATTERNS_FILE)
  await service().pickFile(MIDI_FILE)
  const ids = showOpenFilePicker.mock.calls.map(
    ([options]) => (options as { id?: string }).id,
  )
  expect(ids).toEqual(["midiseq-open", "midiseq-open", "midiseq-open"])
  expect(showSaveFilePicker.mock.calls[0][0]).not.toHaveProperty("id", ids[0])
})

describe("saving everything", () => {
  it("adds one word to the current filename only for Save as and keeps the patch name", async () => {
    const files = recordingPickers()
    setup({ fileService: files.service })
    rootStore.sequencerStore.fileName = "Bitter Flare v1.2.midiseq.json"
    const original = patch().name

    click("File")
    menuItem("Save")
    await waitFor(() => expect(files.written).toHaveLength(1))
    expect(files.saves[0].suggestedName).toBe("Bitter Flare v1.2.midiseq.json")

    click("File")
    menuItem(/Save as/i)
    await waitFor(() => expect(files.written).toHaveLength(2))
    const copy = files.saves[1].suggestedName
    expect(copy).toMatch(/^Bitter Flare v1\.2 [A-Z][a-z]+\.midiseq\.json$/)
    expect(rootStore.sequencerStore.fileName).toBe(copy)
    expect(JSON.parse(files.written[1]).patch.name).toBe(original)
  })

  it("saves the voice settings and dots edited in the panel and the lanes", async () => {
    const files = recordingPickers()
    setup({ fileService: files.service })
    choose(voiceSettings(3).getByLabelText("Rule"), "Fall")
    // the first click opens the voice, the second switches the dot
    fireEvent.click(screen.getByRole("button", { name: "Voice 2 Dot 6" }))
    fireEvent.click(screen.getByRole("button", { name: "Voice 2 Dot 6" }))
    fireEvent.click(
      within(
        within(screen.getByRole("group", { name: "Sequencer" })).getByRole(
          "group",
          { name: "Direction" },
        ),
      ).getByRole("button", { name: "Backwards" }),
    )

    click("File")
    menuItem("Save")

    await waitFor(() => expect(files.written).toHaveLength(1))
    const saved = parseFile(files.written[0])
    expect(saved.ok && saved.patch).toEqual(patch())
    expect(patch().voices[2].rule).toBe("fall")
    expect(patch().voices[1].pattern[5].on).toBe(false)
    expect(patch().direction).toBe("bwd")
  })
})

describe("pattern files", () => {
  it("exports every voice's settings and dots as a patterns file", async () => {
    const files = recordingPickers()
    setup({ fileService: files.service })
    // the first click opens the voice, the second switches the dot
    fireEvent.click(screen.getByRole("button", { name: "Voice 4 Dot 2" }))
    fireEvent.click(screen.getByRole("button", { name: "Voice 4 Dot 2" }))
    const voices = voiceSettings(4)
    choose(voices.getByLabelText("Pace"), "16th")
    choose(voices.getByLabelText("Rule"), "Rise")

    click("Export patterns")

    await waitFor(() => expect(files.written).toHaveLength(1))
    const exported = JSON.parse(files.written[0])
    expect(exported.format).toBe("midiseq-patterns")
    expect(exported.voices[3].pattern[1].on).toBe(false)
    expect(exported.voices[3]).toMatchObject({ pace: "16th", rule: "rise" })
    expect(exported.voices).toEqual(patch().voices)
    expect(exported).not.toHaveProperty("patch")
    expect(files.saves).toEqual([
      {
        suggestedName: "untitled.midiseqpat.json",
        extension: ".midiseqpat.json",
      },
    ])
  })

  it("leaves the patch's own file alone when exporting", async () => {
    const files = recordingPickers()
    setup({ fileService: files.service })
    rootStore.sequencerStore.fileName = "Bassline.midiseq.json"
    // the first click opens the voice, the second switches the dot
    fireEvent.click(screen.getByRole("button", { name: "Voice 1 Dot 1" }))
    fireEvent.click(screen.getByRole("button", { name: "Voice 1 Dot 1" }))

    click("Export patterns")
    await waitFor(() => expect(files.written).toHaveLength(1))

    expect(files.saves[0].suggestedName).toBe("Bassline.midiseqpat.json")
    // Save still asks where the patch goes, rather than writing over the
    // patterns, and the patch still counts as unsaved
    expect(rootStore.fileService.canWriteInPlace).toBe(false)
    expect(rootStore.sequencerStore.fileName).toBe("Bassline.midiseq.json")
    expect(rootStore.sequencerStore.isSaved).toBe(false)
  })

  it("imports patterns into every voice as one undoable edit", async () => {
    const source = createDefaultPatch()
    source.voices[0].pattern[0] = { ...source.voices[0].pattern[0], on: false }
    source.voices[2].patternLength = 6
    source.voices[3].pattern[9] = {
      ...source.voices[3].pattern[9],
      ratchet: 4,
      condition: "last",
    }
    source.voices[2].rule = "fall"
    source.tempo = 70
    const files = recordingPickers(
      serializePatterns(createPatternsFile(source)),
    )
    setup({ fileService: files.service })
    const before = patch()

    click("Import patterns")

    await waitFor(() => expect(patch().voices[2].patternLength).toBe(6))
    expect(files.opens).toEqual([".midiseqpat.json"])
    expect(patch().voices[0].pattern[0].on).toBe(false)
    expect(patch().voices[3].pattern[9]).toMatchObject({
      ratchet: 4,
      condition: "last",
    })
    // the voice's settings come across with its dots
    expect(patch().voices[2].rule).toBe("fall")
    // and the sequencer stays as it was
    expect(patch().tempo).toBe(before.tempo)

    fireEvent.click(editItem("Undo"))
    expect(patch()).toBe(before)
  })

  it("explains when a file isn't patterns, and changes nothing", async () => {
    const files = recordingPickers(
      serializeFile(createFile(createDefaultPatch())),
    )
    setup({ fileService: files.service })
    const before = patch()
    const alert = vi.mocked(window.alert)

    click("Import patterns")

    await waitFor(() => expect(alert).toHaveBeenCalled())
    expect(alert.mock.lastCall?.[0]).toMatch(/Couldn't import those patterns/)
    expect(patch()).toBe(before)
  })

  // Chrome refuses a picker it doesn't like with a TypeError; that must not
  // look like a dismissed picker, or the button seems dead
  const refusingPickers = () =>
    new FileService({
      showOpenFilePicker: async () => {
        throw new TypeError("Extension contains invalid characters.")
      },
      showSaveFilePicker: async () => {
        throw new TypeError("Extension contains invalid characters.")
      },
    })

  it("says so when the browser won't open a picker", async () => {
    setup({ fileService: refusingPickers() })
    const alert = vi.mocked(window.alert)
    const before = patch()

    click("Export patterns")
    await waitFor(() =>
      expect(alert.mock.lastCall?.[0]).toMatch(
        /Couldn't export the patterns\. Extension contains invalid/,
      ),
    )

    click("Import patterns")
    await waitFor(() =>
      expect(alert.mock.lastCall?.[0]).toMatch(/Couldn't import patterns\./),
    )
    expect(patch()).toBe(before)
  })

  it("stays quiet when the picker is simply closed", async () => {
    const closed = async () => {
      throw new DOMException("The user aborted a request.", "AbortError")
    }
    setup({
      fileService: new FileService({
        showOpenFilePicker: closed,
        showSaveFilePicker: closed,
      }),
    })
    const alert = vi.mocked(window.alert)
    alert.mockClear()

    click("Export patterns")
    click("Import patterns")
    await act(async () => {})

    expect(alert).not.toHaveBeenCalled()
  })
})

describe("ending a take", () => {
  const arm = () => {
    click("Record")
    expect(rootStore.recorder.isRecording).toBe(true)
  }

  it("ends when the patch is saved, before it is written", async () => {
    const files = fakeFiles()
    setup({ fileService: files.service })
    arm()
    rootStore.midiInput.handleMessage([0x90, 60, 100])

    click("File")
    menuItem("Save")

    expect(rootStore.recorder.isRecording).toBe(false)
    await waitFor(() => expect(files.written).toHaveLength(1))
    // what was recorded is in what was written
    expect(JSON.parse(files.written[0]).patch.steps[0].notes).toEqual([60])
  })

  it("ends on Save As too", async () => {
    const files = fakeFiles()
    setup({ fileService: files.service })
    arm()

    click("File")
    menuItem(/Save As/i)

    expect(rootStore.recorder.isRecording).toBe(false)
    await waitFor(() => expect(files.written).toHaveLength(1))
  })

  it("ends when a file is opened, and records nothing into it", async () => {
    const saved = { ...createDefaultPatch(), tempo: 96 }
    const files = fakeFiles(serializeFile(createFile(saved)))
    setup({ fileService: files.service })
    arm()

    click("File")
    menuItem("Open…")
    await waitFor(() => expect(patch().tempo).toBe(96))

    expect(rootStore.recorder.isRecording).toBe(false)
    act(() => {
      rootStore.midiInput.handleMessage([0x90, 72, 100])
    })
    expect(patch().steps[0].notes).toEqual([])
  })

  it("carries on when opening is called off", () => {
    setup()
    vi.mocked(window.confirm).mockReturnValue(false)
    rootStore.sequencerStore.isSaved = false
    arm()

    click("File")
    menuItem("Open…")

    expect(rootStore.recorder.isRecording).toBe(true)
  })

  it("ends when the step is cleared, as its own undo entry", () => {
    setup()
    arm()
    act(() => {
      rootStore.midiInput.handleMessage([0x90, 60, 100])
    })
    expect(patch().steps[0].notes).toEqual([60])

    click("Clear")
    expect(rootStore.recorder.isRecording).toBe(false)
    expect(patch().steps[0].notes).toEqual([])

    // the clear comes off first, and the note recorded comes back
    fireEvent.click(editItem("Undo"))
    expect(patch().steps[0].notes).toEqual([60])
  })

  it("ends when Play is pressed", () => {
    setup()
    arm()

    click("Play")
    expect(rootStore.recorder.isRecording).toBe(false)
  })

  it("can be armed again once playing, to record over what plays", () => {
    setup()
    click("Play")
    arm()

    expect(rootStore.player.isPlaying).toBe(true)
    expect(rootStore.recorder.isRecording).toBe(true)
  })

  it("is not ended by auditioning a step", () => {
    setup()
    arm()

    click(stepName(5))
    expect(rootStore.recorder.isRecording).toBe(true)
    expect(rootStore.recorder.target).toBe(4)
  })
})
