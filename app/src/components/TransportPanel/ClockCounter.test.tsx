import { createDemoPatch } from "@midiseq/core"
import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { StoreContext } from "../../hooks/useStores"
import RootStore from "../../stores/RootStore"
import { immediateStepWork, ManualTicker } from "../../test/fakes"
import { ClockCounter } from "./ClockCounter"

describe("elapsed musical clock counter", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("counts auditions from their own start and hides after they finish or are stopped", async () => {
    let now = 1000
    let frame: FrameRequestCallback = () => {}
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frame = callback
      return 1
    })
    vi.stubGlobal("cancelAnimationFrame", vi.fn())
    const work = immediateStepWork()
    const root = new RootStore({
      requestMIDIAccess: null,
      storage: null,
      stepWork: work,
      ticker: new ManualTicker(),
      now: () => now,
    })
    root.sequencerStore.patch = { ...createDemoPatch(), tempo: 120 }
    const view = render(
      <StoreContext.Provider value={root}>
        <ClockCounter />
      </StoreContext.Provider>,
    )
    await act(async () => {
      await root.player.previewStep(0)
    })
    const preview = root.player.preview
    expect(preview).not.toBeNull()
    act(() => {
      now = (preview?.time ?? 0) + 500
      frame(now)
    })
    expect(screen.getByTestId("clock-counter")).toHaveTextContent("001:02")
    act(() => {
      now = (preview?.end ?? 0) + 1
      frame(now)
    })
    expect(screen.queryByTestId("clock-counter")).toBeNull()
    await act(async () => {
      await root.player.previewStep(0)
    })
    expect(screen.getByTestId("clock-counter")).toHaveTextContent("001:01")
    act(() => root.player.stopPreview())
    expect(screen.queryByTestId("clock-counter")).toBeNull()
    view.unmount()
    root.dispose()
    work.dispose()
  })

  it("counts the playback timeline across measures and holds through pause before resetting on Stop", () => {
    let now = 1000
    let frame: FrameRequestCallback = () => {}
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frame = callback
      return 1
    })
    vi.stubGlobal("cancelAnimationFrame", vi.fn())
    const ticker = new ManualTicker()
    const root = new RootStore({
      requestMIDIAccess: null,
      storage: null,
      ticker,
      now: () => now,
    })
    root.sequencerStore.patch = { ...createDemoPatch(), tempo: 120 }
    render(
      <StoreContext.Provider value={root}>
        <ClockCounter />
      </StoreContext.Provider>,
    )
    const counter = () => screen.getByTestId("clock-counter")
    const advance = (time: number) =>
      act(() => {
        while (now < time) {
          now = Math.min(now + 25, time)
          ticker.tick()
        }
        frame(now)
      })
    expect(screen.queryByTestId("clock-counter")).toBeNull()
    act(() => root.player.play())
    expect(counter()).toHaveTextContent("001:01")
    advance(1550)
    expect(counter()).toHaveTextContent("001:02")
    advance(3050)
    expect(counter()).toHaveTextContent("002:01")
    act(() => root.player.pause())
    advance(5050)
    expect(counter()).toHaveTextContent("002:01")
    act(() => root.player.play())
    advance(5600)
    expect(counter()).toHaveTextContent("002:02")
    act(() => root.player.stop())
    expect(screen.queryByTestId("clock-counter")).toBeNull()
    act(() => root.player.play())
    expect(counter()).toHaveTextContent("001:01")
    root.dispose()
  })

  it("shows MIDI song position immediately without counting the scheduling lookahead", () => {
    const root = new RootStore({
      requestMIDIAccess: null,
      storage: null,
      ticker: new ManualTicker(),
      now: () => 1000,
    })
    root.player.setExternalSync(true)
    root.player.startSynced(17, 1000, 0)
    const view = render(
      <StoreContext.Provider value={root}>
        <ClockCounter />
      </StoreContext.Provider>,
    )
    expect(screen.getByTestId("clock-counter")).toHaveTextContent("005:02")
    view.unmount()
    root.dispose()
  })
})
