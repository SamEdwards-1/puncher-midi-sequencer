import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { cpus, release, tmpdir, totalmem } from "node:os"
import { join, resolve, sep } from "node:path"

if (!process.env.COLD_BENCH_OUT)
  throw Error("Set COLD_BENCH_OUT to the prepared scratch directory")
const scripts = resolve(
    import.meta.dirname,
    "../../../../../app/src/services/batchBench",
  ),
  scratch = resolve(process.env.COLD_BENCH_OUT),
  build = resolve(scratch, "build"),
  source = JSON.parse(readFileSync(resolve(scratch, "source.json")))
const smoke = process.argv.includes("--smoke"),
  pairs = smoke
    ? 1
    : Number(process.argv[process.argv.indexOf("--pairs") + 1] ?? 5) || 5
const output = resolve(
  scratch,
  `${smoke ? "smoke" : "paired"}-${Date.now()}.json`,
)
const result = {
  schema: "cold343-attribution-v1",
  scope:
    "Matched main-thread writer override with identical candidate workers; exploratory admission evidence, not a full-runtime comparison or final343 gates",
  source,
  comparisonQualification:
    "Main-thread values.ts control override only. Identical candidate worker bundles are held constant in both variants. Synchronous main encoder/admission comparison is matched; total times are inclusive diagnostics, not full-runtime baseline/candidate performance.",
  plan: {
    pairs,
    fixtures: [2, 256],
    variants: ["baseline", "candidate"],
    backend: "typescript default (shared encoder)",
    coldOwnersPerPage: 3,
    diagnosticWarmups: 2,
    diagnosticSamples: 5,
    profileEncodeJobs: 60,
    profileSamplingMicroseconds: 100,
    notes:
      "Five independent pages per variant/fixture; both variants uninstrumented for timing; repeated diagnostics correlated; CPU profile collected separately after timings; no final performance gates",
  },
  capturedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    cpu: cpus()[0].model,
    logicalCPUs: cpus().length,
    totalMemory: totalmem(),
    osRelease: release(),
    viewport: [1440, 900, 1],
    flags:
      "headless Edge; focus emulation; background throttling disabled; static productionUI; synthetic MIDI output; noCPU/network throttle; freshisolatedprofile; samebrowserprocess acrosscases; explicit peerquietACKs; unrelatedchat contention notobservable",
  },
  probeSHA256: createHash("sha256")
    .update(readFileSync(resolve(import.meta.dirname, "probe.mjs")))
    .digest("hex"),
  phaseSHA256: createHash("sha256")
    .update(readFileSync(resolve(scripts, "phase.worker.mjs")))
    .digest("hex"),
  cases: [],
  errors: [],
}
const save = () => writeFileSync(output, JSON.stringify(result, null, 2)),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const server = createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    )
    if (pathname === "/favicon.ico") {
      res.writeHead(204)
      res.end()
      return
    }
    const path = resolve(
      build,
      "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname),
    )
    if (!path.startsWith(build + sep)) throw Error("path")
    res.setHeader(
      "Content-Type",
      {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        wasm: "application/wasm",
        svg: "image/svg+xml",
        woff2: "font/woff2",
      }[path.split(".").at(-1)] ?? "application/octet-stream",
    )
    res.end(readFileSync(path))
  } catch {
    res.writeHead(404)
    res.end()
  }
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const origin = `http://127.0.0.1:${server.address().port}`
const profile = mkdtempSync(join(tmpdir(), "midiseq-cold343-")),
  child = spawn(
    process.env.COLD_BENCH_BROWSER ??
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless=new",
      "--disable-extensions",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--autoplay-policy=no-user-gesture-required",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  )
let socket,
  sessionId,
  id = 0
const pending = new Map()
const send = (method, params = {}, browserLevel = false) =>
  new Promise((resolve, reject) => {
    const n = ++id,
      timer = setTimeout(() => {
        pending.delete(n)
        reject(Error("CDPdeadline " + method))
      }, 45000)
    pending.set(n, { resolve, reject, timer })
    socket.send(
      JSON.stringify({
        id: n,
        method,
        params,
        sessionId: browserLevel ? undefined : sessionId,
      }),
    )
  })
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description ?? r.exceptionDetails.text,
    )
  return r.result.value
}
const fakeMidi = `localStorage.clear();localStorage.setItem('midiseq.midiOutputs',JSON.stringify({all:['benchmark out'],voices:[null,null,null,null]}));const port={id:'bench-out',name:'benchmark out',type:'output',manufacturer:'',version:'',state:'connected',connection:'open',send(){},clear(){},open(){return Promise.resolve(this)},close(){return Promise.resolve(this)},addEventListener(){},removeEventListener(){}};const access={inputs:new Map(),outputs:new Map([[port.id,port]]),sysexEnabled:false,addEventListener(){},removeEventListener(){}};Object.defineProperty(Navigator.prototype,'requestMIDIAccess',{configurable:true,value:()=>Promise.resolve(access)});const query=navigator.permissions.query.bind(navigator.permissions);navigator.permissions.query=d=>d?.name==='midi'?Promise.resolve({state:'granted',onchange:null}):query(d);`
async function runCase(pair, variant, backend, points) {
  const identity = `${pair}-${variant}-${backend}-${points}-${Date.now()}`
  await send("Page.navigate", {
    url: `${origin}/${variant}-${backend}/edit/?case=${identity}`,
  })
  await send("Page.bringToFront")
  let ready = false
  for (let i = 0; i < 200; i++) {
    const info = await evaluate("window.__batchInfo")
    if (
      info?.production &&
      info.backend === backend &&
      info.variant === variant &&
      info.case === identity &&
      (await evaluate("window.__batchReady?.()"))
    ) {
      ready = true
      break
    }
    await sleep(50)
  }
  if (!ready) throw Error("Production hook/preview readiness failure")
  await sleep(250)
  if ((await evaluate("document.visibilityState")) !== "visible")
    throw Error("Hidden beforecapture")
  const app = await evaluate(`window.__cold343(${points})`)
  if (app.visibility !== "visible") throw Error("Hidden after capture")
  result.cases.push({ pair, variant, backend, points, ...app })
  save()
  console.log(`${pair} ${variant} ${points} complete`)
  if (pair === 5 && variant === "candidate" && points === 256) {
    await send("Profiler.enable")
    await send("Profiler.setSamplingInterval", { interval: 100 })
    await send("Profiler.start")
    await evaluate("window.__coldCPU()")
    const { profile } = await send("Profiler.stop")
    writeFileSync(
      resolve(scratch, "candidate.cpuprofile"),
      JSON.stringify(profile),
    )
    await send("Profiler.disable")
  }
}
try {
  for (
    let n = 0;
    n < 200 && !existsSync(join(profile, "DevToolsActivePort"));
    n++
  )
    await sleep(100)
  const [port, path] = readFileSync(join(profile, "DevToolsActivePort"), "utf8")
    .trim()
    .split(/\r?\n/)
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  await new Promise((r, j) => {
    socket.onopen = r
    socket.onerror = j
  })
  socket.onmessage = (event) => {
    const m = JSON.parse(event.data)
    if (m.id) {
      const p = pending.get(m.id)
      if (!p) return
      clearTimeout(p.timer)
      pending.delete(m.id)
      m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result)
    } else if (m.method === "Fetch.requestPaused")
      void send("Fetch.failRequest", {
        requestId: m.params.requestId,
        errorReason: "BlockedByClient",
      }).catch(() => {})
    else if (
      m.method === "Runtime.consoleAPICalled" &&
      m.params.type === "error"
    ) {
      result.errors.push({
        console: m.params.args.map((a) => a.description ?? a.value),
      })
      save()
    } else if (m.method === "Runtime.exceptionThrown") {
      const error = m.params.exceptionDetails
      if (!error.url?.startsWith("chrome-extension:")) {
        result.errors.push(error)
        save()
      }
    }
  }
  socket.onclose = () => {
    for (const p of pending.values()) {
      clearTimeout(p.timer)
      p.reject(Error("Browserclosed"))
    }
    pending.clear()
  }
  result.environment.browser = await send("Browser.getVersion", {}, true)
  const target = await send(
    "Target.createTarget",
    { url: "about:blank", background: true },
    true,
  )
  ;({ sessionId } = await send(
    "Target.attachToTarget",
    { targetId: target.targetId, flatten: true },
    true,
  ))
  await send("Runtime.enable")
  await send("Page.enable")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send("Emulation.setFocusEmulationEnabled", { enabled: true })
  await send("Fetch.enable", { patterns: [{ urlPattern: "https://*" }] })
  await send("Page.addScriptToEvaluateOnNewDocument", { source: fakeMidi })
  for (let pair = 1; pair <= pairs; pair++)
    for (const backend of pair % 2 ? ["typescript"] : ["typescript"])
      for (const points of [2, 256])
        for (const variant of pair % 2
          ? ["baseline", "candidate"]
          : ["candidate", "baseline"])
          await runCase(pair, variant, backend, points)
  if (result.errors.length) throw Error("Pageexceptionscaptured")
  save()
  console.log("OUTPUT=" + output)
} catch (error) {
  result.errors.push(String(error?.stack ?? error))
  save()
  console.log("FAILED_OUTPUT=" + output)
  throw error
} finally {
  socket?.close()
  child.kill()
  server.close()
}
