import { beforeEach, describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import {
  EnvelopeJSON,
  PatchJSON,
  StepJSON,
  VoiceIndex,
} from "../entities/types"
import { DEFAULT_ACCENT_AMOUNT } from "../entities/velocity"
import { Engine, EngineActions } from "./Engine"
import { createRng } from "./rng"
import {
  NoteCollision,
  noteCollisions,
  oneStepPatch,
  playRound,
  previewStep,
  previewsAlike,
  StepNote,
  StepPreviews,
  stepEvents,
  stepNotes,
  VoiceDot,
} from "./stepPreview"

describe("a step's notes", () => {
  let patch: PatchJSON

  // A quarter-note step on step 5, played by voice 1 in 8ths at half
  // gate. Sync Voices starts the voices from their first dots on every
  // step, so the step reads the same wherever the sequence leads to it;
  // where they come in without it is tested below.
  beforeEach(() => {
    patch = createDefaultPatch()
    patch.pace = "4th"
    patch.syncVoices = true
    patch.steps[5].notes = [60, 64]
    patch.voices[0] = { ...patch.voices[0], pace: "8th", gate: 0.5 }
  })

  it("places each voice's notes at its pace and gate, across the step", () => {
    expect(stepNotes(patch, 5)).toEqual([
      { voice: 0, note: 60, velocity: 64, dot: 0, start: 0, end: 0.25 },
      { voice: 0, note: 60, velocity: 64, dot: 1, start: 0.5, end: 0.75 },
    ])
  })

  it("gives each note its velocity and the dot that played it", () => {
    patch.pace = "2nd"
    patch.voices[0].pattern[0] = {
      ...patch.voices[0].pattern[0],
      ratchet: 2,
      accent: "+",
    }
    patch.voices[0].pattern[2] = {
      ...patch.voices[0].pattern[2],
      velocityOffset: -10,
    }
    const notes = stepNotes(patch, 5)

    // both ratchet hits come from the first dot, accented
    expect(notes.map(({ dot, velocity }) => [dot, velocity])).toEqual([
      [0, 84],
      [0, 84],
      [1, 64],
      [2, 54],
      [3, 64],
    ])
    // and an accent follows the accent amount it is given
    expect(stepNotes(patch, 5, { accentAmount: 30 })[0].velocity).toBe(94)
  })

  it("follows the voice's rule, transpose and dots", () => {
    patch.voices[0] = { ...patch.voices[0], rule: "up", transposeAmt: 12 }
    patch.voices[0].pattern[1] = { ...patch.voices[0].pattern[1], on: false }
    patch.voices[0].pattern[0] = { ...patch.voices[0].pattern[0], ratchet: 2 }

    // a half-note step, so four 8th-note dots: a ratchet of two strikes the
    // first dot's note twice, the second dot is silent, and "up" climbs on
    patch.pace = "2nd"
    expect(stepNotes(patch, 5).map(({ note, start }) => [note, start])).toEqual(
      [
        [72, 0],
        [72, 0.125],
        [76, 0.5],
        [72, 0.75],
      ],
    )
  })

  it("plays every enabled voice, each marked as its own", () => {
    patch.voices[2] = { ...patch.voices[2], enabled: true, pace: "4th" }
    const voices = new Set(stepNotes(patch, 5).map((note) => note.voice))
    expect([...voices]).toEqual([0, 2])
  })

  it("cuts a note still sounding at the step's end", () => {
    patch.voices[0] = { ...patch.voices[0], pace: "2nd", gate: 1 }
    expect(stepNotes(patch, 5)).toEqual([
      { voice: 0, note: 60, velocity: 64, dot: 0, start: 0, end: 1 },
    ])
  })

  it("plays nothing on a rest or a step without notes", () => {
    expect(stepNotes(patch, 4)).toEqual([])
    patch.steps[5].state = "rest"
    expect(stepNotes(patch, 5)).toEqual([])
  })

  it("comes out the same every time, chance and all", () => {
    patch.voices[0] = { ...patch.voices[0], rule: "random", pace: "32nd" }
    patch.voices[0].pattern[3] = {
      ...patch.voices[0].pattern[3],
      probability: 50,
    }
    expect(stepNotes(patch, 5)).toEqual(stepNotes(patch, 5))
  })

  it("keeps every note of a long, busy step", () => {
    // sixteen bars of four voices in 32nd triplets, all with envelopes
    // sampled underneath, is more than one render of the engine will take
    patch.pace = "16bar"
    patch.steps[5].envelopes = [
      {
        id: 1,
        cc: 1,
        channel: 1,
        points: [
          { time: 0, value: 0 },
          { time: 1, value: 127 },
        ],
      },
    ]
    patch.voices = patch.voices.map((voice) => ({
      ...voice,
      enabled: true,
      pace: "32ndT",
    }))
    const notes = stepNotes(patch, 5)
    expect(notes).toHaveLength(64 * 12 * 4)
    expect(Math.max(...notes.map((note) => note.start))).toBeCloseTo(
      1 - 1 / (64 * 12),
    )
  })

  it("puts the step first, jumpless, in a loop of one", () => {
    patch.steps[5].jump = {
      rule: { kind: "always" },
      probability: 100,
      dest: 9,
      normal: 2,
    }
    const one = oneStepPatch(patch, 5)

    expect(one.steps[0].notes).toEqual([60, 64])
    expect(one.steps[0].jump).toEqual({
      rule: { kind: "always" },
      probability: 100,
      dest: null,
      normal: null,
    })
    expect(one.loop).toEqual({ mode: "custom", end: 0 })
    // the patch itself is untouched
    expect(patch.steps[0].notes).toEqual([])
  })
})

describe("where the voices are when a step lands", () => {
  let patch: PatchJSON

  // a bar-long step with 16-dot patterns in 8ths: eight dots a step, so the
  // patterns come round every other step
  beforeEach(() => {
    patch = createDefaultPatch()
    patch.pace = "1bar"
    for (const step of [0, 1, 2]) {
      patch.steps[step].notes = [60]
    }
  })

  it("comes in partway through a pattern, as the sequence reaches it", () => {
    expect(previewStep(patch, 0).voiceDots[0]).toBe(0)
    expect(previewStep(patch, 1).voiceDots[0]).toBe(8)
    // round again on the third step
    expect(previewStep(patch, 2).voiceDots[0]).toBe(0)
    expect(stepNotes(patch, 1).map(({ dot }) => dot)).toEqual([
      8, 9, 10, 11, 12, 13, 14, 15,
    ])
  })

  it("counts each voice at its own pace and pattern length", () => {
    patch.voices[1] = {
      ...patch.voices[1],
      enabled: true,
      pace: "4th",
      patternLength: 6,
    }
    // four quarters a step: 4 dots in, then 8, round a pattern of six
    expect(previewStep(patch, 1).voiceDots[1]).toBe(4)
    expect(previewStep(patch, 2).voiceDots[1]).toBe(2)
  })

  it("follows the direction and skips that lead to the step", () => {
    patch.steps[0].state = "skip"
    // step 1 is now where the sequence starts
    expect(previewStep(patch, 1).voiceDots[0]).toBe(0)
    patch.steps[0].state = "normal"
    patch.direction = "bwd"
    // backwards over the recorded steps: 0, then 2, then 1, two steps and
    // so a whole pattern in, rather than one
    expect(previewStep(patch, 1).voiceDots[0]).toBe(0)
    expect(previewStep(patch, 2).voiceDots[0]).toBe(8)
  })

  it("times the dots off the step's start where a dotted pace runs across steps", () => {
    patch.voices[0] = { ...patch.voices[0], pace: "4thD" }
    patch.voices[0].pattern[4] = { ...patch.voices[0].pattern[4], on: false }
    // dotted quarters from the first bar's start: 0, 1½ and 3 beats, then
    // 4½, 6 and 7½ — half a beat into the second bar, the silent dot too
    expect(
      previewStep(patch, 1)
        .dots.filter(({ voice }) => voice === 0)
        .map(({ dot, start }) => [dot, start]),
    ).toEqual([
      [3, 0.125],
      [4, 0.5],
      [5, 0.875],
    ])
  })

  it("starts every step from the first dots under Sync Voices", () => {
    patch.syncVoices = true
    expect(previewStep(patch, 1).voiceDots[0]).toBe(0)
    expect(stepNotes(patch, 1)[0].dot).toBe(0)
  })

  it("shows a step the sequence never reaches as it plays on its own", () => {
    patch.steps[1].state = "skip"
    expect(previewStep(patch, 1).voiceDots).toEqual([0, 0, 0, 0])
    expect(stepNotes(patch, 1)[0].dot).toBe(0)
  })
})

describe("previews kept to share", () => {
  let patch: PatchJSON
  let previews: StepPreviews

  // Edits made as the app makes them, sharing what they leave alone.
  const withStep = (
    patch: PatchJSON,
    index: number,
    changes: Partial<StepJSON>,
  ): PatchJSON => ({
    ...patch,
    steps: patch.steps.map((step, at) =>
      at === index ? { ...step, ...changes } : step,
    ),
  })
  const envelope = (cc: number, value: number): EnvelopeJSON => ({
    id: 1,
    cc,
    channel: 1,
    points: [{ time: 0, value }],
  })

  // Bar-long steps holding notes, voice 1 in 8ths and voice 2 at random, in
  // dotted quarters at a chance: where the voices are on step 3, and what
  // they play there, depends on everything before it.
  beforeEach(() => {
    patch = createDefaultPatch()
    patch.pace = "1bar"
    patch.steps = patch.steps.map((step, index) =>
      index < 4 ? { ...step, notes: [60 + index, 64 + index] } : step,
    )
    patch.voices = patch.voices.map((voice, index) =>
      index === 1
        ? {
            ...voice,
            enabled: true,
            pace: "4thD",
            rule: "random",
            pattern: voice.pattern.map((dot) => ({ ...dot, probability: 50 })),
          }
        : voice,
    )
    previews = new StepPreviews()
  })

  it("is the preview previewStep makes", () => {
    expect(previews.get(patch, 2)).toEqual(previewStep(patch, 2))
    expect(previews.get(patch, 2, { seed: 7, accentAmount: 30 })).toEqual(
      previewStep(patch, 2, { seed: 7, accentAmount: 30 }),
    )
  })

  it("hands back the same one for a patch no step hears differently", () => {
    const first = previews.get(patch, 2)
    const alike: PatchJSON[] = [
      { ...patch, name: "Renamed", tempo: 90 },
      {
        ...patch,
        modOuts: patch.modOuts.map((out) => ({ ...out, enabled: true })),
      },
      {
        ...patch,
        voices: patch.voices.map((voice) => ({ ...voice, program: 40 })),
      },
      // an envelope, and the same envelope redrawn, on a CC that drives
      // nothing, on a step that already counts toward the loop
      withStep(patch, 2, { envelopes: [envelope(1, 0)] }),
      withStep(patch, 2, { envelopes: [envelope(1, 127)] }),
    ]
    for (const each of alike) {
      expect(previews.get(each, 2)).toBe(first)
      // and it is truly what the step plays
      expect(previewStep(each, 2)).toEqual(first)
    }
    expect(previews.made).toBe(1)
  })

  it("makes a new one for any edit the step hears, on it or before it", () => {
    const first = previews.get(patch, 3)
    const heard: PatchJSON[] = [
      withStep(patch, 3, { notes: [70] }),
      // jumps, skips and rests on the way there
      withStep(patch, 0, {
        jump: {
          rule: { kind: "always" },
          probability: 100,
          dest: 2,
          normal: null,
        },
      }),
      withStep(patch, 1, { state: "skip" }),
      withStep(patch, 1, { state: "rest" }),
      { ...patch, direction: "random" },
      { ...patch, direction: "bwd" },
      // a step the sequence never reaches
      withStep(patch, 3, { state: "skip" }),
      { ...patch, syncVoices: true },
      {
        ...patch,
        voices: patch.voices.map((voice) => ({ ...voice, pace: "16th" })),
      },
      {
        ...patch,
        voices: patch.voices.map((voice) => ({ ...voice, transposeAmt: 7 })),
      },
    ]
    heard.forEach((each, index) => {
      expect(previews.get(each, 3)).toEqual(previewStep(each, 3))
      expect(previews.made).toBe(index + 2)
    })
    // an edit before the step that moves it along its patterns
    expect(previews.get(heard[1], 3).voiceDots).not.toEqual(first.voiceDots)
    // and back to where it started, found again or made again, as it was
    expect(previews.get(patch, 3)).toEqual(first)
  })

  it("follows the envelopes that drive a setting, and not the others", () => {
    patch.modulations = [
      {
        target: { kind: "voice", voice: 0, setting: "pace" },
        cc: 30,
        from: "4th",
        to: "8th",
      },
    ]
    // quarters rather than eighths across the step before
    const slow = withStep(patch, 1, { envelopes: [envelope(30, 0)] })
    const fast = withStep(patch, 1, { envelopes: [envelope(30, 127)] })
    const slowPreview = previews.get(slow, 3)
    const fastPreview = previews.get(fast, 3)
    expect(fastPreview).toEqual(previewStep(fast, 3))
    expect(fastPreview.voiceDots).not.toEqual(slowPreview.voiceDots)
    expect(previews.made).toBe(2)

    // one that drives nothing is not heard
    const other = withStep(fast, 1, {
      envelopes: [...fast.steps[1].envelopes, { ...envelope(1, 64), id: 2 }],
    })
    expect(previews.get(other, 3)).toBe(fastPreview)
  })

  it("follows the points that stretch a recorded loop", () => {
    // step 7 lies past the notes, so it plays on its own until an envelope
    // there, driving nothing, takes the loop to it
    const reached = withStep(patch, 7, { envelopes: [envelope(1, 64)] })
    expect(previews.get(patch, 7).voiceDots).toEqual([0, 0, 0, 0])
    expect(previews.get(reached, 7)).toEqual(previewStep(reached, 7))
    expect(previews.get(reached, 7).voiceDots[0]).toBe(8)
    // though an envelope with no points is no content
    const empty = withStep(patch, 7, {
      envelopes: [{ ...envelope(1, 64), points: [] }],
    })
    expect(previews.get(empty, 7).voiceDots).toEqual([0, 0, 0, 0])
  })

  it("keeps each step, seed and accent amount apart", () => {
    previews.get(patch, 1)
    previews.get(patch, 2)
    previews.get(patch, 2, { seed: 5 })
    previews.get(patch, 2, { accentAmount: 30 })
    expect(previews.made).toBe(4)
    previews.get(patch, 1)
    previews.get(patch, 2, { seed: 1, accentAmount: DEFAULT_ACCENT_AMOUNT })
    previews.get(patch, 2, { seed: 5 })
    previews.get(patch, 2, { accentAmount: 30 })
    expect(previews.made).toBe(4)
  })

  it("lets the least lately used go once it holds its fill", () => {
    const two = new StepPreviews(2)
    two.get(patch, 0)
    two.get(patch, 1)
    // step 0 used again, so step 1 is the one to go
    two.get(patch, 0)
    two.get(patch, 2)
    expect(two.made).toBe(3)
    two.get(patch, 0)
    expect(two.made).toBe(3)
    two.get(patch, 1)
    expect(two.made).toBe(4)
  })
})

describe("collisions between voices", () => {
  const note = (
    voice: 0 | 1 | 2 | 3,
    key: number,
    start: number,
    end: number,
    dot = 0,
  ): StepNote => ({ voice, note: key, velocity: 64, dot, start, end })

  it("finds voices sounding the same key at the same time", () => {
    expect(
      noteCollisions([
        note(0, 60, 0, 0.25),
        note(1, 60, 0.1, 0.3, 2),
        // another key, and the same key once the others have ended
        note(2, 64, 0, 0.25),
        note(2, 60, 0.5, 0.75),
      ]),
    ).toEqual([
      {
        note: 60,
        start: 0,
        end: 0.3,
        dots: [
          { voice: 0, dot: 0 },
          { voice: 1, dot: 2 },
        ],
      },
    ])
  })

  it("keeps separate collisions apart, in time order", () => {
    const found = noteCollisions([
      note(0, 60, 0.5, 0.75, 4),
      note(3, 60, 0.6, 0.8, 1),
      note(1, 67, 0, 0.25),
      note(2, 67, 0, 0.25),
    ])
    expect(found.map(({ note: key, start }) => [key, start])).toEqual([
      [67, 0],
      [60, 0.5],
    ])
  })

  it("chains a collision through each voice that joins it", () => {
    const [only, ...rest] = noteCollisions([
      note(0, 60, 0, 0.3),
      note(1, 60, 0.2, 0.5),
      note(2, 60, 0.45, 0.7),
    ])
    expect(rest).toEqual([])
    expect(only.dots.map(({ voice }) => voice)).toEqual([0, 1, 2])
    expect([only.start, only.end]).toEqual([0, 0.7])
  })

  it("is no collision when a voice strikes its own key again, or notes only touch", () => {
    expect(
      noteCollisions([
        note(0, 60, 0, 0.5, 0),
        note(0, 60, 0.5, 1, 1),
        // starts just as voice 1's ends
        note(1, 62, 0, 0.5),
        note(2, 62, 0.5, 1),
      ]),
    ).toEqual([])
  })

  it("counts a dot's ratchet hits once", () => {
    const [collision] = noteCollisions([
      note(0, 60, 0, 0.1, 3),
      note(0, 60, 0.1, 0.2, 3),
      note(1, 60, 0, 0.2, 0),
    ])
    expect(collision.dots).toEqual([
      { voice: 0, dot: 3 },
      { voice: 1, dot: 0 },
    ])
  })

  it("finds them in what a step plays", () => {
    const patch = createDefaultPatch()
    patch.pace = "4th"
    patch.steps[0].notes = [60]
    // two voices in step, on different channels, playing the one note
    patch.voices[1] = { ...patch.voices[1], enabled: true }
    // 8ths at half gate on a quarter-note step: two notes each, a rest
    // between, so two collisions
    expect(noteCollisions(stepNotes(patch, 0))).toEqual([
      {
        note: 60,
        start: 0,
        end: 0.25,
        dots: [
          { voice: 0, dot: 0 },
          { voice: 1, dot: 0 },
        ],
      },
      {
        note: 60,
        start: 0.5,
        end: 0.75,
        dots: [
          { voice: 0, dot: 1 },
          { voice: 1, dot: 1 },
        ],
      },
    ])
  })

  // Every pair of notes on a key compared, the collisions read straight
  // from the definition, for the sweep to agree with.
  const pairwise = (notes: StepNote[]): NoteCollision[] => {
    const collisions: NoteCollision[] = []
    for (const key of new Set(notes.map(({ note: each }) => each))) {
      const sounding = notes.filter(({ note: each }) => each === key)
      const group = sounding.map((_, index) => index)
      const root = (index: number): number =>
        group[index] === index ? index : root(group[index])
      sounding.forEach((a, i) => {
        sounding.forEach((b, j) => {
          if (
            j > i &&
            a.voice !== b.voice &&
            a.start < b.end &&
            b.start < a.end
          ) {
            group[root(j)] = root(i)
          }
        })
      })
      const members = new Map<number, StepNote[]>()
      sounding.forEach((each, index) => {
        members.set(root(index), [...(members.get(root(index)) ?? []), each])
      })
      for (const together of members.values()) {
        if (together.length < 2) {
          continue
        }
        const dots = new Map<string, VoiceDot>()
        for (const { voice, dot } of together) {
          dots.set(`${voice}:${dot}`, { voice, dot })
        }
        collisions.push({
          note: key,
          start: Math.min(...together.map(({ start }) => start)),
          end: Math.max(...together.map(({ end }) => end)),
          dots: [...dots.values()].sort(
            (a, b) => a.voice - b.voice || a.dot - b.dot,
          ),
        })
      }
    }
    return collisions.sort((a, b) => a.start - b.start || a.note - b.note)
  }

  it("agrees with every pair compared, on notes at random", () => {
    const rng = createRng(7)
    const pick = (count: number) => Math.floor(rng.next() * count)
    for (let trial = 0; trial < 500; trial++) {
      // on a coarse grid, so notes often start together, touch, or end as
      // they start
      const grid = 2 + pick(15)
      const notes = Array.from({ length: pick(40) }, () => {
        const start = pick(grid) / grid
        const end = Math.min(1, start + pick(4) / grid)
        return note(pick(4) as 0 | 1 | 2 | 3, 60 + pick(3), start, end, pick(6))
      })
      expect(noteCollisions(notes)).toEqual(pairwise(notes))
    }
  })

  it("agrees with every pair compared, on one key played densely", () => {
    const rng = createRng(3)
    // 32nd triplets with ratchets over a long step, each voice with its own
    // length, and some hits held across the next
    const notes: StepNote[] = []
    for (const voice of [0, 1, 2, 3] as const) {
      const hits = 96 * (voice + 1)
      for (let hit = 0; hit < hits; hit++) {
        const length = rng.next() < 0.1 ? 3 : 0.25 + 0.25 * voice
        notes.push(
          note(
            voice,
            60,
            hit / hits,
            Math.min(1, (hit + length) / hits),
            hit >> 2,
          ),
        )
      }
    }
    expect(noteCollisions(notes)).toEqual(pairwise(notes))
  })

  it("keeps notes that only touch apart when played densely", () => {
    // every voice striking the key on the same grid, each note ending as
    // the next starts: a collision a hit, of every voice
    const hits = 3072
    const notes = ([0, 1, 2, 3] as const).flatMap((voice) =>
      Array.from({ length: hits }, (_, hit) =>
        note(voice, 60, hit / hits, (hit + 1) / hits, hit >> 2),
      ),
    )
    const found = noteCollisions(notes)
    expect(found).toHaveLength(hits)
    expect(found[hits - 1]).toEqual({
      note: 60,
      start: (hits - 1) / hits,
      end: 1,
      dots: ([0, 1, 2, 3] as const).map((voice) => ({ voice, dot: 767 })),
    })
  })

  it("chains a dense collision through voices handing it on", () => {
    // two voices a half-hit apart, each note overlapping the other voice's
    // next: one collision from first to last
    const hits = 3072
    const notes = ([0, 1] as const).flatMap((voice) =>
      Array.from({ length: hits }, (_, hit) =>
        note(
          voice,
          60,
          (hit + voice / 2) / (hits + 1 / 2),
          (hit + 1 + voice / 2) / (hits + 1 / 2),
          hit,
        ),
      ),
    )
    const found = noteCollisions(notes)
    expect(found).toHaveLength(1)
    expect(found[0].dots).toHaveLength(2 * hits)
    expect([found[0].start, found[0].end]).toEqual([0, 1])
  })
})

describe("the sequencer's next round", () => {
  // quarter-note steps, a dotted-8th voice at a chance of each dot, so the
  // voice comes to each step at a different point, rolling as it goes
  const driftingPatch = () => {
    const patch = createDefaultPatch()
    patch.pace = "4th"
    patch.steps[0].notes = [60, 64]
    patch.steps[1].notes = [62, 65]
    patch.voices[0] = {
      ...patch.voices[0],
      enabled: true,
      pace: "8thD",
      rule: "random",
      pattern: patch.voices[0].pattern.map((dot) => ({
        ...dot,
        probability: 50,
      })),
    }
    return patch
  }

  it("is what the engine goes on to play, round after round", () => {
    const engine = new Engine(driftingPatch(), { seed: 9 })
    engine.start(0)
    for (let count = 0; count < 12; count++) {
      const round = playRound(
        new Engine(engine.getPatch(), { from: engine.snapshot() }),
      )
      const beat = engine.nextStepBeat
      // played live, a little at a time
      const played = []
      for (let to = beat; to < beat + round.length; to += 0.1) {
        played.push(...engine.render(to).events)
      }
      played.push(...engine.render(beat + round.length - 1e-9).events)
      expect(round.beat).toBe(beat)
      expect(round.notes.map(({ note, start }) => ({ note, start }))).toEqual(
        played
          .filter((event) => event.type === "noteOn" && event.beat >= beat)
          .map((event) => ({
            note: event.type === "noteOn" ? event.note : 0,
            start: (event.beat - beat) / round.length,
          })),
      )
    }
  })

  it("leaves the engine it plays on just before the round after", () => {
    const engine = new Engine(driftingPatch(), { seed: 9 })
    engine.start(0)
    const round = playRound(engine)
    expect(engine.nextStepBeat).toBe(round.beat + round.length)
    expect(playRound(engine).step).toBe(1)
  })

  // A round is played from the engine as it was, chances rolled, actions
  // held and voice selected; the patch it is played with is the one thing
  // left to compare.
  it("plays alike from anywhere in the sequence, in patches that preview alike", () => {
    const patch: PatchJSON = {
      ...driftingPatch(),
      transposeAmt: 5,
      modulations: [
        {
          target: { kind: "voice", voice: 0, setting: "pace" },
          cc: 30,
          from: "4th",
          to: "16th",
        },
      ],
    }
    // the second step ramps voice 1's pace, sends a CC driving nothing, and
    // may jump back
    patch.steps[1] = {
      ...patch.steps[1],
      jump: {
        rule: { kind: "always" },
        probability: 50,
        dest: 0,
        normal: null,
      },
      envelopes: [
        {
          id: 1,
          cc: 30,
          channel: 1,
          points: [
            { time: 0, value: 0 },
            { time: 1, value: 127 },
          ],
        },
        { id: 2, cc: 1, channel: 1, points: [{ time: 0, value: 64 }] },
      ],
    }
    patch.voices[1] = { ...patch.voices[1], enabled: true, pace: "16th" }
    const redrawn = (envelope: number, value: number): PatchJSON => ({
      ...patch,
      steps: patch.steps.map((step, index) =>
        index === 1
          ? {
              ...step,
              envelopes: step.envelopes.map((each, at) =>
                at === envelope
                  ? { ...each, points: [{ time: 0.5, value }] }
                  : each,
              ),
            }
          : step,
      ),
    })
    const alike: PatchJSON[] = [
      { ...patch, name: "Renamed", tempo: 61 },
      {
        ...patch,
        modOuts: patch.modOuts.map((out) => ({ ...out, enabled: true })),
      },
      {
        ...patch,
        voices: patch.voices.map((voice) => ({ ...voice, program: 12 })),
      },
      redrawn(1, 0),
      redrawn(1, 127),
    ]
    // the envelope driving the pace, which the comparison tells apart
    const heard = redrawn(0, 127)
    expect(previewsAlike(patch, heard)).toBe(false)

    const actions: Partial<EngineActions>[] = [
      { hold: true },
      { hold: false, sync: true },
      { sync: false, flip: true },
      { flip: false, transpose: true },
      { transpose: false },
    ]
    const engine = new Engine(patch, { seed: 3 })
    engine.start(0)
    let heardApart = 0
    for (let count = 0; count < 30; count++) {
      engine.setActions(actions[count % actions.length])
      engine.selectedVoice = (count % 2) as VoiceIndex
      const from = engine.snapshot()
      const playedWith = (each: PatchJSON) =>
        playRound(new Engine(each, { from, accentAmount: 30 }))
      const round = playedWith(patch)
      for (const each of alike) {
        expect(previewsAlike(patch, each)).toBe(true)
        expect(playedWith(each)).toEqual(round)
      }
      if (JSON.stringify(playedWith(heard)) !== JSON.stringify(round)) {
        heardApart++
      }
      playRound(engine)
    }
    // and what it does tell apart plays apart
    expect(heardApart).toBeGreaterThan(0)
  })
})

describe("a tied step auditioned alone", () => {
  it("has its tied note released at the end of the preview", () => {
    const patch = createDefaultPatch()
    patch.pace = "4th"
    patch.steps[0].notes = [60]
    patch.voices[0] = {
      ...patch.voices[0],
      enabled: true,
      pace: "4th",
      gate: 0.5,
      patternLength: 1,
      // the tie reaches into the next step, which the preview never plays
      pattern: patch.voices[0].pattern.map((dot) => ({
        ...dot,
        articulation: "tie",
      })),
    }
    patch.voices = patch.voices.map((voice, index) =>
      index === 0 ? voice : { ...voice, enabled: false },
    )

    const notes = stepEvents(patch, 0).filter(
      (event) => event.type === "noteOn" || event.type === "noteOff",
    )
    expect(notes).toEqual([
      { type: "noteOn", beat: 0, voice: 0, note: 60, velocity: 64, channel: 1 },
      { type: "noteOff", beat: 1, voice: 0, note: 60, channel: 1 },
    ])
  })
})
