import { createFile, serializeFile } from "@midiseq/core"
import { act, renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { StoreContext } from "../hooks/useStores"
import type { RecentFile } from "../services/RecentFilesStorage"
import RootStore from "../stores/RootStore"
import { useFileActions } from "./file"

// File → New, Open and Open Recent replace the patch, so each stops the
// player (issue #506); a cancelled prompt or picker leaves it playing.
const setup = () => {
  const root = new RootStore({ requestMIDIAccess: null, storage: null })
  const hook = renderHook(useFileActions, {
    wrapper: ({ children }) => (
      <StoreContext.Provider value={root}>{children}</StoreContext.Provider>
    ),
  })
  act(() => root.player.play())
  expect(root.player.isPlaying).toBe(true)
  return { root, ...hook }
}

afterEach(() => vi.restoreAllMocks())

it("new_patch_stops_playback", () => {
  const { root, result, unmount } = setup()
  act(() => result.current.newPatch())
  expect(root.player.isPlaying).toBe(false)
  unmount()
  root.dispose()
})

it("cancelled_discard_prompt_keeps_playing", () => {
  const { root, result, unmount } = setup()
  root.sequencerStore.isSaved = false
  vi.spyOn(window, "confirm").mockReturnValue(false)
  act(() => result.current.newPatch())
  expect(root.player.isPlaying).toBe(true)
  unmount()
  root.dispose()
})

const patchText = (root: RootStore) => ({
  handle: null,
  name: "a.midiseq.json",
  text: serializeFile(createFile(root.sequencerStore.patch)),
})

it("a late Open cannot discard edits made since the picker was shown", async () => {
  const { root, result, unmount } = setup()
  const opened = patchText(root)
  vi.spyOn(window, "confirm").mockReturnValue(false)
  vi.spyOn(root.fileService, "open").mockImplementation(async () => {
    root.sequencerStore.patch = { ...root.sequencerStore.patch, tempo: 157 }
    return opened
  })
  await act(() => result.current.open())
  expect(root.sequencerStore.patch.tempo).toBe(157)
  expect(root.player.isPlaying).toBe(true)
  unmount()
  root.dispose()
})

it("open_stops_playback_once_a_file_is_picked", async () => {
  const { root, result, unmount } = setup()
  vi.spyOn(root.fileService, "open").mockResolvedValue(patchText(root))
  await act(() => result.current.open())
  expect(root.player.isPlaying).toBe(false)
  unmount()
  root.dispose()
})

it("cancelled_open_picker_keeps_playing", async () => {
  const { root, result, unmount } = setup()
  vi.spyOn(root.fileService, "open").mockResolvedValue(null)
  await act(() => result.current.open())
  expect(root.player.isPlaying).toBe(true)
  unmount()
  root.dispose()
})

it("open_recent_stops_playback_once_the_file_is_read", async () => {
  const { root, result, unmount } = setup()
  vi.spyOn(root.fileService, "reopen").mockResolvedValue(patchText(root))
  const recent = { name: "a.midiseq.json", handle: {} } as RecentFile
  await act(() => result.current.openRecent(recent))
  expect(root.player.isPlaying).toBe(false)
  unmount()
  root.dispose()
})

it("open_recent_keeps_playing_when_the_file_cannot_be_read", async () => {
  const { root, result, unmount } = setup()
  vi.spyOn(root.fileService, "reopen").mockRejectedValue(new Error("gone"))
  vi.spyOn(window, "alert").mockImplementation(() => {})
  const recent = { name: "a.midiseq.json", handle: {} } as RecentFile
  await act(() => result.current.openRecent(recent))
  expect(root.player.isPlaying).toBe(true)
  unmount()
  root.dispose()
})
