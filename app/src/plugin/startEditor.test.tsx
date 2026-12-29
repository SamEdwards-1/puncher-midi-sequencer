import { act, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { FakeNativeBridge } from "./fakeNativeBridge"
import { BRIDGE_GLOBAL } from "./nativeBridge"
import { StartedEditor, startEditor } from "./startEditor"

let started: StartedEditor | null = null
let container: HTMLElement | null = null
afterEach(() => {
  act(() => started?.root.unmount())
  started?.store?.dispose()
  container?.remove()
  started = null
  container = null
})

// a window of its own, so the bridge global of one test can't leak
const editorWindow = (bridge?: FakeNativeBridge) =>
  (bridge === undefined ? {} : { [BRIDGE_GLOBAL]: bridge }) as unknown as Window

const start = async (target: Window, handshakeMs = 50) => {
  container = document.createElement("div")
  document.body.append(container)
  await act(async () => {
    started = await startEditor(target, container as HTMLElement, {
      handshakeMs,
      store: { storage: null },
    })
  })
  return started as unknown as StartedEditor
}

describe("starting the plugin editor", () => {
  it("shows the missing-bridge screen when nothing hosts the editor", async () => {
    const { store } = await start(editorWindow())
    expect(store).toBeNull()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "opened without the plugin's native bridge",
    )
  })

  it("shows the protocol screen when native's ready speaks another protocol", async () => {
    const bridge = new FakeNativeBridge({ protocol: 7, deliver: (r) => r() })
    const { store } = await start(editorWindow(bridge))
    expect(store).toBeNull()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "speaks bridge protocol 1, but the plugin speaks 7",
    )
  })

  it("shows the no-answer screen when native never answers hello", async () => {
    const bridge = new FakeNativeBridge({ silent: true })
    const { store } = await start(editorWindow(bridge), 5)
    expect(store).toBeNull()
    expect(screen.getByRole("alert")).toHaveTextContent("didn't answer")
  })

  it("opens on native's patch once the handshake is done", async () => {
    const bridge = new FakeNativeBridge({ deliver: (r) => r() })
    bridge.patch = null
    const { store } = await start(editorWindow(bridge))
    expect(document.querySelector("[data-bridge-missing]")).toBeNull()
    // a fresh instance: native now holds the editor's first patch
    expect(bridge.revision).toBe(1)
    expect(bridge.patch).toEqual(store?.sequencerStore.patch)
    bridge.dispose()
  })
})
