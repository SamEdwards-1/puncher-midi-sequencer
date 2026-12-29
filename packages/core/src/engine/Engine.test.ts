import { beforeEach, describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { ScaleFit } from "../entities/scale"
import { PatchJSON, VoiceJSON } from "../entities/types"
import { Engine } from "./Engine"
import { EngineEvent, NoteOnEvent } from "./events"

const soloVoice = (patch: PatchJSON, overrides: Partial<VoiceJSON> = {}) => {
  patch.voices.forEach((voice, index) => {
    voice.enabled = index === 0
  })
  Object.assign(patch.voices[0], { pace: "4th", gate: 0.5 }, overrides)
  return patch
}

const notesOn = (events: EngineEvent[]) =>
  events.filter((e): e is NoteOnEvent => e.type === "noteOn").map((e) => e.note)

// a playhead move with Flip off, so the stored step is the grid position
const step = (beat: number, position: number, voiceDots: number[]) => ({
  type: "step",
  beat,
  position,
  step: position,
  voiceDots,
})

// what reaches MIDI, and the playhead, without the dots a display follows
const withoutDots = (events: EngineEvent[]) =>
  events.filter((e) => e.type !== "dot")

const dotsOf = (events: EngineEvent[], voice: number) =>
  events.flatMap((e) => (e.type === "dot" && e.voice === voice ? [e.dot] : []))

const voiceDotsOf = (events: EngineEvent[]) =>
  events.flatMap((e) => (e.type === "step" ? [e.voiceDots] : []))

const positions = (events: EngineEvent[]) =>
  events.filter((e) => e.type === "step").map((e) => e.position)

const beatsOf = (events: EngineEvent[], type: EngineEvent["type"]) =>
  events.filter((e) => e.type === type).map((e) => e.beat)

describe("Engine", () => {
  let patch: PatchJSON

  beforeEach(() => {
    patch = createDefaultPatch()
    patch.pace = "4th"
    soloVoice(patch)
    patch.steps[0].notes = [60]
    patch.steps[1].notes = [62]
  })

  it("plays one note per step and loops over the recorded steps", () => {
    const engine = new Engine(patch)
    engine.start(0)
    const events = withoutDots(engine.render(3.9).events)

    expect(events).toEqual([
      step(0, 0, [0, 0, 0, 0]),
      { type: "noteOn", beat: 0, voice: 0, note: 60, velocity: 64, channel: 1 },
      { type: "noteOff", beat: 0.5, voice: 0, note: 60, channel: 1 },
      step(1, 1, [1, 2, 2, 2]),
      { type: "noteOn", beat: 1, voice: 0, note: 62, velocity: 64, channel: 1 },
      { type: "noteOff", beat: 1.5, voice: 0, note: 62, channel: 1 },
      step(2, 0, [2, 4, 4, 4]),
      { type: "noteOn", beat: 2, voice: 0, note: 60, velocity: 64, channel: 1 },
      { type: "noteOff", beat: 2.5, voice: 0, note: 60, channel: 1 },
      step(3, 1, [3, 6, 6, 6]),
      { type: "noteOn", beat: 3, voice: 0, note: 62, velocity: 64, channel: 1 },
      { type: "noteOff", beat: 3.5, voice: 0, note: 62, channel: 1 },
    ])
  })

  describe("where each voice is on a step", () => {
    it("names the dot each voice plays first, which runs on without sync", () => {
      // voice 1 at 4ths plays a dot a step; the others, at 8ths, two
      const engine = new Engine(patch)
      engine.start(0)
      expect(voiceDotsOf(engine.render(2.9).events)).toEqual([
        [0, 0, 0, 0],
        [1, 2, 2, 2],
        [2, 4, 4, 4],
      ])
    })

    it("wraps at the pattern's length", () => {
      patch.voices[1].patternLength = 3
      const engine = new Engine(patch)
      engine.start(0)
      // 8ths through a three-dot pattern: 0, 2, 4 % 3, 6 % 3
      expect(
        voiceDotsOf(engine.render(3.9).events).map((dots) => dots[1]),
      ).toEqual([0, 2, 1, 0])
    })

    it("starts every voice at its first dot on every step with sync", () => {
      patch.syncVoices = true
      const engine = new Engine(patch)
      engine.start(0)
      expect(voiceDotsOf(engine.render(2.9).events)).toEqual([
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ])
    })

    it("marks every dot a voice reaches, sounding or not", () => {
      patch.voices[0].pattern[1].on = false
      patch.voices[0].patternLength = 3
      const engine = new Engine(patch)
      engine.start(0)
      const events = engine.render(4.9).events

      // quarter notes through a three-dot pattern, the silent dot included
      expect(dotsOf(events, 0)).toEqual([0, 1, 2, 0, 1])
      expect(events.flatMap((e) => (e.type === "dot" ? [e.beat] : []))).toEqual(
        [0, 1, 2, 3, 4],
      )
    })

    it("marks a dot before the note it plays", () => {
      const engine = new Engine(patch)
      engine.start(0)
      const types = engine
        .render(0.1)
        .events.filter((e) => e.type === "dot" || e.type === "noteOn")
        .map((e) => e.type)
      expect(types).toEqual(["dot", "noteOn"])
    })

    it("marks nothing for a disabled voice", () => {
      const engine = new Engine(patch)
      engine.start(0)
      // only voice 1 is enabled in these tests
      const voices = new Set(
        engine
          .render(3.9)
          .events.flatMap((e) => (e.type === "dot" ? [e.voice] : [])),
      )
      expect([...voices]).toEqual([0])
    })

    it("counts triplets onto the step they belong to", () => {
      // three 8th triplets to a quarter-note step, however long it runs
      patch.voices[0].pace = "8thT"
      const engine = new Engine(patch)
      engine.start(0)
      expect(
        voiceDotsOf(engine.render(4.9).events).map((dots) => dots[0]),
      ).toEqual([0, 3, 6, 9, 12])
    })

    it("names the dot a slow voice plays next, even steps away", () => {
      // a half-note voice ticks on every other quarter-note step
      patch.voices[0].pace = "2nd"
      const engine = new Engine(patch)
      engine.start(0)
      expect(
        voiceDotsOf(engine.render(3.9).events).map((dots) => dots[0]),
      ).toEqual([0, 1, 1, 2])
    })
  })

  it("plays each triplet once where a step starts, with sync", () => {
    // Added-up triplets once fell just short of the step, so the voice
    // ticked, then sync reset it and it ticked again on the step itself.
    patch.syncVoices = true
    patch.voices[0].pace = "8thT"
    patch.loop = { mode: "custom", end: 0 }
    const engine = new Engine(patch)
    engine.start(0)

    const onBeats = beatsOf(engine.render(2.9).events, "noteOn")
    expect(onBeats).toHaveLength(9)
    expect(new Set(onBeats).size).toBe(9)
    expect(onBeats.filter((beat) => Number.isInteger(beat))).toEqual([0, 1, 2])
  })

  it("continues across render windows without gaps or repeats", () => {
    const engine = new Engine(patch)
    engine.start(0)
    const windowed = [
      ...engine.render(0.75).events,
      ...engine.render(1.6).events,
      ...engine.render(3.9).events,
    ]

    const whole = new Engine(patch)
    whole.start(0)
    expect(windowed).toEqual(whole.render(3.9).events)
  })

  it("uses the lowest four notes, one for each voice", () => {
    patch.steps[0].notes = [48, 55, 60, 64, 72]
    patch.voices[0].rule = "up"
    // stay on the chord so the rule only sees the notes it can reach
    patch.loop = { mode: "custom", end: 0 }

    const engine = new Engine(patch)
    engine.start(0)
    expect(notesOn(engine.render(3.9).events)).toEqual([48, 55, 60, 64])
  })

  describe("step envelopes", () => {
    const ccs = (events: EngineEvent[]) =>
      events.flatMap((e) =>
        e.type === "cc" ? [{ beat: e.beat, value: e.value }] : [],
      )
    const envelope = (
      points: { time: number; value: number }[],
      overrides = {},
    ) => ({ id: 1, cc: 74, channel: 3, points, ...overrides })

    beforeEach(() => {
      patch.steps[0].envelopes = [envelope([{ time: 0, value: 100 }])]
    })

    it("sends a one-point envelope on landing, before that beat's notes", () => {
      const engine = new Engine(patch)
      engine.start(0)
      const events = withoutDots(engine.render(0.1).events)

      expect(events.slice(0, 3)).toEqual([
        step(0, 0, [0, 0, 0, 0]),
        {
          type: "cc",
          beat: 0,
          cc: 74,
          value: 100,
          channel: 3,
          output: "all",
          source: "step",
        },
        {
          type: "noteOn",
          beat: 0,
          voice: 0,
          note: 60,
          velocity: 64,
          channel: 1,
        },
      ])
      // and, holding still, nothing more
      expect(ccs(engine.render(0.9).events)).toEqual([])
    })

    it("sends on a rest but never on a skipped step", () => {
      patch.steps[0].state = "rest"
      const resting = new Engine(patch)
      resting.start(0)
      const restEvents = resting.render(0.1).events
      expect(restEvents.some((e) => e.type === "cc")).toBe(true)
      expect(restEvents.some((e) => e.type === "noteOn")).toBe(false)

      patch.steps[0].state = "skip"
      const skipping = new Engine(patch)
      skipping.start(0)
      expect(skipping.render(3.9).events.some((e) => e.type === "cc")).toBe(
        false,
      )
    })

    it("sends on its own channel, to every output", () => {
      patch.steps[0].envelopes = [
        envelope([{ time: 0, value: 10 }], { channel: 9 }),
      ]
      patch.voices[2].channel = 3

      const engine = new Engine(patch)
      engine.start(0)
      const cc = engine.render(0.1).events.find((e) => e.type === "cc")
      // the voices' own channels have nothing to do with it
      expect(cc).toMatchObject({ channel: 9, output: "all" })
    })

    it("follows its line across the step, sending each value as it changes", () => {
      // a quarter-note step rising by one every 48th of a beat
      patch.steps[0].envelopes = [
        envelope([
          { time: 0, value: 0 },
          { time: 1, value: 48 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      const sent = ccs(engine.render(0.999).events)

      expect(sent).toHaveLength(48)
      expect(sent.map((cc) => cc.value)).toEqual(
        Array.from({ length: 48 }, (_, k) => k),
      )
      expect(sent[24]).toEqual({ beat: 0.5, value: 24 })
    })

    it("sends nothing while the line is flat", () => {
      patch.steps[0].envelopes = [
        envelope([
          { time: 0, value: 20 },
          { time: 0.5, value: 20 },
          { time: 0.5, value: 90 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      // a jump halfway sends once, when it comes
      expect(ccs(engine.render(0.999).events)).toEqual([
        { beat: 0, value: 20 },
        { beat: 0.5, value: 90 },
      ])
    })

    it("holds the first point's value until it", () => {
      patch.steps[0].envelopes = [
        envelope([
          { time: 0.5, value: 30 },
          { time: 1, value: 30 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      expect(ccs(engine.render(0.999).events)).toEqual([{ beat: 0, value: 30 }])
    })

    it("keeps its timing on a longer step, holding the last value", () => {
      // drawn on a one-beat step, then the pace doubled
      patch.pace = "2nd"
      patch.steps[0].envelopes = [
        envelope([
          { time: 0, value: 0 },
          { time: 1, value: 96 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      const sent = ccs(engine.render(1.999).events)
      // it reaches the top at beat one, as it did, and says nothing after
      expect(sent.find((cc) => cc.beat === 0.5)?.value).toBe(48)
      expect(sent.at(-1)).toEqual({ beat: 1, value: 96 })
    })

    it("steps from value to value when it is stepped", () => {
      patch.steps[0].envelopes = [
        envelope(
          [
            { time: 0, value: 0 },
            { time: 0.5, value: 96 },
          ],
          { shape: "steps" },
        ),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      // nothing between: 0 on landing, 96 at the jump
      expect(ccs(engine.render(0.999).events)).toEqual([
        { beat: 0, value: 0 },
        { beat: 0.5, value: 96 },
      ])
    })

    it("plays only what fits a shorter step", () => {
      // drawn over two beats, then the pace halved
      patch.steps[0].envelopes = [
        envelope([
          { time: 0, value: 0 },
          { time: 2, value: 96 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      const sent = ccs(engine.render(0.999).events)
      // half the line: up to about 48 by the step's end, and no further
      expect(sent.find((cc) => cc.beat === 0.5)?.value).toBe(24)
      expect(Math.max(...sent.map((cc) => cc.value))).toBeLessThan(48)
    })

    it("starts again on every landing, even at the value it left", () => {
      patch.loop = { mode: "custom", end: 0 }
      const engine = new Engine(patch)
      engine.start(0)
      expect(ccs(engine.render(2.9).events)).toEqual([
        { beat: 0, value: 100 },
        { beat: 1, value: 100 },
        { beat: 2, value: 100 },
      ])
    })

    it("hears an envelope redrawn mid-step at once", () => {
      patch.pace = "1bar"
      const engine = new Engine(patch)
      engine.start(0)
      expect(ccs(engine.render(1).events)).toEqual([{ beat: 0, value: 100 }])

      const redrawn = structuredClone(patch)
      redrawn.steps[0].envelopes = [envelope([{ time: 0, value: 40 }])]
      engine.setPatch(redrawn)
      expect(ccs(engine.render(1.1).events)).toEqual([
        { beat: 1 + 1 / 48, value: 40 },
      ])
    })

    it("starts over each time round while Hold keeps the step", () => {
      patch.steps[0].envelopes = [
        envelope([
          { time: 0, value: 0 },
          { time: 1, value: 48 },
        ]),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      engine.render(0.5)
      engine.setActions({ hold: true })
      const later = ccs(engine.render(2.99).events)
      // the rest of the first step's line, then the whole of it twice more,
      // each round from its opening value
      expect(later.filter((cc) => cc.value === 0).map((cc) => cc.beat)).toEqual(
        [1, 2],
      )
      expect(later.find((cc) => cc.beat === 1.5)?.value).toBe(24)
      expect(later.find((cc) => cc.beat === 2.5)?.value).toBe(24)
      expect(later.at(-1)).toEqual({ beat: 2 + 47 / 48, value: 47 })

      // let go, the next step lands, and it has no envelope to start
      engine.setActions({ hold: false })
      expect(ccs(engine.render(3.9).events)).toEqual([])
    })

    it("sends nothing for an envelope without points", () => {
      patch.steps[0].envelopes = [envelope([])]
      const engine = new Engine(patch)
      engine.start(0)
      expect(ccs(engine.render(3.9).events)).toEqual([])
    })

    it("sends several envelopes in list order", () => {
      patch.steps[0].envelopes = [
        envelope([{ time: 0, value: 1 }], { id: 1, cc: 71 }),
        envelope([{ time: 0, value: 2 }], { id: 2, cc: 10 }),
      ]
      const engine = new Engine(patch)
      engine.start(0)
      expect(
        engine
          .render(0.1)
          .events.flatMap((e) => (e.type === "cc" ? [e.cc] : [])),
      ).toEqual([71, 10])
    })
  })

  describe("jumps", () => {
    it("takes the destination when the rule passes and the normal when it fails", () => {
      patch.steps[2].notes = [64]
      patch.steps[0].jump = {
        rule: { kind: "times", n: 1 },
        probability: 100,
        dest: 2,
        normal: null,
      }

      const engine = new Engine(patch)
      engine.start(0)
      // step 0 jumps to 2 on its first visit, then falls through to 1
      expect(positions(engine.render(5.9).events)).toEqual([0, 2, 0, 1, 2, 0])
    })

    it("walks back into the loop range from a destination outside it", () => {
      patch.loop = { mode: "custom", end: 1 }
      patch.steps[0].jump = {
        rule: { kind: "always" },
        probability: 100,
        dest: 40,
        normal: null,
      }

      const engine = new Engine(patch)
      engine.start(0)
      expect(positions(engine.render(2.9).events)).toEqual([0, 0, 0])
    })

    it("honours an explicit normal step", () => {
      patch.steps[3].notes = [65]
      patch.steps[0].jump = {
        rule: { kind: "every", n: 2 },
        probability: 100,
        dest: 1,
        normal: 3,
      }

      // the first visit of a 2:2 falls through, to the normal step
      const engine = new Engine(patch)
      engine.start(0)
      expect(positions(engine.render(1.1).events)).toEqual([0, 3])
    })

    it("takes a jump its rule passes only as often as its probability", () => {
      patch.steps[2].notes = [64]
      patch.steps[0].jump = {
        rule: { kind: "always" },
        probability: 25,
        dest: 2,
        normal: null,
      }

      const engine = new Engine(patch, { seed: 3 })
      engine.start(0)
      const visited = positions(engine.render(1200).events)
      const leaving = visited.filter((step) => step === 0).length
      const fallingThrough = visited.filter((step) => step === 1).length
      expect(fallingThrough / leaving).toBeCloseTo(0.75, 1)
    })
  })

  describe("actions", () => {
    it("hold freezes the step while the voice keeps playing", () => {
      const engine = new Engine(patch)
      engine.start(0)
      engine.render(0.1)
      engine.setActions({ hold: true })
      const held = engine.render(2.9).events

      expect(positions(held)).toEqual([])
      expect(notesOn(held)).toEqual([60, 60])

      // releasing hold resumes in phase rather than catching up
      engine.setActions({ hold: false })
      expect(positions(engine.render(3.1).events)).toEqual([1])
    })

    it("hold held from the start lands the first step and keeps it", () => {
      const engine = new Engine(patch)
      engine.setActions({ hold: true })
      engine.start(0)
      const held = engine.render(2.9).events

      expect(positions(held)).toEqual([0])
      expect(notesOn(held)).toEqual([60, 60, 60])

      engine.setActions({ hold: false })
      expect(positions(engine.render(3.1).events)).toEqual([1])
    })

    it("flip swaps the grid axes", () => {
      patch.steps[8].notes = [67]
      const engine = new Engine(patch)
      engine.setActions({ flip: true })
      engine.start(0)
      // position 1 reads stored step 8 when flipped
      const events = engine.render(1.1).events
      expect(events.filter((e) => e.type === "step")).toMatchObject([
        { position: 0, step: 0 },
        { position: 1, step: 8 },
      ])
      expect(notesOn(events)).toEqual([60, 67])
    })

    describe("one step order, flipped or not (#260)", () => {
      // 16 steps, 4 × 4, each holding its own note so what sounds names it
      const grid = () => {
        const flipped = createDefaultPatch()
        flipped.pace = "4th"
        soloVoice(flipped)
        flipped.size = 16
        flipped.loop = { mode: "all", end: 15 }
        flipped.steps.forEach((step, index) => {
          step.notes = [40 + index]
        })
        return flipped
      }
      const stepsOf = (events: EngineEvent[]) =>
        events.flatMap((e) => (e.type === "step" ? [e.step] : []))

      for (const flip of [false, true]) {
        it(`plays the steps it shows${flip ? ", down the columns with Flip" : ""}`, () => {
          const engine = new Engine(grid())
          engine.setActions({ flip })
          engine.start(0)
          const events = engine.render(15.9).events
          const order = flip
            ? [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15]
            : Array.from({ length: 16 }, (_, index) => index)
          expect(stepsOf(events)).toEqual(order)
          // the step each event names is the one whose note sounds
          expect(notesOn(events)).toEqual(order.map((step) => 40 + step))
        })
      }

      it("starts from the stored step selected, with Flip", () => {
        const engine = new Engine(grid())
        engine.setActions({ flip: true })
        engine.start(0, 1)
        expect(stepsOf(engine.render(2.1).events)).toEqual([1, 5, 9])
      })

      it("lands a queued step where the grid shows it, with Flip", () => {
        const engine = new Engine(grid())
        engine.setActions({ flip: true })
        engine.start(0)
        engine.render(0.1)
        engine.queueStep(6)
        expect(stepsOf(engine.render(2.1).events)).toEqual([6, 10])
      })

      it("jumps to the stored step a jump names, with Flip", () => {
        const flipped = grid()
        flipped.steps[0].jump = {
          rule: { kind: "times", n: 1 },
          probability: 100,
          dest: 2,
          normal: null,
        }
        const engine = new Engine(flipped)
        engine.setActions({ flip: true })
        engine.start(0)
        expect(stepsOf(engine.render(2.1).events)).toEqual([0, 2, 6])
      })

      // Flip reorders the loop and never changes which steps it holds.
      describe("within a loop shorter than the grid", () => {
        const looped = (end: number) => {
          const patch = grid()
          patch.loop = { mode: "custom", end }
          return patch
        }
        const played = (patch: PatchJSON, toBeat: number, from?: number) => {
          const engine = new Engine(patch)
          engine.setActions({ flip: true })
          engine.start(0, from ?? null)
          return stepsOf(engine.render(toBeat).events)
        }

        // The default patch loops its recorded steps: with the first row of
        // a 4 × 4 grid recorded, Flip played steps 1, 5, 9 and 13, and the
        // loop's 2, 3 and 4 never sounded.
        it("plays only the loop's steps when a short loop is flipped", () => {
          const recorded = grid()
          recorded.loop = { mode: "recorded", end: 0 }
          recorded.steps.forEach((step, index) => {
            if (index > 3) {
              step.notes = []
            }
          })
          expect(played(recorded, 7.9)).toEqual([0, 1, 2, 3, 0, 1, 2, 3])
        })

        for (const [end, order] of [
          [7, [0, 4, 1, 5, 2, 6, 3, 7]],
          // a row and a half: the columns past the half row are one deep
          [5, [0, 4, 1, 5, 2, 3]],
          [9, [0, 4, 8, 1, 5, 9, 2, 6, 3, 7]],
        ] as const) {
          it(`reads steps 1–${end + 1} column by column, then loops`, () => {
            const events = played(looped(end), order.length + 0.9)
            expect(events).toEqual([...order, order[0]])
          })
        }

        for (const direction of [
          "fwd",
          "bwd",
          "fwdbwd",
          "bwdfwd",
          "random",
          "random+",
        ] as const) {
          it(`stays in the loop going ${direction}`, () => {
            const patch = looped(5)
            patch.direction = direction
            const steps = played(patch, 47.9)
            expect(steps.every((step) => step <= 5)).toBe(true)
            if (!direction.startsWith("random")) {
              expect(new Set(steps)).toEqual(new Set([0, 1, 2, 3, 4, 5]))
            }
          })
        }

        it("goes down the columns from where it is when Flip comes on", () => {
          const engine = new Engine(looped(7))
          engine.start(0)
          expect(stepsOf(engine.render(2.1).events)).toEqual([0, 1, 2])
          // position 3 onward, flipped: 1–8 read 1 5 2 6 3 7 4 8
          engine.setActions({ flip: true })
          expect(stepsOf(engine.render(8.1).events)).toEqual([5, 2, 6, 3, 7, 0])
          engine.setActions({ flip: false })
          expect(stepsOf(engine.render(10.1).events)).toEqual([1, 2])
        })

        it("starts from and queues the stored steps named, with Flip", () => {
          expect(played(looped(7), 2.1, 5)).toEqual([5, 2, 6])
          // a step outside the loop starts the loop from its first
          expect(played(looped(7), 1.1, 12)).toEqual([0, 4])

          const engine = new Engine(looped(7))
          engine.setActions({ flip: true })
          engine.start(0)
          engine.render(0.1)
          engine.queueStep(6)
          expect(stepsOf(engine.render(2.1).events)).toEqual([6, 3])
        })
      })
    })

    it("Transpose transposes notes that start while it is held", () => {
      const engine = new Engine(patch)
      engine.start(0)
      expect(notesOn(engine.render(0.1).events)).toEqual([60])

      engine.setActions({ transpose: true })
      expect(notesOn(engine.render(1.1).events)).toEqual([62 + 12])

      engine.setActions({ transpose: false })
      expect(notesOn(engine.render(2.1).events)).toEqual([60])
    })

    describe("with a scale", () => {
      beforeEach(() => {
        // the scale's own fit is for importing and recording, so it is
        // set against the voice's and Transpose's to show it goes unused
        patch.scale = {
          tonic: 0,
          name: "major",
          steps: [0, 2, 4, 5, 7, 9, 11],
          fit: "ignore",
        }
      })
      const played = (seconds: number, transpose = false) => {
        const engine = new Engine(patch)
        engine.setActions({ transpose })
        engine.start(0)
        return notesOn(engine.render(seconds).events)
      }

      it("fits the notes a voice's transpose moves out of it as the voice says", () => {
        patch.voices[0].transposeAmt = 1
        const fitted = (fit: ScaleFit) => {
          patch.voices[0].transposeFit = fit
          return played(1.9)
        }
        // C# up to D, D# up to E
        expect(fitted("up")).toEqual([62, 64])
        expect(fitted("down")).toEqual([60, 62])
        expect(fitted("exclude")).toEqual([])
        expect(fitted("ignore")).toEqual([61, 63])
      })

      it("fits the notes Transpose moves out of it as the voice says", () => {
        // the sequencer's fit is for recording, so it is set against the
        // voice's to show it goes unused
        patch.transposeAmt = 3
        patch.transposeFit = "ignore"
        patch.voices[0].transposeFit = "up"
        // D# up to E, F stays
        expect(played(1.9, true)).toEqual([64, 65])
        patch.voices[0].transposeFit = "exclude"
        expect(played(1.9, true)).toEqual([65])
      })

      it("fits once the voice's transpose and Transpose have both moved it", () => {
        patch.voices[0].transposeAmt = 1
        patch.voices[0].transposeFit = "down"
        patch.transposeAmt = 1
        // C up two to D stays; D up two to E stays
        expect(played(1.9, true)).toEqual([62, 64])
        // up three: D# down to D, F stays
        patch.transposeAmt = 2
        expect(played(1.9, true)).toEqual([62, 65])
      })

      it("fits a voice's notes as it says when its transpose is 0", () => {
        patch.steps[0].notes = [61]
        const fitted = (fit: ScaleFit) => {
          patch.voices[0].transposeFit = fit
          return played(0.9)
        }
        expect(fitted("up")).toEqual([62])
        expect(fitted("down")).toEqual([60])
        expect(fitted("exclude")).toEqual([])
        expect(fitted("ignore")).toEqual([61])
      })

      it("lets a voice that ignores the scale play outside it", () => {
        patch.steps[0].notes = [61]
        patch.voices[0].transposeFit = "ignore"
        patch.transposeAmt = 2
        patch.transposeFit = "exclude"
        expect(played(0.9, true)).toEqual([63])
      })

      it("plays every note as written without a scale", () => {
        patch.scale = null
        patch.steps[0].notes = [61]
        patch.voices[0].transposeFit = "exclude"
        expect(played(0.9)).toEqual([61])
      })
    })

    describe("sync", () => {
      // a step every two beats; the voice arpeggiates a note a beat
      beforeEach(() => {
        patch.pace = "2nd"
        patch.steps[0].notes = [60, 64, 67]
        patch.steps[1].notes = [60, 64, 67]
        patch.voices[0].rule = "up"
      })

      it("plays the selected voice a note a step while it is held", () => {
        const engine = new Engine(patch)
        engine.setActions({ sync: true })
        engine.start(0)
        const events = engine.render(3.9).events
        expect(notesOn(events)).toEqual([60, 64])
        expect(beatsOf(events, "noteOn")).toEqual([0, 2])
        // the gate is the voice's gate of the sequencer's step
        expect(beatsOf(events, "noteOff")).toEqual([1, 3])
      })

      it("leaves the voices that aren't selected at their own pace", () => {
        const engine = new Engine(patch)
        engine.setActions({ sync: true })
        engine.selectedVoice = 1
        engine.start(0)
        expect(notesOn(engine.render(3.9).events)).toEqual([60, 64, 67, 60])
      })

      it("waits for the next step when it goes on in the middle of one", () => {
        const engine = new Engine(patch)
        engine.start(0)
        expect(notesOn(engine.render(0.9).events)).toEqual([60])
        engine.setActions({ sync: true })
        expect(beatsOf(engine.render(3.9).events, "noteOn")).toEqual([2])
      })

      it("picks the voice's own pace up again as soon as it lets go", () => {
        const engine = new Engine(patch)
        engine.setActions({ sync: true })
        engine.start(0)
        engine.render(2.1)
        engine.setActions({ sync: false })
        expect(beatsOf(engine.render(3.9).events, "noteOn")).toEqual([3])
      })

      it("keeps to the sequencer's pace while Hold keeps the step", () => {
        const engine = new Engine(patch)
        engine.setActions({ sync: true })
        engine.start(0)
        engine.render(0.1)
        engine.setActions({ hold: true })
        const held = engine.render(5.9).events
        expect(positions(held)).toEqual([])
        expect(beatsOf(held, "noteOn")).toEqual([2, 4])
      })
    })
  })

  it("sync voices restarts each voice's pattern and rule on every step", () => {
    patch.pace = "2nd"
    patch.syncVoices = true
    patch.steps[0].notes = [60, 64, 67]
    patch.steps[1].notes = [60, 64, 67]
    patch.voices[0].rule = "up"

    const engine = new Engine(patch)
    engine.start(0)
    // the sequencer advances every 2 beats, so the arpeggio restarts there
    expect(notesOn(engine.render(3.9).events)).toEqual([60, 64, 60, 64])
  })

  describe("pattern step options", () => {
    it("ratchets into evenly spaced hits", () => {
      patch.voices[0].pattern[0].ratchet = 3
      const engine = new Engine(patch)
      engine.start(0)
      const events = engine.render(0.9).events

      const round = (beats: number[]) =>
        beats.map((beat) => Math.round(beat * 1e6) / 1e6)

      expect(round(beatsOf(events, "noteOn"))).toEqual([0, 0.333333, 0.666667])
      // each hit keeps its own gate
      expect(round(beatsOf(events, "noteOff"))).toEqual([
        0.166667, 0.5, 0.833333,
      ])
    })

    it("accents up and down by the accent amount", () => {
      patch.voices[0].pattern[0].accent = "+"
      patch.voices[0].pattern[1].accent = "-"
      patch.voices[0].patternLength = 2

      const engine = new Engine(patch, { accentAmount: 20 })
      engine.start(0)
      const velocities = engine
        .render(1.1)
        .events.filter((e): e is NoteOnEvent => e.type === "noteOn")
        .map((e) => e.velocity)
      expect(velocities).toEqual([84, 44])
    })

    it("plays a dot's own velocity, with its accent on top, inside MIDI's range", () => {
      patch.voices[0].pattern[0].velocityOffset = 10
      patch.voices[0].pattern[1].velocityOffset = 10
      patch.voices[0].pattern[1].accent = "+"
      patch.voices[0].pattern[2].velocityOffset = 90
      patch.voices[0].pattern[3].velocityOffset = -90
      patch.voices[0].patternLength = 4

      const engine = new Engine(patch, { accentAmount: 20 })
      engine.start(0)
      const velocities = engine
        .render(3.1)
        .events.filter((e): e is NoteOnEvent => e.type === "noteOn")
        .map((e) => e.velocity)
      expect(velocities).toEqual([74, 94, 127, 1])
    })

    it("a hold on a dot fills its step, whatever the voice's gate", () => {
      patch.voices[0].gate = 0.5
      patch.voices[0].patternLength = 2
      patch.voices[0].pattern[0].articulation = "hold"

      const engine = new Engine(patch)
      engine.start(0)
      const events = engine.render(1.9).events

      // the next dot strikes again, its own note keeping the voice's gate
      expect(beatsOf(events, "noteOn")).toEqual([0, 1])
      expect(beatsOf(events, "noteOff")).toEqual([1, 1.5])
      // released right at the step's end, before the next note-on
      const atOne = events.filter(
        (e) => (e.type === "noteOn" || e.type === "noteOff") && e.beat === 1,
      )
      expect(atOne.map((e) => e.type)).toEqual(["noteOff", "noteOn"])
    })

    it("a hold fills each of a ratchet's hits", () => {
      patch.voices[0].gate = 0.5
      patch.voices[0].patternLength = 1
      patch.voices[0].pattern[0].articulation = "hold"
      patch.voices[0].pattern[0].ratchet = 2

      const engine = new Engine(patch)
      engine.start(0)
      const events = engine.render(0.9).events

      expect(beatsOf(events, "noteOn")).toEqual([0, 0.5])
      expect(beatsOf(events, "noteOff")).toEqual([0.5])
    })

    it("a tie on a dot keeps its note sounding until the next note starts", () => {
      // a short gate, which the tie overrides
      patch.voices[0].gate = 0.5
      patch.voices[0].patternLength = 2
      patch.voices[0].pattern[0].articulation = "tie"
      patch.pace = "2nd"
      patch.steps[0].notes = [60, 64]
      patch.voices[0].rule = "up"

      const engine = new Engine(patch)
      engine.start(0)
      const events = engine.render(1.1).events

      expect(
        events.filter((e) => e.type !== "step" && e.type !== "dot"),
      ).toEqual([
        {
          type: "noteOn",
          beat: 0,
          voice: 0,
          note: 60,
          velocity: 64,
          channel: 1,
        },
        {
          type: "noteOn",
          beat: 1,
          voice: 0,
          note: 64,
          velocity: 64,
          channel: 1,
        },
        { type: "noteOff", beat: 1, voice: 0, note: 60, channel: 1 },
      ])
    })

    it("skips a dot when probability or condition fails", () => {
      patch.voices[0].patternLength = 2
      patch.voices[0].pattern[1].condition = "2:2"
      patch.voices[0].pattern[1].probability = 100

      const engine = new Engine(patch)
      engine.start(0)
      // dot 1 only plays on its second visit
      expect(beatsOf(engine.render(3.9).events, "noteOn")).toEqual([0, 2, 3])
    })

    it("counts a loop that a dot had nothing to play on", () => {
      patch.voices[0].patternLength = 2
      patch.voices[0].pattern[1].condition = "2:2"
      patch.steps[1].notes = []

      const engine = new Engine(patch)
      engine.start(0)
      expect(beatsOf(engine.render(1.9).events, "noteOn")).toEqual([0])
      // the second loop is the one 2:2 plays on, notes or not the first time
      const edited = structuredClone(patch)
      edited.steps[1].notes = [62]
      engine.setPatch(edited)
      expect(beatsOf(engine.render(3.9).events, "noteOn")).toEqual([2, 3])
    })

    it("reads Last and Not last from the dot just before, even an off one", () => {
      patch.voices[0].patternLength = 3
      patch.voices[0].pattern[1].on = false
      const play = (condition: "last" | "notLast") => {
        const played = structuredClone(patch)
        played.voices[0].pattern[2].condition = condition
        const engine = new Engine(played)
        engine.start(0)
        return beatsOf(engine.render(2.9).events, "noteOn")
      }

      expect(play("last")).toEqual([0])
      expect(play("notLast")).toEqual([0, 2])
    })
  })

  it("keeps a dotted pace drifting against the straight grid", () => {
    patch.voices[0].pace = "4thD"
    const engine = new Engine(patch)
    engine.start(0)
    const beats = beatsOf(engine.render(3.9).events, "noteOn")

    // every note and a half, so it lands off the beat every other time
    expect(beats).toEqual([0, 1.5, 3])
  })

  it("queues a step for the next advance", () => {
    patch.steps[5].notes = [70]
    patch.loop = { mode: "all", end: 63 }

    const engine = new Engine(patch)
    engine.start(0)
    engine.render(0.1)
    engine.queueStep(5)
    expect(positions(engine.render(1.1).events)).toEqual([5])
    expect(positions(engine.render(2.1).events)).toEqual([6])
  })

  it("starts from a step it plays, or else from its first", () => {
    patch.loop = { mode: "custom", end: 7 }

    const from = (step: number) => {
      const engine = new Engine(patch)
      engine.start(0, step)
      return positions(engine.render(1.1).events)
    }

    expect(from(5)).toEqual([5, 6])
    // outside the loop range, it starts at the range's start
    expect(from(20)).toEqual([0, 1])
  })

  it("repeats exactly for a given seed and differs for another", () => {
    patch.direction = "random"
    patch.voices[0].rule = "random"
    patch.steps[0].notes = [60, 64, 67, 72]
    patch.loop = { mode: "custom", end: 7 }

    const run = (seed: number) => {
      const engine = new Engine(patch, { seed })
      engine.start(0)
      return engine.render(15.9).events
    }

    expect(run(7)).toEqual(run(7))
    expect(run(7)).not.toEqual(run(8))
  })

  it("plays on from a snapshot as it goes on itself, as often as asked", () => {
    patch.direction = "random"
    patch.voices[0].rule = "random"
    patch.voices[0].pattern[1].probability = 50
    patch.steps[0].notes = [60, 64, 67, 72]
    patch.loop = { mode: "custom", end: 7 }
    const engine = new Engine(patch, { seed: 7 })
    engine.start(0)
    engine.setActions({ transpose: true })
    engine.render(5.3)

    const snapshot = engine.snapshot()
    const copy = () => new Engine(patch, { from: snapshot }).render(15.9).events
    const played = copy()
    expect(played.length).toBeGreaterThan(0)
    // the snapshot is left as it was, for another copy to play on from
    expect(copy()).toEqual(played)
    expect(engine.render(15.9).events).toEqual(played)
  })

  it("releases sounding notes on stop", () => {
    patch.voices[0].gate = 1
    const engine = new Engine(patch)
    engine.start(0)
    engine.render(0.1)

    expect(engine.stop(0.5)).toEqual([
      { type: "noteOff", beat: 0.5, voice: 0, note: 60, channel: 1 },
    ])
    expect(engine.render(4).events).toEqual([])
  })

  it("emits enabled mod outs as CCs on each step", () => {
    patch.steps[19].notes = [64]
    const phase = patch.modOuts.find((m) => m.source === "phase")
    if (phase !== undefined) {
      phase.enabled = true
      phase.cc = 21
    }

    const engine = new Engine(patch)
    engine.start(0)
    const mods = engine
      .render(1.1)
      .events.filter((e) => e.type === "cc" && e.source === "mod")
    expect(mods).toMatchObject([
      { cc: 21, value: 0, beat: 0 },
      { cc: 21, value: Math.round((1 / 19) * 127), beat: 1 },
    ])
  })

  describe("time signatures (#457)", () => {
    it("lands a bar-paced step on the bar line after a change to 3/4, not a beat past it", () => {
      patch.pace = "1bar"
      patch.signatures = [{ bar: 2, numerator: 3, denominator: 4 }]
      const engine = new Engine(patch)
      engine.start(0)
      expect(beatsOf(engine.render(10).events, "step")).toEqual([0, 4, 7, 10])
    })

    it("plays a voice paced in bars a bar of 7/8 apart", () => {
      patch.signatures = [{ bar: 1, numerator: 7, denominator: 8 }]
      soloVoice(patch, { pace: "1bar" })
      const engine = new Engine(patch)
      engine.start(0)
      expect(beatsOf(engine.render(7).events, "dot")).toEqual([0, 3.5, 7])
    })

    it("keeps a note value's length whatever the signature", () => {
      patch.signatures = [{ bar: 1, numerator: 7, denominator: 8 }]
      const engine = new Engine(patch)
      engine.start(0)
      expect(beatsOf(engine.render(3).events, "step")).toEqual([0, 1, 2, 3])
    })
  })
})
