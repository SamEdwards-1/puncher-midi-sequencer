import {
  createDefaultPatternStep,
  MAX_PATTERN_LENGTH,
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
  rhythmPreset,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import en from "../../localize/en"
import fa from "../../localize/fa"
import fr from "../../localize/fr"
import ja from "../../localize/ja"
import ko from "../../localize/ko"
import sk from "../../localize/sk"
import th from "../../localize/th"
import zh from "../../localize/zh-Hans"
import { presetName, presetSectionName, readPattern } from "./presets"

describe("preset names", () => {
  const languages = { en, fr, sk, ja, ko, "zh-Hans": zh, th, fa }

  // that every language has every name is the localization test's
  it("says each name in English as the core table does", () => {
    expect(
      RHYTHM_PRESET_SECTIONS.map((section) =>
        presetSectionName(en, section.id),
      ),
    ).toEqual(["Percussion", "Melody"])
    // English says each as the table does
    for (const preset of RHYTHM_PRESETS) {
      expect(presetName(en, preset)).toBe(preset.name)
    }
  })

  it("keeps the proper nouns as they are", () => {
    const kept = ["tresillo", "bossa-nova", "cascara", "habanera"]
    for (const strings of Object.values(languages)) {
      for (const id of kept) {
        const preset = rhythmPreset(id)
        if (preset === undefined) throw new Error(id)
        expect(presetName(strings, preset)).toBe(preset.name)
      }
      for (const id of ["son-clave-3-2", "rumba-clave"]) {
        const preset = rhythmPreset(id)
        if (preset === undefined) throw new Error(id)
        expect(presetName(strings, preset)).toMatch(/clave/)
      }
    }
  })
})

// a voice whose dots are `dots`, x on and . off, padded to sixteen
const voice = (dots: string) => ({
  patternLength: dots.length,
  pattern: Array.from({ length: MAX_PATTERN_LENGTH }, (_, index) => ({
    ...createDefaultPatternStep(),
    on: dots[index] === "x",
  })),
})

describe("readPattern", () => {
  it("reads a rhythm that isn't Euclidean as its hits and length, turned 0", () => {
    expect(readPattern(voice("x..xx.x."))).toMatchObject({
      hits: 4,
      length: 8,
      rotate: 0,
      euclidean: false,
      preset: undefined,
    })
  })

  it("names the preset a Euclidean rhythm is", () => {
    // bossa nova is E(5, 16) started on its third hit
    const reading = readPattern(voice("x..x..x...x..x.."))
    expect(reading).toMatchObject({
      hits: 5,
      length: 16,
      rotate: 6,
      euclidean: true,
    })
    expect(reading.preset?.name).toBe("Bossa nova")
  })

  it("finds how far a Euclidean rhythm is turned", () => {
    // the tresillo x..x..x. turned by one
    expect(readPattern(voice("..x..x.x"))).toMatchObject({
      hits: 3,
      length: 8,
      rotate: 1,
      euclidean: true,
    })
  })

  it("keeps the turn last drawn where a rhythm repeats", () => {
    // E(4, 8) turned 2 is E(4, 8): the turn drawn stays, to step on from
    expect(readPattern(voice("x.x.x.x."), 2).rotate).toBe(2)
    // but not one that no longer gives the dots
    expect(readPattern(voice("x.x.x.x."), 1).rotate).toBe(0)
    expect(readPattern(voice("x.x.x.x."), 9).rotate).toBe(0)
  })
})
