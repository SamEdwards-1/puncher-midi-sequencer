// What the VST3 plugin's Rust port of the browser's patch handling (#429)
// must reproduce, generated here from the TypeScript that defines it:
//
// - fixtures/native-engine-patches-v1.json: enginePatch(patch), the Preset
//   and Euclidean rhythms the Rust engine is handed, for every parity patch
//   and a few rhythm cases of its own. A case's `message` (bridge cases
//   only) is the editor's engine message for it, enginePatchMessage's
//   bytes, which plugin/tests/host sends with the document.
// - packages/engine-wasm/src/document/tables.rs: the constant tables the
//   port reads (paces, rhythm presets, modulation choices, ...), so they are
//   never copied by hand.
//
// The file corpus (parseFile and its migrations) is written by
// src/file/file.test.ts. packages/engine-wasm/src/document/tests.rs reads
// both JSON files with include_str!.
//
// After an intended change, rewrite both with
//   UPDATE_NATIVE_DOCUMENTS=1 pnpm --dir packages/core exec vitest run src/wasm/nativeDocuments.test.ts
// and commit them with the change (then make `cargo test` pass again).
import { readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { encodeBinaryMessage } from "../binary"
import { saveCustomPreset } from "../commands/patchCommands"
import { CUSTOM_PRESET_IDS } from "../entities/customPresets"
import { createDefaultPatch } from "../entities/defaults"
import { createDemoPatch } from "../entities/demoPatch"
import { modulationChoices } from "../entities/modulation"
import { migratePace, PACE_BEATS } from "../entities/paces"
import { PRESET_CHOICES } from "../entities/rhythmModulation"
import {
  presetDots,
  RHYTHM_PRESETS,
  RHYTHM_PRESETS_LISTED,
} from "../entities/rhythmPresets"
import type {
  ModulationTarget,
  ModulationValue,
  PatchJSON,
  PatternStepJSON,
} from "../entities/types"
import {
  createFile,
  FILE_VERSION,
  parseFile,
  serializeFile,
} from "../file/file"
import { enginePatch } from "./enginePatch"
import { parityFixtures } from "./parityFixtures"

const patches = new URL(
  "./fixtures/native-engine-patches-v1.json",
  import.meta.url,
)
const tables = new URL(
  "../../../engine-wasm/src/document/tables.rs",
  import.meta.url,
)
const rustModule = new URL(
  "../../../engine-wasm/src/document/mod.rs",
  import.meta.url,
)
// The cases HostSmokeTest sends through the editor bridge and saves in a
// state chunk: a plain patch, Euclidean rhythms, and a derived Preset rhythm
// over custom slots. Each must be a valid file patch (`file` below): the
// dense parity patches aren't (fractional CC values and velocity offsets),
// which enginePatch doesn't mind but parseFile refuses.
const bridge = [
  "demo",
  "euclid hits, length and rotate with a modulated pattern length and pace",
  "preset range over unheld custom slots",
]

// Rhythm cases beyond the parity patches: Euclidean values beside a
// modulated pattern length and pace (enginePatch's `loops`), a reversed
// Preset range, a Preset value that is the voice's own preset (null dots),
// and a range ending on a custom slot the patch doesn't hold.
const rhythmCases = (): { name: string; patch: PatchJSON }[] => {
  const euclid = createDemoPatch()
  euclid.modulations = [
    ...(["euclidHits", "euclidLength", "euclidRotate"] as const).map(
      (setting, index) => ({
        target: { kind: "voice" as const, voice: 1 as const, setting },
        cc: 21 + index,
        from: index === 1 ? 16 : 0,
        to: index === 1 ? 3 : 7,
      }),
    ),
    {
      target: { kind: "voice", voice: 1, setting: "patternLength" },
      cc: 24,
      from: 2,
      to: 12,
    },
    {
      target: { kind: "voice", voice: 1, setting: "pace" },
      cc: 25,
      from: "4th",
      to: "32ndT",
    },
  ]
  euclid.steps.forEach((step, index) => {
    step.envelopes = [21, 22, 23, 24, 25].map((cc, at) => ({
      id: at + 1,
      cc,
      channel: 16,
      points: [
        { time: 0, value: (index * 37 + cc * 11) % 128 },
        { time: 0.5, value: (index * 13 + cc) % 128 },
      ],
    }))
  })

  const reversed = createDefaultPatch()
  reversed.voices[2].patternLength = 8
  reversed.modulations = [
    {
      target: { kind: "voice", voice: 2, setting: "preset" },
      cc: 30,
      from: "tresillo",
      to: null,
    },
  ]
  reversed.steps.forEach((step, index) => {
    step.envelopes = [
      {
        id: 1,
        cc: 30,
        channel: 1,
        shape: "ramps",
        points: [
          { time: 0, value: (index * 9) % 128 },
          { time: 3, value: 127 - ((index * 9) % 128) },
        ],
      },
    ]
  })

  // voice 0's own dots are the first listed preset: that value plays them
  // as drawn (null), the others redraw them
  const own = createDefaultPatch()
  const first = RHYTHM_PRESETS_LISTED[0]
  presetDots(first).forEach((dot, index) => {
    own.voices[0].pattern[index] = { ...dot }
  })
  own.voices[0].patternLength = presetDots(first).length
  own.modulations = [
    {
      target: { kind: "voice", voice: 0, setting: "preset" },
      cc: 40,
      from: first.id,
      to: RHYTHM_PRESETS_LISTED[3].id,
    },
  ]
  own.steps[0].envelopes = [
    { id: 1, cc: 40, channel: 1, points: [{ time: 0, value: 127 }] },
  ]

  let unheld = saveCustomPreset(createDefaultPatch(), 0, "Held")
  unheld = {
    ...unheld,
    modulations: [
      {
        target: { kind: "voice", voice: 3, setting: "preset" },
        cc: 50,
        from: "custom-1",
        to: "custom-4",
      },
    ],
  }
  return [
    {
      name: "euclid hits, length and rotate with a modulated pattern length and pace",
      patch: euclid,
    },
    { name: "preset range reversed, ramping", patch: reversed },
    { name: "preset range from the voice's own preset", patch: own },
    { name: "preset range over unheld custom slots", patch: unheld },
  ]
}

const message = (patch: PatchJSON) =>
  Buffer.from(
    encodeBinaryMessage(
      {
        kind: "commands",
        sequence: 1,
        revision: 0,
        run: 0,
        job: null,
        engine: null,
        records: [{ kind: "runtimePatch", patch: enginePatch(patch) }],
      },
      { receiver: "wasm" },
    ),
  ).toString("base64")

// === tables.rs ===
const rust = (value: ModulationValue): string =>
  value === null
    ? "C::Null"
    : typeof value === "boolean"
      ? `C::Bool(${value})`
      : typeof value === "number"
        ? `C::Num(${Number.isInteger(value) ? `${value}.0` : value})`
        : `C::Str(${JSON.stringify(value)})`
const dot = (d: PatternStepJSON): string =>
  `dot(${d.on}, ${JSON.stringify(d.articulation)}, ${JSON.stringify(d.accent)}, ${d.velocityOffset}, ${d.ratchet}, ${d.probability}, ${JSON.stringify(d.condition)})`
const number = (n: number): string =>
  Number.isInteger(n) ? `${n}.0` : String(n)

const TARGETS: ModulationTarget[] = [
  ...(
    [
      "enabled",
      "pace",
      "gate",
      "rule",
      "transposeAmt",
      "transposeFit",
      "patternLength",
      "channel",
      "program",
      "preset",
      "euclidHits",
      "euclidLength",
      "euclidRotate",
    ] as const
  ).map((setting) => ({ kind: "voice" as const, voice: 0 as const, setting })),
  ...(["pace", "maxNotesPerStep", "syncVoices"] as const).map((setting) => ({
    kind: "sequencer" as const,
    setting,
  })),
  { kind: "action", setting: "sync", voice: 0 },
  ...(["hold", "flip", "transpose"] as const).map((setting) => ({
    kind: "action" as const,
    setting,
  })),
  ...(["articulation", "ratchet", "probability", "condition"] as const).map(
    (setting) => ({ kind: "dot" as const, voice: 0 as const, dot: 0, setting }),
  ),
]

const tablesSource = (): string => {
  const golden = ["gWhole", "g2nd", "g4th", "g8th", "g16th", "g32nd"]
  const lines = [
    "// GENERATED by packages/core/src/wasm/nativeDocuments.test.ts from the",
    "// TypeScript core's own constants; never hand-edit. Rewrite with",
    "//   UPDATE_NATIVE_DOCUMENTS=1 pnpm --dir packages/core exec vitest run src/wasm/nativeDocuments.test.ts",
    "// The port in this folder reads these tables instead of copying them, so",
    "// a preset, pace or choice list changed in TypeScript changes here too.",
    "// mod.rs declares it #[rustfmt::skip] and allows dead code.",
    "",
    "/// A modulation choice, as ModulationValue (string | number | boolean | null).",
    "#[derive(Clone, Copy, Debug, PartialEq)]",
    "pub enum C {",
    "    Null,",
    "    Bool(bool),",
    "    Num(f64),",
    "    Str(&'static str),",
    "}",
    "",
    "/// A pattern dot (PatternStepJSON).",
    "#[derive(Clone, Copy, Debug, PartialEq)]",
    "pub struct Dot {",
    "    pub on: bool,",
    "    pub articulation: &'static str,",
    "    pub accent: &'static str,",
    "    pub velocity_offset: i32,",
    "    pub ratchet: u8,",
    "    pub probability: u8,",
    "    pub condition: &'static str,",
    "}",
    "",
    "const fn dot(",
    "    on: bool,",
    "    articulation: &'static str,",
    "    accent: &'static str,",
    "    velocity_offset: i32,",
    "    ratchet: u8,",
    "    probability: u8,",
    "    condition: &'static str,",
    ") -> Dot {",
    "    Dot { on, articulation, accent, velocity_offset, ratchet, probability, condition }",
    "}",
    "",
    "/// A built-in rhythm preset: its id, its notation (RhythmPreset.dots) and",
    "/// its dots as presetDots() parses them, condition applied.",
    "pub struct Preset {",
    "    pub id: &'static str,",
    "    pub notation: &'static str,",
    "    pub dots: &'static [Dot],",
    "}",
    "",
    `/// FILE_VERSION in packages/core/src/file/file.ts.`,
    `pub const TS_FILE_VERSION: u32 = ${FILE_VERSION};`,
    "",
    "/// PACE_BEATS, in its key order: pace id -> beats.",
    "pub const PACE_BEATS: &[(&str, f64)] = &[",
    ...Object.entries(PACE_BEATS).map(
      ([id, beats]) => `    (${JSON.stringify(id)}, ${number(beats)}),`,
    ),
    "];",
    "",
    "/// migratePace for the golden-ratio paces older files name: old -> now.",
    "pub const MIGRATED_PACES: &[(&str, &str)] = &[",
    ...golden.map(
      (id) =>
        `    (${JSON.stringify(id)}, ${JSON.stringify(migratePace(id))}),`,
    ),
    "];",
    "",
    "/// RHYTHM_PRESETS, in their own order (recognizePattern searches it).",
    "pub const PRESETS: &[Preset] = &[",
    ...RHYTHM_PRESETS.map(
      (preset) =>
        `    Preset { id: ${JSON.stringify(preset.id)}, notation: ${JSON.stringify(preset.dots)}, dots: &[${presetDots(preset).map(dot).join(", ")}] },`,
    ),
    "];",
    "",
    "/// RHYTHM_PRESETS_LISTED: preset ids in the Presets panel's order.",
    "pub const LISTED: &[&str] = &[",
    ...RHYTHM_PRESETS_LISTED.map(
      (preset) => `    ${JSON.stringify(preset.id)},`,
    ),
    "];",
    "",
    "/// CUSTOM_PRESET_IDS.",
    "pub const CUSTOM_PRESET_IDS: &[&str] = &[",
    ...CUSTOM_PRESET_IDS.map((id) => `    ${JSON.stringify(id)},`),
    "];",
    "",
    "/// PRESET_CHOICES: null, the listed presets, then every custom slot.",
    "pub const PRESET_CHOICES: &[C] = &[",
    ...PRESET_CHOICES.map((choice) => `    ${rust(choice)},`),
    "];",
    "",
    "/// modulationChoices(target) for every target kind and setting:",
    "/// (kind, setting) -> the values in the order the setting lists them.",
    "pub const CHOICES: &[(&str, &str, &[C])] = &[",
    ...TARGETS.map(
      (target) =>
        `    (${JSON.stringify(target.kind)}, ${JSON.stringify(target.setting)}, &[${modulationChoices(target).map(rust).join(", ")}]),`,
    ),
    "];",
    "",
  ]
  return `${lines.join("\n")}\n`
}

describe("native document fixtures", () => {
  it("writes enginePatch for every parity and rhythm patch, and the tables the Rust port reads", () => {
    // The rhythm-modulated parity patches, and two plain ones (a patch with
    // no rhythm modulation goes as it is), to keep the file small.
    const plain = ["demo", "direction random"]
    const cases = [...parityFixtures(), ...rhythmCases()]
      .filter(
        ({ name, patch }) =>
          enginePatch(patch) !== patch || plain.includes(name),
      )
      .map(({ name, patch }) => {
        const engine = enginePatch(patch) as PatchJSON & {
          rhythms?: unknown[][]
          presets?: unknown
        }
        // A voice's rhythm on each of the 64 steps is mostly the same one
        // or two drawn patterns: written once each in `shapes`, and the
        // steps hold their index (null where the voice plays as drawn).
        // Written out in full they made 0.5 MB of this file.
        const shapes: unknown[] = []
        const shapeAt = new Map<string, number>()
        const rhythms = engine.rhythms?.map((steps) =>
          steps.map((rhythm) => {
            if (rhythm === null) return null
            const key = JSON.stringify(rhythm)
            if (!shapeAt.has(key)) {
              shapeAt.set(key, shapes.length)
              shapes.push(rhythm)
            }
            return shapeAt.get(key)
          }),
        )
        return JSON.stringify({
          name,
          patch,
          // whether parseFile opens it as a current file
          file: parseFile(serializeFile(createFile(patch))).ok,
          // only what enginePatch adds: { ...patch, rhythms, presets }
          engine:
            engine === patch
              ? "unchanged"
              : { shapes, rhythms, presets: engine.presets },
          ...(bridge.includes(name) ? { message: message(patch) } : {}),
        })
      })
    const bridged = cases
      .map((c) => JSON.parse(c))
      .filter((c) => bridge.includes(c.name))
    expect(bridged.map((c) => [c.name, c.file])).toEqual(
      bridge.map((name) => [name, true]),
    )
    const json = `{"version":1,"cases":[\n${cases.join(",\n")}\n]}\n`
    const source = tablesSource()
    if (process.env.UPDATE_NATIVE_DOCUMENTS) {
      writeFileSync(patches, json)
      writeFileSync(tables, source)
    }
    expect(readFileSync(patches, "utf8")).toBe(json)
    expect(readFileSync(tables, "utf8")).toBe(source)
  })

  // The Rust port names the file version it migrates to; bumping FILE_VERSION
  // here without porting the new migration must fail somewhere obvious.
  it("the Rust port migrates to the same file version as parseFile", () => {
    const source = readFileSync(rustModule, "utf8")
    expect(source).toContain(`pub const FILE_VERSION: u32 = ${FILE_VERSION};`)
  })
})
