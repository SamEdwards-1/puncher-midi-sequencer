// The screenshot helper owns one browser socket; page commands use a flattened session.
const DEADLINE_MS = 30_000

// biome-ignore lint/suspicious/noExplicitAny: CDP payloads are untyped protocol JSON.
type Wire = any
type Message = {
  id?: number
  method?: string
  params?: Wire
  result?: Wire
  error?: { message: string }
  sessionId?: string
}

export class Cdp {
  private next = 1
  private pending = new Map<
    number,
    {
      done: (result: Wire) => void
      reject: (error: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()
  private listeners: ((message: Message) => void)[] = []
  private failure: Error | undefined
  sessionId: string | undefined
  private socket: WebSocket

  private constructor(socket: WebSocket) {
    this.socket = socket
    socket.addEventListener("close", () =>
      this.fail(new Error("CDP connection closed")),
    )
    socket.addEventListener("error", () =>
      this.fail(new Error("CDP connection failed")),
    )
    socket.addEventListener("message", (event) => {
      const message: Message = JSON.parse(String(event.data))
      if (message.id !== undefined) {
        const waiter = this.pending.get(message.id)
        if (!waiter) return
        this.pending.delete(message.id)
        clearTimeout(waiter.timer)
        if (message.error) waiter.reject(new Error(message.error.message))
        else waiter.done(message.result)
      } else {
        for (const listener of this.listeners) listener(message)
      }
    })
  }

  private fail(error: Error) {
    this.failure ??= error
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer)
      waiter.reject(this.failure)
    }
    this.pending.clear()
  }

  static open(url: string) {
    return new Promise<Cdp>((done, reject) => {
      const socket = new WebSocket(url)
      const cleanup = () => {
        clearTimeout(timer)
        socket.removeEventListener("open", opened)
        socket.removeEventListener("close", failed)
        socket.removeEventListener("error", failed)
      }
      const failed = () => {
        cleanup()
        socket.close()
        reject(new Error(`couldn't connect to ${url}`))
      }
      const opened = () => {
        cleanup()
        done(new Cdp(socket))
      }
      const timer = setTimeout(failed, DEADLINE_MS)
      socket.addEventListener("open", opened)
      socket.addEventListener("close", failed)
      socket.addEventListener("error", failed)
    })
  }

  send(method: string, params: object = {}, browser = false) {
    if (this.failure) return Promise.reject(this.failure)
    const id = this.next++
    const sessionId = browser ? undefined : this.sessionId
    return new Promise<Wire>((done, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP command timed out: ${method}`))
      }, DEADLINE_MS)
      this.pending.set(id, { done, reject, timer })
      try {
        this.socket.send(JSON.stringify({ id, method, params, sessionId }))
      } catch (error) {
        this.fail(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  on(listener: (message: Message) => void) {
    this.listeners.push(listener)
  }

  close() {
    this.fail(new Error("CDP connection closed"))
    this.socket.close()
  }
}
