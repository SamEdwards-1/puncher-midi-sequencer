// Records the YouTube feature-tour video of the app, music first: headless
// Edge plays the first patch through the built-in synth while a scripted
// cursor tours the window, and ffmpeg muxes the result into an MP4.
// `pnpm demo:video --help`.
//
// How the capture works, and why this shape:
// - Video: CDP `Page.startScreencast` frames (JPEG), each written to disk
//   with its timestamp, then fed to ffmpeg's concat demuxer. Tab capture
//   (`getDisplayMedia` + `--auto-select-tab-capture-source-by-title`) was
//   tried first and Edge 156 picks the monitor instead of the tab, headless
//   or not; screencast is the one headless path that works.
// - Audio: the synth's output never reaches a device in headless, so the
//   init script tees every `AudioNode.connect(context.destination)` into a
//   MediaStreamDestination as well (spessasynth connects 17 worklet
//   outputs, one per channel plus effects, so the output index is kept),
//   and a MediaRecorder in the page records that stream as Opus.
// - Sync: both clocks are wall time (frame metadata timestamps and
//   `Date.now()` at recorder start), so the concat list starts at the
//   audio's start; ffmpeg then resamples the frames to constant 30 fps.
// - Frame size: the screencast returns the *window's* surface, cropped,
//   not the emulated viewport, so Edge is launched with a 1920x1080 window
//   at device scale 4/3 and the viewport emulated at 1440x810 — the layout
//   the README screenshots use, at 1080p.
// - The cursor and captions are DOM overlays in the page (the screencast
//   shows no pointer); the cursor follows the real mouse events that CDP
//   `Input.dispatchMouseEvent` raises, so what it points at is what is hit.
//
// Like verify-shot.ts: raw CDP over Node's WebSocket, no new dependency,
// one file with no local imports (Node runs it with type stripping).
// ffmpeg is the one external tool: `--ffmpeg`, env MIDISEQ_FFMPEG, or PATH.
//
// Exit codes: 0 video written; 2 bad arguments; 3 setup or a tour step failed.
import { type ChildProcess, spawn, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const HELP = `pnpm demo:video [options]

Records the feature-tour demo video (1920x1080, 30 fps, H.264 + AAC).

Options
  --url <url>        use a running app (dev build: needs window.midiseq)
                     instead of starting a dev server
  --out <mp4>        where to write the video (default: <tmp>/puncher-demo.mp4)
  --ffmpeg <path>    ffmpeg executable (default: env MIDISEQ_FFMPEG, then PATH)
  --edge <path>      msedge executable (default: env MIDISEQ_EDGE, then the usual places)
  --work <dir>       keep the frames, audio and concat list here (default: a temp dir, deleted)
  --from <scene>     play, then skip straight to the named scene
  --until <scene>    stop after the named scene (for checking one part quickly)
  --remux            no recording: mux the frames and audio kept in --work again
`

// === ARGUMENTS ===

type Options = {
  url: string | null
  out: string
  ffmpeg: string
  edge: string | null
  work: string | null
  from: string | null
  until: string | null
  remux: boolean
}

const usage = (message: string): never => {
  process.stderr.write(`demo-video: ${message}\n\n${HELP}`)
  process.exit(2)
}

const parse = (argv: string[]): Options => {
  const options: Options = {
    url: null,
    out: join(tmpdir(), "puncher-demo.mp4"),
    ffmpeg: process.env.MIDISEQ_FFMPEG ?? "ffmpeg",
    edge: process.env.MIDISEQ_EDGE ?? null,
    work: null,
    from: null,
    until: null,
    remux: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === "--help" || flag === "-h") {
      process.stdout.write(HELP)
      process.exit(0)
    }
    if (flag === "--") continue
    if (flag === "--remux") {
      options.remux = true
      continue
    }
    const value = argv[++i]
    if (value === undefined) usage(`${flag} wants a value`)
    switch (flag) {
      case "--url":
        options.url = value
        break
      case "--out":
        options.out = resolve(value)
        break
      case "--ffmpeg":
        options.ffmpeg = value
        break
      case "--edge":
        options.edge = value
        break
      case "--work":
        options.work = resolve(value)
        break
      case "--from":
        options.from = value
        break
      case "--until":
        options.until = value
        break
      default:
        usage(`unknown option ${flag}`)
    }
  }
  return options
}

// === PROCESSES ===

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

class SetupError extends Error {}
const fail = (message: string): never => {
  throw new SetupError(message)
}

const freePort = () =>
  new Promise<number>((done, reject) => {
    const server = createServer()
    server.unref()
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      server.close(() =>
        done(
          typeof address === "object" && address !== null ? address.port : 0,
        ),
      )
    })
  })

// Windows' kill() leaves Vite's esbuild child running; taskkill /T takes the tree.
const killTree = (child: ChildProcess) => {
  if (child.pid === undefined || child.exitCode !== null) return
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    })
  } else {
    child.kill("SIGTERM")
  }
}

const waitForHttp = async (url: string, ms: number) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return
    } catch {
      // not listening yet
    }
    await sleep(250)
  }
  fail(`${url} didn't answer within ${ms / 1000}s`)
}

const startDevServer = async (children: ChildProcess[]) => {
  const wasmBuild = spawnSync(
    process.execPath,
    [join(APP_DIR, "..", "scripts", "build-engine-wasm.mjs")],
    { stdio: "inherit" },
  )
  if (wasmBuild.status !== 0) fail("Rust/WASM engine build failed")
  spawnSync(
    process.execPath,
    [join(APP_DIR, "..", "scripts", "fetch-soundfont.mjs")],
    { stdio: ["ignore", 2, 2] },
  )
  const port = await freePort()
  const vite = join(APP_DIR, "node_modules", "vite", "bin", "vite.js")
  if (!existsSync(vite))
    fail(`${vite} is missing: run pnpm install in this checkout`)
  const child = spawn(
    process.execPath,
    [vite, "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
    { cwd: APP_DIR, stdio: ["ignore", "ignore", "pipe"] },
  )
  children.push(child)
  let log = ""
  child.stderr?.on("data", (chunk) => {
    log += chunk
  })
  const url = `http://127.0.0.1:${port}/`
  try {
    await waitForHttp(url, 60_000)
  } catch (error) {
    process.stderr.write(log)
    throw error
  }
  return url
}

const findEdge = (given: string | null) => {
  const candidates =
    given !== null
      ? [given]
      : [
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          "/usr/bin/microsoft-edge",
          "/opt/microsoft/msedge/msedge",
        ]
  return (
    candidates.find((path) => existsSync(path)) ??
    fail("no Edge found; pass --edge or set MIDISEQ_EDGE")
  )
}

// Viewport in CSS px and the device scale that makes it 1920x1080.
const VIEW = { width: 1440, height: 810, scale: 4 / 3 }

const launchEdge = async (
  path: string,
  profile: string,
  children: ChildProcess[],
) => {
  const child = spawn(
    path,
    [
      "--headless=new",
      "--disable-gpu",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      // Edge's edge://sync-confirmation-dialog/ page, which a fresh profile
      // opens on its own a few seconds in, would hide ours (see main)
      "--disable-sync",
      "--disable-extensions",
      // the window is the screencast's surface: see the header
      `--window-size=${VIEW.width * VIEW.scale},${VIEW.height * VIEW.scale}`,
      `--force-device-scale-factor=${VIEW.scale}`,
      // no --mute-audio: the tap records the graph, and a muted context
      // is not worth the doubt
      "--autoplay-policy=no-user-gesture-required",
      "about:blank",
    ],
    { stdio: "ignore" },
  )
  children.push(child)
  const portFile = join(profile, "DevToolsActivePort")
  const until = Date.now() + 20_000
  while (Date.now() < until) {
    try {
      const [port, path] = readFileSync(portFile, "utf8").split("\n")
      if (port && path) return `ws://127.0.0.1:${port.trim()}${path.trim()}`
    } catch {
      // not written yet
    }
    await sleep(100)
  }
  return fail("Edge never opened its DevTools port")
}

// === CDP ===

// biome-ignore lint/suspicious/noExplicitAny: CDP payloads are untyped JSON
type Wire = any
type Message = {
  id?: number
  method?: string
  params?: Wire
  result?: Wire
  error?: { message: string }
  sessionId?: string
}

class Cdp {
  private next = 1
  private pending = new Map<
    number,
    { done: (r: Wire) => void; reject: (e: Error) => void }
  >()
  private listeners: ((m: Message) => void)[] = []
  sessionId: string | undefined
  private socket: WebSocket
  private constructor(socket: WebSocket) {
    this.socket = socket
    // a closed socket (Edge gone) fails every waiter rather than hanging the run
    socket.addEventListener("close", () => {
      for (const waiter of this.pending.values())
        waiter.reject(new SetupError("the DevTools connection closed"))
      this.pending.clear()
    })
    socket.addEventListener("message", (event) => {
      const message: Message = JSON.parse(String(event.data))
      if (message.id !== undefined) {
        const waiter = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) waiter?.reject(new Error(message.error.message))
        else waiter?.done(message.result)
      } else {
        for (const listener of this.listeners) listener(message)
      }
    })
  }
  static open(url: string) {
    return new Promise<Cdp>((done, reject) => {
      const socket = new WebSocket(url)
      socket.addEventListener("open", () => done(new Cdp(socket)))
      socket.addEventListener("error", () =>
        reject(new SetupError(`couldn't connect to ${url}`)),
      )
    })
  }
  send(method: string, params: object = {}, browser = false) {
    const id = this.next++
    const sessionId = browser ? undefined : this.sessionId
    this.socket.send(JSON.stringify({ id, method, params, sessionId }))
    return new Promise<Wire>((done, reject) => {
      // no CDP call here should take long; a hang is a lost page
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new SetupError(`${method} got no answer in 30s`))
      }, 30_000)
      this.pending.set(id, {
        done: (r) => {
          clearTimeout(timer)
          done(r)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      })
    })
  }
  on(listener: (m: Message) => void) {
    this.listeners.push(listener)
  }
  close() {
    this.socket.close()
  }
}

const evaluate = async (cdp: Cdp, expression: string) => {
  const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
  if (exceptionDetails) {
    throw new SetupError(
      `page script threw: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
    )
  }
  return result.value
}

// === PAGE: before the app loads ===

// Fake Web MIDI as verify-shot.ts has it (one keyboard in, one port out),
// the built-in synth routed, the dark theme, and the audio tap.
const INIT_SCRIPT = `(() => {
  const port = (id, name, type) => ({
    id, name, type, manufacturer: "", version: "", state: "connected", connection: "open",
    onstatechange: null, onmidimessage: null,
    send() {}, clear() {},
    open() { return Promise.resolve(this) }, close() { return Promise.resolve(this) },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true },
  })
  const access = {
    inputs: new Map([["in-0", port("in-0", "MIDI Keyboard", "input")]]),
    outputs: new Map([["out-0", port("out-0", "midiseq out", "output")]]),
    sysexEnabled: false, onstatechange: null,
    addEventListener() {}, removeEventListener() {},
  }
  Object.defineProperty(Navigator.prototype, "requestMIDIAccess", {
    value: () => Promise.resolve(access), configurable: true, writable: true,
  })
  const query = navigator.permissions.query.bind(navigator.permissions)
  navigator.permissions.query = (d) => d && d.name === "midi"
    ? Promise.resolve({ name: "midi", state: "granted", onchange: null })
    : query(d)
  for (const name of ["showOpenFilePicker", "showSaveFilePicker"]) {
    Object.defineProperty(window, name, { value: undefined, configurable: true, writable: true })
  }
  if (localStorage.getItem("demoVideo.seeded") === null) {
    localStorage.setItem("midiseq.midiOutputs", JSON.stringify({ all: ["Built-in synth"], voices: [null, null, null, null] }))
    localStorage.setItem("midiseq.midiInput", JSON.stringify(["MIDI Keyboard"]))
    localStorage.setItem("midiseq.theme", JSON.stringify({ mode: "dark", dark: "dark", light: "light" }))
    localStorage.setItem("demoVideo.seeded", "1")
  }
  // The tap: whatever connects to a context's destination also feeds a
  // MediaStreamDestination of that context. The output index is forwarded
  // because the synth connects each of its 17 worklet outputs by index.
  const taps = new WeakMap()
  window.__demoTaps = []
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (dest, ...rest) {
    const result = connect.call(this, dest, ...rest)
    if (dest instanceof AudioDestinationNode) {
      let tap = taps.get(dest.context)
      if (!tap) {
        tap = dest.context.createMediaStreamDestination()
        taps.set(dest.context, tap)
        window.__demoTaps.push(tap)
      }
      connect.call(this, tap, rest[0] ?? 0)
    }
    return result
  }
})()`

// === PAGE: overlays ===

// Cursor and caption layer, driven by the real pointer events CDP raises
// and by window.__demo.caption(). Font and colours sit with the app's own
// (Geist, the dark theme's surfaces), and the caption keeps clear of the
// bottom-left status note.
const OVERLAY_SCRIPT = `(() => {
  if (window.__demo) return
  const style = document.createElement("style")
  style.textContent = \`
    #demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
      width: 22px; height: 30px; transform: translate(-100px, -100px); will-change: transform;
      filter: drop-shadow(0 1px 2px rgba(0,0,0,.6)); }
    #demo-click { position: fixed; left: 0; top: 0; z-index: 2147483646; pointer-events: none;
      width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%;
      border: 2px solid #fff; opacity: 0; transform: scale(.4); }
    #demo-click.go { animation: demo-ripple .45s ease-out; }
    @keyframes demo-ripple { 0% { opacity: .9; transform: scale(.4) } 100% { opacity: 0; transform: scale(1.3) } }
    #demo-caption { position: fixed; left: 0; right: 0; bottom: 0; min-height: 76px;
      z-index: 2147483645; pointer-events: none; box-sizing: border-box;
      display: flex; align-items: center; justify-content: center;
      padding: 14px 120px; background: rgba(9, 11, 15, .94); color: #f3f4f6;
      font: 500 27px/1.3 Geist, "Geist Sans", system-ui, sans-serif; letter-spacing: .005em;
      text-align: center; box-shadow: 0 -1px 0 rgba(255,255,255,.08);
      opacity: 0; transition: opacity .3s ease; }
    #demo-caption.show { opacity: 1 }
    #demo-caption.hide { opacity: 0 }
    #demo-caption b { color: #f0abfc; font-weight: 600 }
    #demo-fade { position: fixed; inset: 0; z-index: 2147483644; pointer-events: none; background: #0b0d11; opacity: 0; transition: opacity 1.2s ease }
    #demo-fade.on { opacity: 1 }
  \`
  document.head.appendChild(style)
  const cursor = document.createElement("div")
  cursor.id = "demo-cursor"
  cursor.innerHTML = '<svg viewBox="0 0 22 30" width="22" height="30" xmlns="http://www.w3.org/2000/svg"><path d="M2 1.5 L2 24 L8 18.5 L12.5 28 L16.5 26.3 L12 17 L20 17 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  const click = document.createElement("div")
  click.id = "demo-click"
  const caption = document.createElement("div")
  caption.id = "demo-caption"
  const fade = document.createElement("div")
  fade.id = "demo-fade"
  document.body.append(fade, click, caption, cursor)
  const place = (x, y) => { cursor.style.transform = "translate(" + x + "px, " + y + "px)" }
  document.addEventListener("mousemove", (e) => place(e.clientX, e.clientY), { capture: true, passive: true })
  document.addEventListener("mousedown", (e) => {
    click.style.left = e.clientX + "px"; click.style.top = e.clientY + "px"
    click.classList.remove("go"); void click.offsetWidth; click.classList.add("go")
  }, { capture: true, passive: true })
  let hideTimer = 0
  window.__demo = {
    caption(html) {
      clearTimeout(hideTimer)
      if (!html) { caption.classList.remove("show"); caption.classList.add("hide"); return }
      // one span as the flex item: bare text nodes beside <b> would lose
      // the spaces between them
      const swap = () => { caption.innerHTML = "<span>" + html + "</span>"; caption.classList.remove("hide"); caption.classList.add("show") }
      if (caption.classList.contains("show")) { caption.classList.remove("show"); caption.classList.add("hide"); hideTimer = setTimeout(swap, 280) }
      else swap()
    },
    fade(on) { fade.classList.toggle("on", on) },
  }
})()`

// Finds a target: a CSS selector, or text=<label> for the first visible
// button, link, tab, option or [role] element whose aria-label or text is
// exactly <label>, or "<css> text=<label>". Returns its centre in CSS px.
const locate = (target: string) => `(() => {
  const target = ${JSON.stringify(target)}
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  let el = null
  const at = target.startsWith("text=") ? 0 : target.indexOf(" text=")
  if (at !== -1) {
    const scope = at === 0 ? "button, a, [role], summary, label, input[type=button], option" : target.slice(0, at)
    const label = target.slice(at === 0 ? 5 : at + 6)
    const all = [...document.querySelectorAll(scope)].filter(visible)
    el = all.find((e) =>
      (e.getAttribute("aria-label") ?? "").trim() === label || (e.textContent ?? "").trim() === label) ?? null
    // else the nearest control around a text part that is the label (a
    // preset row reads "Son clave 3–2" then "16th"): from the leaf up, so
    // the row is found and not the list holding it
    if (el === null) {
      const leaf = [...document.querySelectorAll("*")].find((part) =>
        part.children.length === 0 && visible(part) && (part.textContent ?? "").trim() === label)
      el = leaf?.closest(at === 0 ? "button, a, [role=option], [role=menuitem], [role=tab], [role=button], label, summary" : scope) ?? leaf ?? null
    }
  } else {
    el = [...document.querySelectorAll(target)].find(visible) ?? null
  }
  if (el === null) return null
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, expanded: el.getAttribute("aria-expanded") }
})()`

type Point = {
  x: number
  y: number
  w: number
  h: number
  expanded: string | null
}

// === DIRECTOR ===

// The tour's vocabulary. Every move is eased over real time so the
// screencast shows a hand, not a teleport; every wait is wall time so the
// music keeps the beat under it.
class Director {
  private x = VIEW.width / 2
  private y = VIEW.height / 2
  private cdp: Cdp
  private log: (line: string) => void
  constructor(cdp: Cdp, log: (line: string) => void) {
    this.cdp = cdp
    this.log = log
  }

  async find(target: string, timeout = 8000): Promise<Point> {
    if (process.env.DEMO_VERBOSE) this.log(`  find ${target}`)
    const until = Date.now() + timeout
    for (;;) {
      const point = await evaluate(this.cdp, locate(target))
      if (point !== null) return point as Point
      if (Date.now() > until) {
        const labels = await evaluate(
          this.cdp,
          `[...document.querySelectorAll("button, [role=option], [role=tab], [role=menuitem]")].filter(e => e.getBoundingClientRect().width > 0).map(e => (e.getAttribute("aria-label") || e.textContent || "").trim()).filter(Boolean).slice(0, 120).join(" · ")`,
        )
        this.log(`visible controls: ${labels}`)
        return fail(`nothing visible matches ${target}`)
      }
      await sleep(150)
    }
  }

  private async mouseTo(x: number, y: number, buttons = 0) {
    this.x = x
    this.y = y
    if (process.env.DEMO_VERBOSE)
      this.log(`  mouse ${x.toFixed(0)},${y.toFixed(0)}`)
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      buttons,
      button: buttons ? "left" : "none",
    })
  }

  /** Glides the cursor to a point over `ms`, eased. */
  async glide(x: number, y: number, ms = 650, buttons = 0) {
    const x0 = this.x
    const y0 = this.y
    const steps = Math.max(2, Math.round(ms / 16))
    const start = Date.now()
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      // ease in-out, with a slight overshoot-free settle
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
      await this.mouseTo(x0 + (x - x0) * e, y0 + (y - y0) * e, buttons)
      const due = start + (ms * i) / steps
      const left = due - Date.now()
      if (left > 0) await sleep(left)
    }
  }

  async moveTo(target: string, ms = 650) {
    const p = await this.find(target)
    // aim a little off centre so the hand looks human, within the box
    const jx = Math.min(p.w / 4, 6) * (Math.random() - 0.5)
    const jy = Math.min(p.h / 4, 4) * (Math.random() - 0.5)
    await this.glide(p.x + jx, p.y + jy, ms)
    return p
  }

  /** When the first click of the tour (Play) was pressed, for the audio alignment. */
  firstPressAt: number | null = null

  async press(button: "left" | "right" = "left") {
    this.firstPressAt ??= Date.now()
    if (process.env.DEMO_VERBOSE) this.log(`  press at ${Date.now()}`)
    const base = { x: this.x, y: this.y, button, clickCount: 1 }
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      buttons: button === "left" ? 1 : 2,
      ...base,
    })
    await sleep(70)
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      buttons: 0,
      ...base,
    })
  }

  /** Glides to a target and clicks it. */
  async click(target: string, ms = 650, settle = 350) {
    const p = await this.moveTo(target, ms)
    await sleep(120)
    await this.press()
    await sleep(settle)
    return p
  }

  /** Drags from the current point by (dx, dy) over `ms`. */
  async dragBy(dx: number, dy: number, ms = 700) {
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: this.x,
      y: this.y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    })
    await sleep(80)
    await this.glide(this.x + dx, this.y + dy, ms, 1)
    await sleep(80)
    await this.cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: this.x,
      y: this.y,
      button: "left",
      buttons: 0,
      clickCount: 1,
    })
  }

  async key(key: string, code = key, keyCode = 0) {
    const base = {
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    }
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...base })
    await sleep(40)
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base })
  }

  async type(text: string, perChar = 90) {
    for (const char of text) {
      await this.cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: char,
        text: char,
        unmodifiedText: char,
      })
      await this.cdp.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: char,
      })
      await sleep(perChar)
    }
  }

  /** Scrolls the page by `dy` CSS px with wheel ticks, as a hand would, over `ms`. */
  async scroll(dy: number, ms = 700) {
    const ticks = Math.max(1, Math.round(ms / 40))
    const step = dy / ticks
    for (let i = 0; i < ticks; i++) {
      await this.cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: this.x,
        y: this.y,
        deltaX: 0,
        deltaY: step,
      })
      await sleep(40)
    }
    await sleep(300)
  }

  /** Opens voice n's card if it is closed; a lane's head reads "n <instrument>, select voice". */
  async openVoice(n: number) {
    const head = `[aria-label^="${n} "][aria-label$=", select voice"]`
    const p = await this.find(head)
    if (p.expanded !== "true") await this.click(head, 700)
  }

  async caption(html: string) {
    await evaluate(this.cdp, `window.__demo.caption(${JSON.stringify(html)})`)
  }

  async fade(on: boolean) {
    await evaluate(this.cdp, `window.__demo.fade(${on})`)
  }

  wait = sleep
}

// === THE TOUR ===

// Scenes in order. Each is named so --until can stop after it. Timings
// assume the first patch (Bitter Flare, 120 BPM): a bar is 2 s.
type Scene = { name: string; run: (d: Director) => Promise<void> }

const SCENES: Scene[] = [
  {
    name: "play",
    run: async (d) => {
      await d.caption(
        "<b>PUNCHER</b> — a MIDI step sequencer that runs in your browser",
      )
      await d.wait(900)
      await d.click("text=Play", 900)
      await d.wait(600)
      await d.caption(
        "Press <b>Play</b>. The built-in synth needs nothing installed.",
      )
      await d.wait(3600)
    },
  },
  {
    name: "grid",
    run: async (d) => {
      await d.caption(
        "The sequencer walks a grid of steps. Each step is a chord of up to <b>four notes</b>.",
      )
      await d.moveTo('[aria-label^="Step 01"]', 700)
      await d.wait(500)
      await d.moveTo('[aria-label^="Step 04"]', 800)
      await d.wait(1200)
      await d.click('[aria-label^="Step 03"]', 600)
      await d.caption(
        "Click a step to see its notes — while playing, it also queues up <b>next</b>.",
      )
      await d.moveTo('[aria-label="Note 1"]', 900)
      await d.wait(700)
      await d.moveTo('[aria-label="Note 4"]', 700)
      await d.wait(2200)
    },
  },
  {
    name: "voices",
    run: async (d) => {
      await d.caption(
        "<b>Four voices</b> read the same step, each at its own pace with its own rhythm and note rule.",
      )
      // the editor folded to its header, so the voice card and the four
      // lanes sit above the caption in a 810 px tall view
      await d.click('[aria-label="Collapse the step editor"]', 700)
      await d.wait(500)
      await d.moveTo('[aria-label^="2 "][aria-label$=", select voice"]', 800)
      await d.wait(500)
      await d.moveTo('[aria-label^="4 "][aria-label$=", select voice"]', 600)
      await d.wait(700)
      await d.click('[aria-label^="1 "][aria-label$=", select voice"]', 700)
      await d.wait(900)
      await d.moveTo('[aria-label="Pace"]', 600)
      await d.wait(900)
      await d.moveTo('[aria-label="Rule"]', 500)
      await d.caption(
        "<b>Pace</b> sets how fast it plays; the <b>rule</b> picks which of the chord's notes it takes.",
      )
      await d.wait(2200)
      // dots inside the pattern's length (6 here): the ones past it are
      // placeholders and don't toggle
      await d.moveTo('[aria-label="Voice 1 Dot 3"]', 700)
      await d.caption(
        "The dots are its rhythm. Click one to select it, again to turn it <b>off</b> or on.",
      )
      await d.wait(400)
      await d.press()
      await d.wait(800)
      await d.press()
      await d.wait(2200)
      await d.press()
      await d.wait(600)
      await d.click('[aria-label="Voice 1 Dot 5"]', 450, 150)
      await d.press()
      await d.wait(2600)
    },
  },
  {
    name: "presets",
    run: async (d) => {
      await d.openVoice(1)
      await d.click('[aria-label="Presets"]', 700)
      await d.caption(
        "Or start from a <b>rhythm preset</b>: clave, bossa nova, Charleston, Euclidean…",
      )
      await d.wait(1200)
      await d.moveTo("text=Rumba clave", 700)
      await d.wait(600)
      await d.moveTo("text=Dotted eighths", 700)
      await d.wait(600)
      await d.click("text=Son clave 3–2", 600)
      await d.wait(1800)
      await d.moveTo('[aria-label="Hits"]', 700)
      await d.caption(
        "<b>Euclidean</b> hits, length and rotation. The voice keeps playing while you shape it.",
      )
      await d.wait(600)
      await d.click('[aria-label="Hits up"]', 300, 500)
      await d.click('[aria-label="Hits up"]', 150, 900)
      await d.wait(1200)
      await d.key("Escape", "Escape", 27)
      await d.wait(900)
    },
  },
  {
    name: "jumps",
    run: async (d) => {
      // The first patch's own jump, 02 → 04, shown rather than a new one
      // made: while playing, the step editor follows the playhead, so a
      // pick would land on whichever step is sounding at that moment.
      await d.caption(
        "<b>Conditional jumps</b> reroute the sequence: always, every nth pass, or by chance.",
      )
      await d.moveTo('[aria-label^="Step 02"]', 800)
      await d.wait(1400)
      await d.moveTo('[aria-label^="Step 04"]', 700)
      await d.caption(
        "Here step 2 jumps to step 4. A pair shares a colour: source top right, destination bottom right.",
      )
      await d.wait(1800)
      await d.moveTo('[aria-label^="Step 02"]', 600)
      await d.wait(2400)
    },
  },
  {
    name: "scale",
    run: async (d) => {
      await d.caption(
        "The notes suggest their <b>scales</b>. Pick one, and any voice can fit its notes to it.",
      )
      await d.moveTo('[aria-label="Scale"]', 700)
      await d.wait(900)
      await d.click("text=A minor", 700)
      await d.wait(1500)
      await d.click("text=C major", 500)
      await d.wait(1500)
    },
  },
  {
    name: "envelopes",
    run: async (d) => {
      await d.caption(
        "Under the lanes, a <b>piano roll</b> of what the voices play, with velocity and CC envelopes.",
      )
      // the roll is below the fold: scrolling shrinks the grid and brings
      // the roll up to the window's bottom
      await d.glide(VIEW.width * 0.5, VIEW.height * 0.6, 400)
      await d.scroll(420, 900)
      await d.wait(600)
      await d.moveTo('[aria-label="Zoom to fit"]', 700)
      await d.wait(600)
      await d.click('[role="tab"] text=Velocity 2', 700)
      await d.wait(900)
      await d.click('[role="tab"] text=Velocity 1', 500)
      await d.wait(400)
      await d.moveTo('[aria-label="Add CC"]', 600)
      await d.caption(
        "Draw a CC ramp, then <b>modulate</b> a setting with it: a voice's pace, its pattern, the sequencer.",
      )
      await d.wait(2400)
      await d.scroll(-420, 900)
      await d.moveTo(
        '[aria-label="Modulation settings: Sequencer · Pace"]',
        800,
      )
      await d.wait(2000)
    },
  },
  {
    name: "transport",
    run: async (d) => {
      await d.caption(
        "<b>Tempo</b> from 20 to 400 BPM: type it, step it, or drag it.",
      )
      await d.moveTo('[aria-label="Tempo"]', 700)
      await d.wait(200)
      await d.dragBy(0, -70, 1100)
      await d.wait(1600)
      await d.dragBy(0, 70, 1100)
      await d.wait(1200)
      await d.moveTo('[aria-label="Solo Voice 1"]', 700)
      await d.caption("Mute and <b>Solo</b> to listen in on one voice.")
      await d.wait(200)
      await d.press()
      await d.wait(2600)
      await d.press()
      await d.wait(900)
    },
  },
  {
    name: "midi",
    run: async (d) => {
      await d.click("text=Settings", 700)
      await d.wait(500)
      await d.click("text=MIDI", 600)
      await d.caption(
        "Send the voices to a <b>DAW or hardware</b>, each on its own MIDI channel. Record from any keyboard.",
      )
      await d.wait(900)
      await d.moveTo("text=Outputs", 700)
      await d.wait(900)
      await d.moveTo("text=Voice outputs", 700)
      await d.wait(900)
      await d.moveTo("text=Clock", 700)
      await d.wait(1200)
      await d.click("text=Close", 600)
      await d.wait(400)
    },
  },
  {
    name: "files",
    run: async (d) => {
      await d.click("text=File", 700)
      await d.caption(
        "Save patches, import and export <b>MIDI</b>, or render the performance to <b>audio</b>.",
      )
      await d.wait(600)
      await d.moveTo("text=Import MIDI…", 600)
      await d.wait(500)
      await d.moveTo("text=Render Audio…", 700)
      await d.wait(1600)
      await d.key("Escape", "Escape", 27)
      await d.wait(500)
    },
  },
  {
    name: "outro",
    run: async (d) => {
      await d.moveTo('[aria-label^="Step 02"]', 900)
      await d.caption(
        "<b>PUNCHER</b> · free, in your browser · <b>punchermidi.app</b>",
      )
      await d.wait(4200)
      await d.fade(true)
      await d.wait(1500)
    },
  },
]

// === RECORDING ===

type Frame = { t: number; file: string }

const record = async (
  options: Options,
  cdp: Cdp,
  url: string,
  work: string,
  targetId: string,
) => {
  const log = (line: string) => process.stderr.write(`${line}\n`)
  const errors: string[] = []
  cdp.on((message) => {
    const { method, params } = message
    if (method === "Runtime.exceptionThrown") {
      errors.push(
        params.exceptionDetails.exception?.description ??
          params.exceptionDetails.text,
      )
    } else if (
      method === "Runtime.consoleAPICalled" &&
      params.type === "error"
    ) {
      errors.push(
        params.args.map((a: Wire) => a.value ?? a.description ?? "").join(" "),
      )
    }
  })

  await cdp.send("Page.enable")
  await cdp.send("Runtime.enable")
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: VIEW.width,
    height: VIEW.height,
    deviceScaleFactor: VIEW.scale,
    mobile: false,
  })
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: "dark" }],
  })
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: INIT_SCRIPT,
  })
  await cdp.send("Page.navigate", { url })

  const until = Date.now() + 30_000
  while (
    !(await evaluate(
      cdp,
      `typeof window.midiseq === "object" && (document.querySelector("#root")?.childElementCount ?? 0) > 0`,
    ).catch(() => false))
  ) {
    if (Date.now() > until)
      fail(`the app at ${url} never got ready (is it a dev build?)`)
    await sleep(200)
  }
  // the synth has to be ready before Play means sound
  const synthUntil = Date.now() + 90_000
  for (;;) {
    const state = await evaluate(cdp, "midiseq.synthStore.state")
    if (state === "ready") break
    if (state === "error")
      fail(
        `the synth failed: ${await evaluate(cdp, "midiseq.synthStore.error")}`,
      )
    if (Date.now() > synthUntil) fail("the synth never got ready")
    await sleep(250)
  }
  if ((await evaluate(cdp, "window.__demoTaps.length")) === 0)
    fail("the audio tap caught no context; was the synth's output connected?")
  await evaluate(cdp, OVERLAY_SCRIPT)
  // any status toast from startup, out of the shot
  const dismiss = await evaluate(cdp, locate('[aria-label="Dismiss"]'))
  if (dismiss !== null)
    await evaluate(
      cdp,
      `document.querySelector('[aria-label="Dismiss"]').click()`,
    )
  await sleep(800)

  // audio: Opus from the tap, started first; its start is the timeline's zero
  const audioStart: number = await evaluate(
    cdp,
    `(async () => {
      const tap = window.__demoTaps[0]
      const chunks = []
      const recorder = new MediaRecorder(tap.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 256000 })
      recorder.ondataavailable = (e) => chunks.push(e.data)
      const started = new Promise((done) => { recorder.onstart = () => done(Date.now()) })
      window.__demoStopAudio = () => new Promise((done) => {
        recorder.onstop = async () => {
          const bytes = new Uint8Array(await new Blob(chunks, { type: "audio/webm" }).arrayBuffer())
          let s = ""
          for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
          done(btoa(s))
        }
        recorder.stop()
      })
      recorder.start(250)
      return await started
    })()`,
  )

  if (process.env.DEMO_VERBOSE) log(`  audio start ${audioStart}`)

  // video: screencast frames to disk as they come
  const framesDir = join(work, "frames")
  mkdirSync(framesDir, { recursive: true })
  const frames: Frame[] = []
  let dropped = 0
  cdp.on((message) => {
    if (message.method !== "Page.screencastFrame") return
    const { data, metadata, sessionId } = message.params
    const file = `f${String(frames.length).padStart(6, "0")}.jpg`
    try {
      writeFileSync(join(framesDir, file), Buffer.from(data, "base64"))
      frames.push({ t: metadata.timestamp, file })
    } catch {
      dropped++
    }
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {})
  })
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 95,
    maxWidth: VIEW.width * VIEW.scale,
    maxHeight: VIEW.height * VIEW.scale,
    everyNthFrame: 1,
  })

  const director = new Director(cdp, log)
  // Belt and braces for the tab going hidden (see main): brought back to
  // the front within a second, before more than a few frames are lost.
  let lastCount = 0
  const heartbeat = setInterval(() => {
    if (process.env.DEMO_VERBOSE) log(`  heartbeat: ${frames.length} frames`)
    if (frames.length === lastCount) {
      cdp.send("Target.activateTarget", { targetId }, true).catch(() => {})
    }
    lastCount = frames.length
  }, 1000)
  heartbeat.unref()
  // the cursor starts off the Play button's side of the window
  await director.glide(VIEW.width * 0.55, VIEW.height * 0.45, 10)
  const started = Date.now()
  let skipping = options.from !== null
  for (const scene of SCENES) {
    if (skipping && scene.name !== "play") {
      if (scene.name !== options.from) continue
      skipping = false
    }
    const at = ((Date.now() - started) / 1000).toFixed(1)
    log(`scene ${scene.name} at ${at}s`)
    await scene.run(director)
    if (options.until === scene.name) break
  }
  const audioEnd = Date.now()
  clearInterval(heartbeat)

  await cdp.send("Page.stopScreencast")
  const audio: string = await evaluate(cdp, "window.__demoStopAudio()")
  writeFileSync(join(work, "audio.webm"), Buffer.from(audio, "base64"))
  if (frames.length === 0) fail("the screencast sent no frames")
  const seconds = frames[frames.length - 1].t - frames[0].t
  log(
    `${frames.length} frames over ${seconds.toFixed(1)}s (${(frames.length / seconds).toFixed(1)} fps), ${dropped} dropped; audio ${((audioEnd - audioStart) / 1000).toFixed(1)}s`,
  )
  for (const error of errors) log(`console error: ${error}`)

  const meta: Meta = {
    audioStart,
    audioEnd,
    playPressedAt: director.firstPressAt ?? audioStart,
    frames,
  }
  writeFileSync(join(work, "meta.json"), JSON.stringify(meta))
  return meta
}

type Meta = {
  audioStart: number
  audioEnd: number
  playPressedAt: number
  frames: Frame[]
}

// === TIMELINE ===

// The recorder's clock runs ahead of its samples: the Opus stream starts
// about 0.8 s after `onstart`, so a list laid out from `audioStart` alone
// shows the Play click that long before the first note. The lag is
// measured per take instead of assumed: ffmpeg finds where the audio stops
// being silent, and that is pinned to the Play press (the first note
// follows it within a few ms).
const measureAudioLag = (options: Options, work: string, meta: Meta) => {
  const result = spawnSync(
    options.ffmpeg,
    [
      "-hide_banner",
      "-i",
      join(work, "audio.webm"),
      "-af",
      "silencedetect=n=-45dB:d=0.3",
      "-vn",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  )
  const onset = /silence_end: ([\d.]+)/.exec(result.stderr ?? "")
  if (onset === null) return 0
  const pressed = (meta.playPressedAt - meta.audioStart) / 1000
  const lag = Number(onset[1]) - pressed
  // outside this, the onset found was not the first note (a stray sound,
  // or Play pressed late), and no shift is better than a wrong one
  return lag > 0 && lag < 2 ? lag : 0
}

// The concat list: every frame shown until the next, from the audio's
// (lag-corrected) start. The first frame is held from zero if it came
// after the audio began, so the two stay in step.
const writeConcatList = (work: string, meta: Meta, lag: number) => {
  const { frames, audioStart, audioEnd } = meta
  const zero = audioStart / 1000 + lag
  let list = ""
  if (frames[0].t > zero)
    list += `file 'frames/${frames[0].file}'\nduration ${(frames[0].t - zero).toFixed(4)}\n`
  for (let i = 0; i < frames.length; i++) {
    const next = i + 1 < frames.length ? frames[i + 1].t : audioEnd / 1000 + lag
    const duration = Math.max(0.001, next - frames[i].t)
    list += `file 'frames/${frames[i].file}'\nduration ${duration.toFixed(4)}\n`
  }
  // concat wants the last file named once more to honour its duration
  list += `file 'frames/${frames[frames.length - 1].file}'\n`
  writeFileSync(join(work, "frames.txt"), list)
  return (audioEnd - audioStart) / 1000
}

// === MUX ===

const mux = (options: Options, work: string, seconds: number) => {
  mkdirSync(dirname(options.out), { recursive: true })
  const fadeAt = Math.max(0, seconds - 1.6).toFixed(2)
  const result = spawnSync(
    options.ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      join(work, "frames.txt"),
      "-i",
      join(work, "audio.webm"),
      "-map",
      "0:v",
      "-map",
      "1:a",
      // the overlay fades to black; the music follows it out
      "-af",
      `afade=t=out:st=${fadeAt}:d=1.6,loudnorm=I=-14:TP=-1.5:LRA=11`,
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "17",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "30",
      "-fps_mode",
      "cfr",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      "-shortest",
      options.out,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  )
  if (result.error)
    fail(`couldn't run ffmpeg (${options.ffmpeg}): ${result.error.message}`)
  if (result.status !== 0) fail(`ffmpeg failed:\n${result.stderr}`)
}

// === MAIN ===

const main = async () => {
  const options = parse(process.argv.slice(2))
  const children: ChildProcess[] = []
  const profile = mkdtempSync(join(tmpdir(), "midiseq-demo-"))
  const work = options.work ?? mkdtempSync(join(tmpdir(), "midiseq-demo-work-"))
  mkdirSync(work, { recursive: true })
  let cdp: Cdp | null = null
  try {
    if (options.remux) {
      if (options.work === null)
        usage("--remux wants --work <dir> from an earlier run")
      const meta = JSON.parse(
        readFileSync(join(work, "meta.json"), "utf8"),
      ) as Meta
      const lag = measureAudioLag(options, work, meta)
      process.stderr.write(`audio lag ${lag.toFixed(3)}s\n`)
      mux(options, work, writeConcatList(work, meta, lag))
      process.stdout.write(`${options.out}\n`)
      return 0
    }
    const edge = findEdge(options.edge)
    const url = options.url ?? (await startDevServer(children))
    cdp = await Cdp.open(await launchEdge(edge, profile, children))
    const { targetId } = await cdp.send(
      "Target.createTarget",
      { url: "about:blank" },
      true,
    )
    const { sessionId } = await cdp.send(
      "Target.attachToTarget",
      { targetId, flatten: true },
      true,
    )
    cdp.sessionId = sessionId
    // Edge opens a page of its own a few seconds after a fresh profile
    // starts, which puts ours in the background: hidden, no paints, no
    // screencast frames, rAF stopped. Any other page target is closed as
    // it appears and ours brought back to the front.
    cdp.on((message) => {
      if (message.method !== "Target.targetCreated") return
      const info = message.params.targetInfo
      if (info.type !== "page" || info.targetId === targetId) return
      process.stderr.write(`closing Edge's own page: ${info.url}\n`)
      cdp
        ?.send("Target.closeTarget", { targetId: info.targetId }, true)
        .then(() => cdp?.send("Target.activateTarget", { targetId }, true))
        .catch(() => {})
    })
    await cdp.send("Target.setDiscoverTargets", { discover: true }, true)
    const meta = await record(options, cdp, url, work, targetId)
    await cdp.send("Browser.close", {}, true).catch(() => {})
    const lag = measureAudioLag(options, work, meta)
    process.stderr.write(`audio lag ${lag.toFixed(3)}s\n`)
    mux(options, work, writeConcatList(work, meta, lag))
    process.stdout.write(`${options.out}\n`)
    return 0
  } catch (error) {
    process.stderr.write(
      `demo-video: ${error instanceof Error ? error.message : String(error)}\n`,
    )
    return 3
  } finally {
    await cdp?.send("Browser.close", {}, true).catch(() => {})
    cdp?.close()
    for (const child of children) killTree(child)
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
    if (options.work === null)
      rmSync(work, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      })
  }
}

process.exit(await main())
