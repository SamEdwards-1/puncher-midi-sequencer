import { act, renderHook } from "@testing-library/react"
import { Provider } from "jotai"
import { describe, expect, it } from "vitest"
import RootStore from "../stores/RootStore"
import { ManualTicker } from "../test/fakes"
import { useFollowPlayback } from "./useFollowPlayback"
import { useSelectedStep } from "./useSequencerView"
import { StoreContext } from "./useStores"

describe("stopping playback", () => {
  it("resets selection to step 01 after Stop but preserves it through Pause", () => {
    const root = new RootStore({
      requestMIDIAccess: null,
      storage: null,
      ticker: new ManualTicker(),
      now: () => 1000,
    })
    const { result, unmount } = renderHook(
      () => {
        useFollowPlayback()
        return useSelectedStep()
      },
      {
        wrapper: ({ children }) => (
          <Provider>
            <StoreContext.Provider value={root}>
              {children}
            </StoreContext.Provider>
          </Provider>
        ),
      },
    )
    act(() => result.current[1](5))
    act(() => root.player.play(5))
    act(() => root.player.pause())
    expect(result.current[0]).toBe(5)
    act(() => root.player.stop())
    expect(result.current[0]).toBe(0)
    unmount()
    root.dispose()
  })
})
