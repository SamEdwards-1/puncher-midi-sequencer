import { createDefaultPatch, type MidiImportOptions } from "@midiseq/core"
import { act, renderHook } from "@testing-library/react"
import { expect, it } from "vitest"
import { StoreContext } from "../hooks/useStores"
import type { MidiImportSession } from "../services/MidiImportSession"
import RootStore from "../stores/RootStore"
import { usePatchEditor } from "./patch"

it("rejects a stale import after editing and undoing back to the original patch, and accepts one undoable replacement", async () => {
  const root = new RootStore({ requestMIDIAccess: null, storage: null })
  const { result, unmount } = renderHook(usePatchEditor, {
    wrapper: ({ children }) => (
      <StoreContext.Provider value={root}>{children}</StoreContext.Provider>
    ),
  })
  const original = root.sequencerStore.patch
  const imported = { ...createDefaultPatch(), tempo: 143 }
  let finish!: (patch: typeof imported) => void
  const session = {
    disposed: false,
    apply: () =>
      new Promise<typeof imported>((resolve) => {
        finish = resolve
      }),
  } as unknown as MidiImportSession
  const options = {} as MidiImportOptions // action passes options through; transform is held at the worker boundary
  let stale!: Promise<boolean>
  act(() => {
    stale = result.current.importMidi(session, options)
  })
  act(() => {
    result.current.editSequencer({ tempo: 99 })
    root.history.undo()
  })
  expect(root.sequencerStore.patch).toBe(original)
  await act(async () => {
    finish(imported)
    expect(await stale).toBe(false)
  })
  expect(root.sequencerStore.patch).toBe(original)
  expect(root.history.canUndo).toBe(false)
  let accepted!: Promise<boolean>
  act(() => {
    accepted = result.current.importMidi(session, options)
  })
  await act(async () => {
    finish(imported)
    expect(await accepted).toBe(true)
  })
  expect(root.sequencerStore.patch).toBe(imported)
  act(() => root.history.undo())
  expect(root.sequencerStore.patch).toBe(original)
  expect(root.history.canUndo).toBe(false)
  unmount()
  root.dispose()
})
