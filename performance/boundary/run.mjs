import { spawn, execFileSync } from "node:child_process"
import { createServer } from "node:http"
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
} from "node:fs"
import { tmpdir, cpus, platform, release, totalmem } from "node:os"
import { join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
const repo = fileURLToPath(new URL("../../", import.meta.url))
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? fallback : process.argv[i + 1]
}
const build = arg("--build"),
  out = arg("--out")
if (!build || !out)
  throw new Error(
    "Usage: node performance/boundary/run.mjs --build <scratch-build> --out <scratch-results.json> [--workers 5] [--engine-only|--live-only] [--browser <executable>]",
  )
const appMode = process.argv.includes("--app-stress")
const pairs = Number(arg("--workers", 5))
if (!Number.isInteger(pairs) || pairs < 1)
  throw new Error("--workers must be a positive integer")
const browser = [
  arg("--browser"),
  process.env.BROWSER_BIN,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p))
if (!browser)
  throw new Error("Set BROWSER_BIN or --browser to Chromium/Edge/Chrome")
const profile = mkdtempSync(join(tmpdir(), "midiseq-boundary-"))
const buildRoot = resolve(build)
const server = createServer((req, res) => {
  try {
    if (req.url === "/favicon.ico") {
      res.writeHead(204)
      res.end()
      return
    }
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    )
    const path = resolve(
      buildRoot,
      `.${pathname.endsWith("/") ? pathname + "index.html" : pathname}`,
    )
    if (!path.startsWith(buildRoot + sep)) {
      res.writeHead(403)
      res.end()
      return
    }
    const bytes = readFileSync(path)
    res.setHeader(
      "Content-Type",
      path.endsWith(".html")
        ? "text/html"
        : path.endsWith(".wasm")
          ? "application/wasm"
          : path.endsWith(".js")
            ? "text/javascript"
            : path.endsWith(".css")
              ? "text/css"
              : path.endsWith(".svg")
                ? "image/svg+xml"
                : path.endsWith(".woff2")
                  ? "font/woff2"
                  : "application/octet-stream",
    )
    res.end(bytes)
  } catch (error) {
    console.error("Resource error", req.url, String(error))
    res.writeHead(404)
    res.end()
  }
})
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const child = spawn(
  browser,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "about:blank",
  ],
  { stdio: "ignore", windowsHide: true },
)
let socket,
  sessionId,
  id = 0
const pending = new Map(),
  errors = []
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = {
  schema: 1,
  capturedAt: new Date().toISOString(),
  revision: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repo,
    encoding: "utf8",
  }).trim(),
  dirty: execFileSync("git", ["status", "--short"], {
    cwd: repo,
    encoding: "utf8",
  })
    .trim()
    .split("\n"),
  environment: {
    platform: platform(),
    osRelease: release(),
    cpu: cpus()[0]?.model,
    logicalCPUs: cpus().length,
    totalMemoryBytes: totalmem(),
    node: process.version,
    browser,
    flags:
      "headless; fresh process/profile; no CPU/network throttling; background throttling disabled; live phase active-page focus emulation",
  },
  independentWorkerPairs: pairs,
  engine: [],
  live: [],
  appStress: [],
  errors,
}
const save = () => {
  mkdirSync(resolve(out, ".."), { recursive: true })
  writeFileSync(out, JSON.stringify(results, null, 2) + "\n")
}
function send(method, params = {}, browserLevel = false) {
  const next = ++id
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(next)
      reject(new Error(`CDP deadline: ${method}`))
    }, 180000)
    pending.set(next, { resolve, reject, timeout })
    socket.send(
      JSON.stringify({
        id: next,
        method,
        params,
        sessionId: browserLevel ? undefined : sessionId,
      }),
    )
  })
}
async function evaluate(expression) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails)
    throw new Error(
      exceptionDetails.exception?.description ?? exceptionDetails.text,
    )
  return result.value
}
async function navigate(mode) {
  await send("Page.navigate", { url: `${origin}/${mode}/` })
  for (let tries = 0; tries < 200; tries++) {
    const info = await evaluate("window.boundaryBenchmark?.info")
    if (info?.backend === mode) {
      if (!info.production) throw new Error("Refusing development measurements")
      results.info = info
      return info
    }
    await sleep(50)
  }
  throw new Error(`Harness failed to load ${mode}`)
}
try {
  let endpoint
  for (let tries = 0; tries < 200; tries++) {
    try {
      const [port, path] = readFileSync(
        join(profile, "DevToolsActivePort"),
        "utf8",
      )
        .trim()
        .split("\n")
      endpoint = `ws://127.0.0.1:${port}${path}`
      break
    } catch {
      await sleep(100)
    }
  }
  if (!endpoint) throw new Error("Browser startup deadline")
  socket = new WebSocket(endpoint)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data))
    if (message.id) {
      const job = pending.get(message.id)
      if (job) {
        pending.delete(message.id)
        clearTimeout(job.timeout)
        message.error
          ? job.reject(new Error(message.error.message))
          : job.resolve(message.result)
      }
    } else if (message.method === "Fetch.requestPaused")
      void send("Fetch.failRequest", {
        requestId: message.params.requestId,
        errorReason: "BlockedByClient",
      }).catch(() => {})
    else if (message.method === "Runtime.exceptionThrown")
      errors.push(message.params)
  }
  const { targetId } = await send(
    "Target.createTarget",
    { url: "about:blank", background: true },
    true,
  )
  ;({ sessionId } = await send(
    "Target.attachToTarget",
    { targetId, flatten: true },
    true,
  ))
  await send("Runtime.enable")
  await send("Page.enable")
  results.environment.browserVersion = await send(
    "Browser.getVersion",
    {},
    true,
  )
  if (appMode) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await send("Emulation.setFocusEmulationEnabled", { enabled: true })
    await send("Page.bringToFront")
    await send("Fetch.enable", {
      patterns: [{ urlPattern: "https://*", requestStage: "Request" }],
    })
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
      localStorage.clear(); localStorage.setItem("midiseq.midiOutputs",JSON.stringify({all:["benchmark out"],voices:[null,null,null,null]}));
      const port={id:"bench-out",name:"benchmark out",type:"output",manufacturer:"",version:"",state:"connected",connection:"open",send(){},clear(){},open(){return Promise.resolve(this)},close(){return Promise.resolve(this)},addEventListener(){},removeEventListener(){}};
      const access={inputs:new Map(),outputs:new Map([[port.id,port]]),sysexEnabled:false,addEventListener(){},removeEventListener(){}};
      Object.defineProperty(Navigator.prototype,"requestMIDIAccess",{configurable:true,value:()=>Promise.resolve(access)});
      const query=navigator.permissions.query.bind(navigator.permissions);navigator.permissions.query=d=>d?.name==="midi"?Promise.resolve({state:"granted",onchange:null}):query(d);
    })()`,
    })
    await send("Performance.enable")
    for (let pair = 0; pair < pairs; pair++)
      for (const points of arg("--points")
        ? [Number(arg("--points"))]
        : [2, 256])
        for (const mode of arg("--backend")
          ? [arg("--backend")]
          : pair % 2
            ? ["wasm", "typescript"]
            : ["typescript", "wasm"]) {
          const query = `?boundary=${pair}-${points}-${mode}`
          await send("Page.navigate", {
            url: `${origin}/app-${mode}/edit/${query}`,
          })
          let info
          for (let tries = 0; tries < 400; tries++) {
            info = await evaluate(
              `location.search === ${JSON.stringify(query)} && window.boundaryAppStress?.info && document.querySelector('#root')?.childElementCount ? boundaryAppStress.info : null`,
            )
            if (info?.backend === mode) break
            await sleep(50)
          }
          if (!info?.production || info.backend !== mode)
            throw new Error("Production app stress failed to load")
          const appEdits = Number(arg("--app-edits", info.plan.edits)),
            appCadence = Number(arg("--app-cadence-ms", info.plan.cadenceMs))
          results.info = info
          results.appStressPlan = {
            ...info.plan,
            edits: appEdits,
            cadenceMs: appCadence,
          }
          const before = await send("Performance.getMetrics")
          const row = await evaluate(
            `boundaryAppStress.run(${points},${appEdits},${appCadence})`,
          )
          const after = await send("Performance.getMetrics")
          if (
            row.visibilityAtStart !== "visible" ||
            row.visibilityAtEnd !== "visible"
          )
            throw new Error("App stress target lost visible focus")
          const cdpWholeJob = Object.fromEntries(
            after.metrics
              .filter((metric) => /Duration|Count/.test(metric.name))
              .map((metric) => [
                metric.name,
                metric.value -
                  (before.metrics.find(
                    (previous) => previous.name === metric.name,
                  )?.value ?? 0),
              ]),
          )
          results.appStress.push({ pair, mode, ...row, cdpWholeJob })
          save()
          process.stdout.write(
            `app stress pair ${pair + 1}/${pairs} ${points} points ${mode}\n`,
          )
        }
  } else {
    const info = await navigate("typescript")
    results.phaseConditions = {
      engineVisibility: info.visibility,
      liveVisibility: "visible",
      liveFocusEmulation: true,
    }
    if (!process.argv.includes("--live-only"))
      for (let pair = 0; pair < pairs; pair++)
        for (const fixture of arg("--fixture")
          ? [arg("--fixture")]
          : info.fixtures)
          for (const task of info.tasks) {
            const rows = await evaluate(
              `boundaryBenchmark.runEngineCase(${pair},${JSON.stringify(fixture)},${JSON.stringify(task)})`,
            )
            results.engine.push(...rows)
            save()
            process.stdout.write(
              `engine pair ${pair + 1}/${pairs} ${fixture}/${task}\n`,
            )
          }
    if (!process.argv.includes("--engine-only")) {
      await send("Emulation.setFocusEmulationEnabled", { enabled: true })
      await send("Page.bringToFront")
    }
    if (!process.argv.includes("--engine-only"))
      for (let pair = 0; pair < pairs; pair++)
        for (const mode of pair % 2
          ? ["wasm", "typescript"]
          : ["typescript", "wasm"]) {
          await navigate(mode)
          for (const scenario of info.scenarios) {
            const row = await evaluate(
              `boundaryBenchmark.runLive(${JSON.stringify(scenario)})`,
            )
            if (
              row.visibilityAtStart !== "visible" ||
              row.visibilityAtEnd !== "visible"
            )
              throw new Error("Live target lost visible focus")
            results.live.push({ pair, mode, ...row })
            save()
            process.stdout.write(
              `live pair ${pair + 1}/${pairs} ${mode}/${scenario}\n`,
            )
          }
        }
  }
  results.finishedAt = new Date().toISOString()
  results.complete = true
  save()
  if (errors.length) throw new Error("Browser exceptions recorded")
} catch (error) {
  results.failure = String(error)
  save()
  throw error
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    try {
      await send("Browser.close", {}, true)
    } catch {
      /* browser may already have exited */
    }
    socket.close()
  }
  child.kill()
  await new Promise((resolve) => server.close(resolve))
  // Only the freshly created temporary profile is removed.
  try {
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    })
  } catch {
    /* Windows can retain a profile lock briefly */
  }
}
