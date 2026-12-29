import { saveCustomPreset } from "../commands/patchCommands"
import { createDefaultPatch } from "../entities/defaults"
import { createDemoPatch } from "../entities/demoPatch"
import { defaultModulation, VOICE_RULES } from "../entities/modulation"
import { PACES } from "../entities/paces"
import { PRESET_CHOICES } from "../entities/rhythmModulation"
import type { Direction, ModulationTarget, PatchJSON } from "../entities/types"

/** Shared reproducible inputs for differential tests and the browser benchmark. */
export const denseFixture = (): PatchJSON => {
  const patch = createDefaultPatch()
  patch.size = 7
  patch.loop = { mode: "all", end: 6 }
  patch.pace = "4thT"
  patch.voices.forEach((voice, i) => {
    voice.enabled = true
    voice.pace = ["16thT", "8th", "32ndD", "4thT"][i] as typeof voice.pace
    voice.patternLength = 5
    voice.rule = ["shuffle", "walk", "norepeat", "rise"][i] as typeof voice.rule
    voice.pattern.forEach((dot, d) => {
      dot.articulation = ["tie", "hold", "none"][
        d % 3
      ] as typeof dot.articulation
      dot.ratchet = ((d % 4) + 1) as typeof dot.ratchet
      dot.probability = d % 2 === 0 ? 100 : 67
      dot.condition = d % 3 === 0 ? "notLast" : "always"
      dot.velocityOffset = d - 4.5
      dot.accent = d % 2 === 0 ? "+" : "-"
    })
  })
  patch.steps.forEach((step, i) => {
    step.notes = [67, 60, 64, 60]
    step.state = i === 2 ? "skip" : i === 4 ? "rest" : "normal"
    step.envelopes = [
      { id: 1, cc: 20, channel: 1, points: [] },
      { id: 2, cc: 20, channel: 2, points: [{ time: 0, value: 127 }] },
      {
        id: 3,
        cc: 21,
        channel: 3,
        points: [
          { time: 0, value: 0 },
          { time: 0.25, value: 63.5 },
          { time: 0.25, value: 90 },
          { time: 1, value: 127 },
        ],
      },
      {
        id: 4,
        cc: 22,
        channel: 1,
        shape: "steps",
        points: [
          { time: 0, value: 127 },
          { time: 0.5, value: 0 },
        ],
      },
    ]
    if (i === 1)
      step.jump = {
        dest: 5,
        normal: null,
        probability: 67,
        rule: { kind: "times", n: 2 },
      }
  })
  patch.modOuts.forEach((m, i) => {
    m.enabled = i % 2 === 0
    m.min = 110
    m.max = 3
  })
  patch.scale = { tonic: 2, name: "custom", steps: [0, 1, 6, 9], fit: "down" }
  return patch
}

export const parityFixtures = (): { name: string; patch: PatchJSON }[] => {
  const fixtures = [
    { name: "demo", patch: createDemoPatch() },
    { name: "ties, duplicate times and CCs", patch: denseFixture() },
  ]
  for (const direction of [
    "fwd",
    "bwd",
    "fwdbwd",
    "bwdfwd",
    "random",
    "random+",
  ] as Direction[]) {
    const patch = denseFixture()
    patch.direction = direction
    fixtures.push({ name: `direction ${direction}`, patch })
  }
  for (const rule of VOICE_RULES) {
    const patch = denseFixture()
    patch.voices.forEach((v) => {
      v.rule = rule
    })
    fixtures.push({ name: `voice rule ${rule}`, patch })
  }
  for (const pace of PACES) {
    const patch = denseFixture()
    patch.pace = pace
    patch.voices.forEach((v) => {
      v.pace = pace
    })
    fixtures.push({ name: `pace ${pace}`, patch })
  }
  const targets: ModulationTarget[] = [
    ...[
      "enabled",
      "pace",
      "gate",
      "rule",
      "transposeAmt",
      "transposeFit",
      "patternLength",
      "channel",
      "program",
      // the rhythm, which WasmEngine draws for the Rust engine
      "preset",
      "euclidHits",
      "euclidLength",
      "euclidRotate",
    ].map(
      (setting) => ({ kind: "voice", voice: 0, setting }) as ModulationTarget,
    ),
    ...["pace", "maxNotesPerStep", "syncVoices"].map(
      (setting) => ({ kind: "sequencer", setting }) as ModulationTarget,
    ),
    ...["articulation", "ratchet", "probability", "condition"].map(
      (setting) =>
        ({ kind: "dot", voice: 0, dot: 1, setting }) as ModulationTarget,
    ),
    { kind: "action", setting: "hold" },
    { kind: "action", setting: "flip" },
    { kind: "action", setting: "transpose" },
    { kind: "action", setting: "sync", voice: 0 },
  ]
  for (const target of targets) {
    const patch = denseFixture()
    patch.modulations = [
      defaultModulation(patch, target, 21),
      defaultModulation(patch, target, 22),
    ]
    fixtures.push({
      name: `modulation ${target.kind}.${target.setting}`,
      patch,
    })
  }
  // Bar-long steps, past one loop of voice 1's five 16th triplets: its
  // Preset envelope (CC 21's ramp) counts for the loop, the start value
  // after it (rhythmModulation.ts).
  const pastLoop = denseFixture()
  pastLoop.pace = "1bar"
  pastLoop.modulations = [
    defaultModulation(
      pastLoop,
      { kind: "voice", voice: 0, setting: "preset" },
      21,
    ),
  ]
  fixtures.push({
    name: "modulation voice.preset past one loop",
    patch: pastLoop,
  })
  // A custom preset saved from voice 2 as a choice of voice 1's Preset, a
  // range of two (the last built-in preset, then it) that CC 21's ramp
  // crosses: Rust plays the custom dots only as enginePatch hands them over
  // (customPresets.ts).
  const from = denseFixture()
  from.voices[1].patternLength = 3
  from.voices[1].pattern.forEach((dot, d) => {
    dot.on = d !== 1
  })
  const custom = saveCustomPreset(from, 1, "Saved")
  custom.modulations = [
    {
      target: { kind: "voice", voice: 0, setting: "preset" },
      cc: 21,
      from: PRESET_CHOICES[PRESET_CHOICES.indexOf("custom-1") - 1],
      to: "custom-1",
    },
  ]
  fixtures.push({
    name: "modulation voice.preset to a custom preset",
    patch: custom,
  })
  // #457: bar paces in the bars of changing signatures, a sequencer and a
  // voice across a change from 7/8 to 3/4 and back to 4/4
  const signatures = denseFixture()
  signatures.pace = "1bar"
  signatures.voices[1].pace = "2bar"
  signatures.signatures = [
    { bar: 1, numerator: 7, denominator: 8 },
    { bar: 3, numerator: 3, denominator: 4 },
    { bar: 6, numerator: 4, denominator: 4 },
  ]
  fixtures.push({ name: "time signatures and bar paces", patch: signatures })
  return fixtures
}
