import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Cdp } from "../../scripts/Cdp.ts"

class FakeSocket extends EventTarget {
  static latest: FakeSocket
  sent: string[] = []
  constructor() {
    super()
    FakeSocket.latest = this
  }
  send(message: string) {
    this.sent.push(message)
  }
  close() {
    this.dispatchEvent(new Event("close"))
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("WebSocket", FakeSocket)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const connected = async () => {
  const opened = Cdp.open("ws://test")
  const socket = FakeSocket.latest
  socket.dispatchEvent(new Event("open"))
  return { client: await opened, socket }
}

it("rejects screenshot commands when the browser disconnects", async () => {
  const { client, socket } = await connected()
  const rejected = vi.fn()
  void client.send("Page.navigate").catch(rejected)
  void client.send("Runtime.evaluate").catch(rejected)
  socket.close()
  await Promise.resolve()
  expect(rejected).toHaveBeenCalledTimes(2)
  expect(rejected).toHaveBeenCalledWith(expect.any(Error))
  expect(vi.getTimerCount()).toBe(0)
  await expect(client.send("Browser.close", {}, true)).rejects.toThrow(
    /closed/i,
  )
})

it("rejects screenshot commands when the browser socket errors", async () => {
  const { client, socket } = await connected()
  const rejected = vi.fn()
  void client.send("Runtime.evaluate").catch(rejected)
  socket.dispatchEvent(new Event("error"))
  await Promise.resolve()
  expect(rejected).toHaveBeenCalledWith(expect.any(Error))
  expect(vi.getTimerCount()).toBe(0)
})

it("times out unanswered screenshot commands instead of hanging cleanup", async () => {
  const { client } = await connected()
  const rejected = vi.fn()
  const socket = FakeSocket.latest
  const enabled = client.send("Page.enable")
  const { id } = JSON.parse(socket.sent[0])
  socket.dispatchEvent(
    new MessageEvent("message", {
      data: JSON.stringify({ id, result: { enabled: true } }),
    }),
  )
  await expect(enabled).resolves.toEqual({ enabled: true })
  expect(vi.getTimerCount()).toBe(0)
  void client.send("Browser.close", {}, true).catch(rejected)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(rejected).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.stringContaining("Browser.close"),
    }),
  )
  expect(vi.getTimerCount()).toBe(0)
  client.close()
})

it("times out a screenshot connection that never opens", async () => {
  const rejected = vi.fn()
  void Cdp.open("ws://test").catch(rejected)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(rejected).toHaveBeenCalledWith(expect.any(Error))
  expect(vi.getTimerCount()).toBe(0)
})
