// Takes one screenshot of the app in headless Microsoft Edge, for checking a
// change by eye without the desktop Browser pane: `pnpm verify:shot --help`.
//
// What it does, in order: starts the app's Vite dev server on a free port
// (or uses --url), launches Edge headless with its own throwaway profile,
// fakes Web MIDI (two ports, permission granted) so the app runs without a
// device, loads the app, waits for `window.midiseq` (the RootStore handle
// index.tsx puts on window in dev builds only), runs the actions in the order
// given, writes a PNG, and exits non-zero if the page logged any error.
//
// Why raw CDP and not playwright-core: no new dependency. Node >= 22 has a
// global WebSocket, and the few Chrome DevTools Protocol calls used here are
// stable (https://chromedevtools.github.io/devtools-protocol/). Why Node
// spawns Edge rather than `msedge --screenshot`: that one-shot mode writes
// nothing when launched from Git Bash; a CDP session works from Git Bash and
// PowerShell alike.
//
// Exit codes: 0 shot written, clean console; 1 shot written but the page
// logged errors; 2 bad arguments; 3 setup failed (no Edge, server or app
// never came up, an action's target not found).
//
// One file, no local imports: Node runs it with type stripping, which needs
// explicit .ts import paths the app's tsconfig doesn't allow.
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

const HELP = `pnpm verify:shot [options] [actions]

Screenshots the app in headless Edge. Actions run in the order given.

Options
  --url <url>            use a running app (dev build: needs window.midiseq)
                         instead of starting a dev server
  --out <png>            where to write the shot (default: <tmp>/midiseq-shot.png)
  --width <px>           viewport width (default 1440; under 768 is the phone layout)
  --height <px>          viewport height (default 900)
  --dpr <n>              device scale factor (default 1; 2 for crisp crops)
  --clip <selector>      capture one visible element instead of the viewport
  --theme light|dark     prefers-color-scheme (default dark)
  --wait <ms>            settle time before the shot (default 600)
  --allow-error <regex>  a console error matching this doesn't fail the run (repeatable)
  --edge <path>          msedge executable (default: env MIDISEQ_EDGE, then the usual places)

Actions (repeatable, in order)
  --open-voice <n>       open voice n (1-based) by its lane name, if not open
  --click <target>       mouse-click a target
  --hover <target>       move the mouse over a target
  --eval <js>            evaluate js in the page (awaited); prints the JSON result

A target is a CSS selector, or text=<label>: the first visible button, link,
tab, option or [role] element whose aria-label or text is exactly <label>,
or "<css> text=<label>" to look only among elements matching <css>.

Examples
  pnpm verify:shot --open-voice 1 --click "text=Presets" --out shots/presets.png
  pnpm verify:shot --width 390 --height 844 --dpr 2 --open-voice 2
  pnpm verify:shot --theme light --eval "midiseq.sequencerStore.patch.voices.length"
`

// === ARGUMENTS ===

type Action = { kind: "open-voice" | "click" | "hover" | "eval"; value: string }
type Options = {
  url: string | null
  out: string
  width: number
  height: number
  dpr: number
  clip: string | null
  theme: "light" | "dark"
  wait: number
  allow: RegExp[]
  edge: string | null
  actions: Action[]
}

const usage = (message: string): never => {
  process.stderr.write(`verify-shot: ${message}\n\n${HELP}`)
  process.exit(2)
}

const number = (flag: string, value: string): number => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0)
    usage(`${flag} wants a positive number`)
  return parsed
}

// Hand-rolled rather than util.parseArgs, which loses the order between
// different flags, and the actions' order is the point.
const parse = (argv: string[]): Options => {
  const options: Options = {
    url: null,
    out: join(tmpdir(), "midiseq-shot.png"),
    width: 1440,
    height: 900,
    dpr: 1,
    clip: null,
    theme: "dark",
    wait: 600,
    allow: [],
    edge: process.env.MIDISEQ_EDGE ?? null,
    actions: [],
  }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === "--help" || flag === "-h") {
      process.stdout.write(HELP)
      process.exit(0)
    }
    // pnpm forwards a literal "--" when one is typed before the flags
    if (flag === "--") continue
    const value = argv[++i]
    if (value === undefined) usage(`${flag} wants a value`)
    switch (flag) {
      case "--url":
        options.url = value
        break
      case "--out":
        options.out = resolve(value)
        break
      case "--width":
        options.width = number(flag, value)
        break
      case "--height":
        options.height = number(flag, value)
        break
      case "--dpr":
        options.dpr = number(flag, value)
        break
      case "--clip":
        options.clip = value
        break
      case "--wait":
        options.wait = number(flag, value)
        break
      case "--theme":
        if (value !== "light" && value !== "dark")
          usage("--theme is light or dark")
        options.theme = value as "light" | "dark"
        break
      case "--allow-error":
        options.allow.push(new RegExp(value))
        break
      case "--edge":
        options.edge = value
        break
      case "--open-voice":
        if (!/^[1-9]\d*$/.test(value))
          usage("--open-voice wants a voice number from 1")
        options.actions.push({ kind: "open-voice", value })
        break
      case "--click":
      case "--hover":
      case "--eval":
        options.actions.push({ kind: flag.slice(2) as Action["kind"], value })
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

const fail = (message: string): never => {
  throw new SetupError(message)
}
class SetupError extends Error {}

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

// The dev server, as `pnpm --dir app dev` runs it but on a port of our own:
// --strictPort so Vite fails rather than drifting to a port we don't know.
const startDevServer = async (children: ChildProcess[]) => {
  // The dev command also builds the numerical engine. This direct Vite helper
  // needs the same generated worker asset in a fresh checkout.
  const wasmBuild = spawnSync(
    process.execPath,
    [join(APP_DIR, "..", "scripts", "build-engine-wasm.mjs")],
    { stdio: "inherit" },
  )
  if (wasmBuild.status !== 0) fail("Rust/WASM engine build failed")
  // the app's predev: the built-in synth's SoundFont, a no-op once present
  spawnSync(
    process.execPath,
    [join(APP_DIR, "..", "scripts", "fetch-soundfont.mjs")],
    {
      // its progress to our stderr: stdout carries only the shot's path and --eval results
      stdio: ["ignore", 2, 2],
    },
  )
  const port = await freePort()
  const vite = join(APP_DIR, "node_modules", "vite", "bin", "vite.js")
  if (!existsSync(vite))
    fail(`${vite} is missing: run pnpm install in this checkout`)
  const child = spawn(
    process.execPath,
    [vite, "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
    {
      cwd: APP_DIR,
      stdio: ["ignore", "ignore", "pipe"],
    },
  )
  children.push(child)
  // Kept, not shown: Vite echoes the page's console errors here, which the
  // run reports itself. Shown only if the server never comes up.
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
    fail(`no Edge found; pass --edge or set MIDISEQ_EDGE`)
  )
}

// Edge with a throwaway profile, so nothing is shared with the user's Edge or
// with another run. --remote-debugging-port=0 picks a free port and writes it
// to <profile>/DevToolsActivePort.
const launchEdge = async (
  path: string,
  profile: string,
  children: ChildProcess[],
) => {
  const child = spawn(
    path,
    [
      "--headless=new",
      // Software compositing avoids tiled/corrupted dialog captures on Windows.
      "--disable-gpu",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--mute-audio",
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
      // not written yet, or Edge still holds it open (EBUSY on Windows)
    }
    await sleep(100)
  }
  return fail("Edge never opened its DevTools port")
}

// === CDP ===

// biome-ignore lint/suspicious/noExplicitAny: CDP payloads are untyped JSON; typing the few fields read here isn't worth a protocol typings dependency
type Wire = any
type Message = {
  id?: number
  method?: string
  params?: Wire
  result?: Wire
  error?: { message: string }
  sessionId?: string
}

// One browser-level socket; page commands go through a flattened session.
class Cdp {
  private next = 1
  private pending = new Map<
    number,
    { done: (r: Wire) => void; reject: (e: Error) => void }
  >()
  private listeners: ((m: Message) => void)[] = []
  sessionId: string | undefined
  private socket: WebSocket
  // no parameter property: Node's strip-only TypeScript rejects them
  private constructor(socket: WebSocket) {
    this.socket = socket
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
    return new Promise<Wire>((done, reject) =>
      this.pending.set(id, { done, reject }),
    )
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
      `--eval threw: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
    )
  }
  return result.value
}

// === PAGE ===

// Runs in the page before the app's scripts, on every load. Plain JS in a
// string because it is sent over CDP as source. Two fake MIDI
// ports with permission granted, so the app starts as on a set-up machine,
// and settings seeded that route the voices to the fake output (no
// "Nothing is routed" toast). File System Access pickers are hidden so file
// actions fall back to <input type=file>, as in tests.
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
  if (localStorage.getItem("verifyShot.seeded") === null) {
    localStorage.setItem("midiseq.midiOutputs", JSON.stringify({ all: ["midiseq out"], voices: [null, null, null, null] }))
    localStorage.setItem("midiseq.midiInput", JSON.stringify(["MIDI Keyboard"]))
    // the app defaults to dark whatever the system says; "system" makes
    // --theme (emulated prefers-color-scheme) pick it
    localStorage.setItem("midiseq.theme", JSON.stringify({ mode: "system", dark: "dark", light: "light" }))
    localStorage.setItem("verifyShot.seeded", "1")
  }
})()`

// Finds a target and returns the centre of its box in CSS pixels, scrolled
// into view; null when nothing visible matches.
const locate = (target: string) => `(() => {
  const target = ${JSON.stringify(target)}
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  let el = null
  const at = target.startsWith("text=") ? 0 : target.indexOf(" text=")
  if (at !== -1) {
    const scope = at === 0 ? "button, a, [role], summary, label, input[type=button]" : target.slice(0, at)
    const label = target.slice(at === 0 ? 5 : at + 6)
    const all = document.querySelectorAll(scope)
    el = [...all].find((e) => visible(e) &&
      ((e.getAttribute("aria-label") ?? "").trim() === label || (e.textContent ?? "").trim() === label)) ?? null
  } else {
    el = [...document.querySelectorAll(target)].find(visible) ?? null
  }
  if (el === null) return null
  el.scrollIntoView({ block: "center", inline: "center" })
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, expanded: el.getAttribute("aria-expanded") }
})()`

// Waits up to 10s for the target, as a panel opened by the last action may
// still be mounting.
const pointAt = async (cdp: Cdp, target: string) => {
  const until = Date.now() + 10_000
  for (;;) {
    const point = await evaluate(cdp, locate(target))
    if (point !== null)
      return point as { x: number; y: number; expanded: string | null }
    if (Date.now() > until) return fail(`nothing visible matches ${target}`)
    await sleep(200)
  }
}

const mouse = async (cdp: Cdp, x: number, y: number, click: boolean) => {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
  if (!click) return
  const press = { x, y, button: "left", buttons: 1, clickCount: 1 }
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...press })
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...press,
    buttons: 0,
  })
}

const run = async (options: Options, cdp: Cdp, url: string) => {
  const errors: string[] = []
  cdp.on((message) => {
    const { method, params } = message
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      errors.push(
        params.args.map((a: Wire) => a.value ?? a.description ?? "").join(" "),
      )
    } else if (method === "Runtime.exceptionThrown") {
      errors.push(
        params.exceptionDetails.exception?.description ??
          params.exceptionDetails.text,
      )
    } else if (method === "Log.entryAdded" && params.entry.level === "error") {
      errors.push(
        `${params.entry.text}${params.entry.url ? ` (${params.entry.url})` : ""}`,
      )
    }
  })

  await cdp.send("Page.enable")
  await cdp.send("Runtime.enable")
  await cdp.send("Log.enable")
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: options.width,
    height: options.height,
    deviceScaleFactor: options.dpr,
    mobile: options.width < 768,
  })
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: options.theme },
      // no half-finished transitions in the shot
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  })
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: INIT_SCRIPT,
  })
  await cdp.send("Page.navigate", { url })

  // ready: the dev-only store handle exists and React has rendered
  const until = Date.now() + 30_000
  while (
    !(await evaluate(
      cdp,
      `typeof window.midiseq === "object" && (document.querySelector("#root")?.childElementCount ?? 0) > 0`,
    ).catch(() => false))
  ) {
    if (Date.now() > until)
      fail(
        `the app at ${url} never got ready (is it a dev build? window.midiseq is dev-only)`,
      )
    await sleep(200)
  }
  await sleep(500)

  const shoot = async () => {
    const clip =
      options.clip === null
        ? undefined
        : await evaluate(
            cdp,
            `(() => {
      const el = document.querySelector(${JSON.stringify(options.clip)})
      if (!el) throw new Error("Screenshot clip target not found")
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) throw new Error("Screenshot clip target is hidden")
      return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, scale: 1 }
    })()`,
          )
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      clip,
      captureBeyondViewport: false,
    })
    mkdirSync(dirname(options.out), { recursive: true })
    writeFileSync(options.out, Buffer.from(data, "base64"))
    process.stdout.write(`${options.out}\n`)
  }
  try {
    for (const action of options.actions) {
      if (action.kind === "open-voice") {
        // a lane's head is named "1 Violin, select voice": its number and
        // instrument as shown, then what it does
        const lane = `[aria-label^="${action.value} "][aria-label$=", select voice"]`
        // The phone layout keeps the voice lanes on its Step tab, behind
        // Grid. English labels: headless Edge runs the app in en-US.
        if ((await evaluate(cdp, locate(lane))) === null) {
          const step = await evaluate(cdp, locate('[role="tab"] text=Step'))
          if (step !== null) await mouse(cdp, step.x, step.y, true)
        }
        const point = await pointAt(cdp, lane)
        if (point.expanded !== "true") await mouse(cdp, point.x, point.y, true)
      } else if (action.kind === "eval") {
        process.stdout.write(
          `${JSON.stringify(await evaluate(cdp, action.value))}\n`,
        )
      } else {
        const point = await pointAt(cdp, action.value)
        await mouse(cdp, point.x, point.y, action.kind === "click")
      }
      await sleep(250)
    }
  } catch (error) {
    // the page as the failing action found it, to see why
    await shoot()
    throw error
  }
  await sleep(options.wait)
  await shoot()

  const kept = errors.filter(
    (error) => !options.allow.some((allow) => allow.test(error)),
  )
  for (const error of kept) process.stderr.write(`console error: ${error}\n`)
  return kept.length === 0 ? 0 : 1
}

// === MAIN ===

const main = async () => {
  const options = parse(process.argv.slice(2))
  const children: ChildProcess[] = []
  const profile = mkdtempSync(join(tmpdir(), "midiseq-shot-"))
  let cdp: Cdp | null = null
  try {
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
    return await run(options, cdp, url)
  } catch (error) {
    process.stderr.write(
      `verify-shot: ${error instanceof Error ? error.message : String(error)}\n`,
    )
    return 3
  } finally {
    await cdp?.send("Browser.close", {}, true).catch(() => {})
    cdp?.close()
    for (const child of children) killTree(child)
    // Edge lets go of its profile a moment after closing
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
  }
}

process.exit(await main())
