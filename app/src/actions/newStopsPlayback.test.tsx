import { act, renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { StoreContext } from "../hooks/useStores"
import RootStore from "../stores/RootStore"
import { useFileActions } from "./file"

// File → New must stop the player (issue #506); Open and Open Recent are
// deliberately not covered here.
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
