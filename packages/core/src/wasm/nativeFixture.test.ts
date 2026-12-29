// The TypeScript -> native event fixture (#423). The TypeScript engine (the
// differential oracle) and the WASM build play a few representative parity
// patches; both must equal fixtures/native-events-v1.json, which
// packages/engine-wasm/native/tests/abi.rs replays through the native C ABI.
// So one checked-in file ties TS, WASM and native to the same events.
//
// After an intended engine change, rewrite it with
//   UPDATE_NATIVE_FIXTURE=1 pnpm --dir packages/core exec vitest run src/wasm/nativeFixture.test.ts
// and commit the JSON with the change. Its path is read by Rust via
// include_str!, so moving it breaks the Rust build.
import { readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { type BinaryCommand, encodeBinaryMessage } from "../binary"
import { Engine, type EngineLike, renderThrough } from "../engine/Engine"
import { enginePatch } from "./enginePatch"
import { parityFixtures } from "./parityFixtures"
import { WasmRuntime } from "./WasmRuntime"

const fixture = new URL("./fixtures/native-events-v1.json", import.meta.url)
// The demo, dense CCs and ties with a seeded random direction, and a derived
// Preset rhythm (runtimePatch-only fields): the paths most likely to drift
// between engines, kept to three so the file stays small (~260 KB).
const names = [
  "demo",
  "direction random",
  "modulation voice.preset to a custom preset",
  "time signatures and bar paces",
]
const options = { seed: 0xffff_ffff, accentAmount: 23.5 }
const start = -0.25
const targets = [1, 2.5, 4]
const stop = 4
const resume = 6

type Snapshot = ReturnType<EngineLike["snapshot"]>

// Start, render through each target, snapshot, stop; then a second engine
// created from that snapshot renders on to `resume` (native: create, then
// adopt the snapshot with midiseq_engine_swap_snapshot).
const play = (engine: EngineLike, fork: (from: Snapshot) => EngineLike) => {
  engine.start(start)
  const renders = targets.map((to) => [...renderThrough(engine, to)])
  const snapshot = engine.snapshot()
  const stopped = engine.stop(stop)
  const resumed = fork(snapshot)
  try {
    return {
      renders,
      stop: stopped,
      snapshot,
      resumed: [...renderThrough(resumed, resume)],
    }
  } finally {
    resumed.dispose?.()
  }
}
const message = (records: BinaryCommand[]) =>
  Buffer.from(
    encodeBinaryMessage(
      {
        kind: "commands",
        sequence: 1,
        revision: 0,
        run: 0,
        job: null,
        engine: null,
        records,
      },
      { receiver: "wasm" },
    ),
  ).toString("base64")

describe("native event fixture", () => {
  it("TypeScript and WASM both produce the checked-in native fixture events", async () => {
    const wasm = new WasmRuntime(
      (
        await WebAssembly.instantiate(
          readFileSync(new URL("./engine.wasm", import.meta.url)),
        )
      ).instance,
    )
    const cases = parityFixtures()
      .filter(({ name }) => names.includes(name))
      .map(({ name, patch }) => {
        const ts = play(
          new Engine(patch, options),
          (from) => new Engine(patch, { ...options, from }),
        )
        const rust = wasm.createEngine(patch, options)
        try {
          expect(
            play(rust, (from) =>
              wasm.createEngine(patch, { ...options, from }),
            ),
          ).toEqual(ts)
        } finally {
          rust.dispose()
        }
        const { snapshot, ...events } = ts
        return {
          name,
          ...options,
          start,
          targets,
          stopBeat: stop,
          resumeBeat: resume,
          message: message([
            { kind: "runtimePatch", patch: enginePatch(patch) },
          ]),
          snapshotMessage: message([{ kind: "restore", snapshot }]),
          ...events,
        }
      })
    expect(cases.map(({ name }) => name)).toEqual(names)
    // One case per line: generated, never hand-edited.
    const lines = cases.map((c) => JSON.stringify(c)).join(",\n")
    const json = `{"version":1,"cases":[\n${lines}\n]}\n`
    if (process.env.UPDATE_NATIVE_FIXTURE) writeFileSync(fixture, json)
    expect(readFileSync(fixture, "utf8")).toBe(json)
  })
})
