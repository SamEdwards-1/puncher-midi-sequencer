import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const fail = (message) => {
  throw Error(message)
}
const median = (values) => {
  const a = values.slice().sort((a, b) => a - b)
  return a.length % 2
    ? a[a.length >> 1]
    : (a[a.length / 2 - 1] + a[a.length / 2]) / 2
}
const sum = (a, key) => a.reduce((n, x) => n + x[key], 0)
export function analyze(data) {
  if (data.schema !== "batch342-paired-v1" || data.errors.length)
    fail("Invalid schema or capture health")
  const pairs = data.plan.pairs
  if (!Number.isInteger(pairs) || pairs < 1 || data.cases.length !== pairs * 8)
    fail("Incomplete paired matrix")
  const seen = new Set(),
    main = [],
    phases = []
  for (const c of data.cases) {
    const key = [c.pair, c.variant, c.backend, c.points].join(":")
    if (
      seen.has(key) ||
      c.pair < 1 ||
      c.pair > pairs ||
      !["control", "candidate"].includes(c.variant) ||
      !["typescript", "wasm"].includes(c.backend) ||
      ![2, 256].includes(c.points) ||
      c.visibility !== "visible"
    )
      fail("Invalid matrix identity/visibility")
    seen.add(key)
    if (c.traffic.some((w) => w.errors.length)) fail("Worker health failure")
    const ref = data.cases.find(
      (x) =>
        x.pair === c.pair &&
        x.points === c.points &&
        x.variant === "control" &&
        x.backend === "typescript",
    )
    for (const [rows, tasks, refs, output] of [
      [
        c.rows,
        ["preview", "events", "scalar", "points", "round", "midi"],
        ref?.rows,
        main,
      ],
      [
        c.phases.rows,
        ["preview", "midi", "audioEvents"],
        ref?.phases.rows,
        phases,
      ],
    ]) {
      if (rows.length !== tasks.length * 12 || !refs) fail("Missing job matrix")
      for (const task of tasks) {
        const each = rows.filter((r) => r.task === task)
        if (each.length !== 12) fail("Missing task samples")
        for (let index = 0; index < 12; index++) {
          const r = each.find((r) => r.index === index),
            expected = index === 0 ? "cold" : index <= 3 ? "warmup" : "warm"
          if (
            !r ||
            r.lifetime !== expected ||
            !Number.isFinite(r.totalMs) ||
            r.totalMs < 0 ||
            r.hash !==
              refs.find((x) => x.task === task && x.index === index)?.hash
          )
            fail("Sample support/parity failure")
          if (r.phases && (c.backend === "wasm") !== r.phases.nativeCalls > 0)
            fail("Native backend mismatch")
          if (
            r.traffic &&
            c.variant === "candidate" &&
            r.traffic.some(
              (w) =>
                w.objectInputMessages ||
                w.transferredPackets !== w.detachedPackets,
            )
          )
            fail("Candidate ownership/transport failure")
        }
        for (const lifetime of ["cold", "warm"]) {
          const sample = each.filter((r) => r.lifetime === lifetime)
          const out = {
            pair: c.pair,
            variant: c.variant,
            backend: c.backend,
            points: c.points,
            task,
            lifetime,
            samples: sample.length,
            totalMs: median(sample.map((r) => r.totalMs)),
          }
          if (sample[0].traffic)
            for (const metric of [
              "requestSyncMs",
              "postMs",
              "replyHandlerMs",
              "posts",
              "replies",
              "binaryInputBytes",
              "binaryOutputBytes",
              "fileOutputBytes",
            ])
              out[metric] = median(
                sample.map((r) =>
                  metric === "requestSyncMs"
                    ? r[metric]
                    : sum(r.traffic, metric),
                ),
              )
          else
            for (const metric of [
              "nativeCalls",
              "inputBytes",
              "outputBytes",
              "encodeMs",
              "allocMs",
              "copyInMs",
              "invokeMs",
              "copyOutMs",
              "decodeMs",
              "freeMs",
              "workerDecodeMs",
              "resetSnapshotMs",
              "resetSnapshotsBuilt",
            ])
              out[metric] = median(sample.map((r) => r.phases[metric]))
          output.push(out)
        }
      }
    }
    if (c.audio) {
      if (c.audio.outputs.length !== 2) fail("Missing audio smoke")
      const outputs = c.audio.outputs
      if (
        outputs.some(
          (x, i) =>
            x.lifetime !== (i ? "warm" : "cold") ||
            !x.soundFontDetached ||
            x.bytes <= 44 ||
            x.hash !== outputs[0].hash,
        )
      )
        fail("Audio ownership/determinism")
      const audioRef = data.cases.find(
        (x) =>
          x.points === c.points &&
          x.variant === "control" &&
          x.backend === "typescript",
      )?.audio
      if (!audioRef || outputs[0].hash !== audioRef.outputs[0].hash)
        fail("Audio backend/variant parity")
    }
  }
  const aggregate = (rows) => {
    const output = []
    for (const points of [2, 256])
      for (const backend of ["typescript", "wasm"])
        for (const task of [...new Set(rows.map((x) => x.task))])
          for (const lifetime of ["cold", "warm"]) {
            const controls = rows.filter(
              (x) =>
                x.points === points &&
                x.backend === backend &&
                x.task === task &&
                x.lifetime === lifetime &&
                x.variant === "control",
            )
            const candidates = rows.filter(
              (x) =>
                x.points === points &&
                x.backend === backend &&
                x.task === task &&
                x.lifetime === lifetime &&
                x.variant === "candidate",
            )
            const metrics = Object.keys(controls[0]).filter(
              (k) =>
                ![
                  "pair",
                  "variant",
                  "backend",
                  "points",
                  "task",
                  "lifetime",
                  "samples",
                ].includes(k),
            )
            const each = (rs) =>
              Object.fromEntries(
                metrics.map((k) => [k, median(rs.map((r) => r[k]))]),
              )
            output.push({
              points,
              backend,
              task,
              lifetime,
              independentOwners: pairs,
              samplesPerOwner: lifetime === "cold" ? 1 : 8,
              control: each(controls),
              candidate: each(candidates),
              pairedTotalRatio: median(
                candidates.map(
                  (c) =>
                    c.totalMs / controls.find((x) => x.pair === c.pair).totalMs,
                ),
              ),
            })
          }
    return output
  }
  return {
    schema: "batch342-summary-v1",
    source: data.source,
    environment: data.environment,
    plan: data.plan,
    rawCaseCount: data.cases.length,
    parity:
      "Exact tagged value hashes agree across TS/WASM and control/candidate for every recorded job; normalized WAV smoke hashes agree when present",
    main: aggregate(main),
    phases: aggregate(phases),
    owners: main,
    phaseOwners: phases,
    audio: data.cases
      .filter((c) => c.audio)
      .map((c) => ({ variant: c.variant, backend: c.backend, ...c.audio })),
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const path = process.argv[2]
  if (!path)
    throw Error("Usage: node analyze.mjs <capture.json> [summary.json]")
  const raw = readFileSync(path),
    summary = analyze(JSON.parse(raw))
  summary.rawSHA256 = createHash("sha256").update(raw).digest("hex")
  if (process.argv[3])
    writeFileSync(process.argv[3], JSON.stringify(summary, null, 2))
  console.log(
    `Validated ${summary.rawCaseCount} paired cases; exact values, sample matrix, health, ownership and backend checks passed`,
  )
  for (const r of summary.main.filter((x) => x.lifetime === "warm"))
    console.log(
      `${r.backend} 64x${r.points} ${r.task}: control=${r.control.totalMs.toFixed(3)}ms candidate=${r.candidate.totalMs.toFixed(3)}ms paired=${r.pairedTotalRatio.toFixed(3)}`,
    )
}
