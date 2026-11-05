import {
  CHORD_PROGRESSION_GROUPS,
  CHORD_PROGRESSIONS,
  GM_PROGRAMS,
  PACE_LABELS,
  PACES,
  RHYTHM_PRESET_GROUPS,
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
} from "@midiseq/core"
import { beforeAll, describe, expect, it } from "vitest"
import { paceLabel } from "../components/ui/PaceIcon"
import { SCALE_CHOICES, scaleNameLabel } from "../theory/scales"
import en from "./en"
import { format, templateParts } from "./format"
import { instrumentName } from "./instrument"
import localization, {
  docsPath,
  LANGUAGE_ALIASES,
  LANGUAGES,
  loadLanguage,
} from "./localization"
import { formatIn } from "./messages"

describe("format", () => {
  it("keeps French, Japanese, Slovak and Chinese help links in the editor language", () => {
    for (const language of ["fr", "ja", "sk", "zh-Hans"] as const) {
      const prefix = `/${language}`
      expect(docsPath(language, "/")).toBe(prefix)
      expect(docsPath(language, "/docs/voices")).toBe(`${prefix}/docs/voices`)
      expect(docsPath(language, "/docs/introduction#browser-support")).toBe(
        `${prefix}/docs/introduction#browser-support`,
      )
    }
    expect(docsPath("en", "/docs/voices")).toBe("/docs/voices")
  })
  it("fills in the blanks", () => {
    expect(
      format("en", "Fills steps {first}–{last} of {total}", {
        first: 1,
        last: 8,
        total: 16,
      }),
    ).toBe("Fills steps 1–8 of 16")
  })

  it("leaves a blank it isn't given", () => {
    expect(format("en", "Remove {name}")).toBe("Remove {name}")
  })

  it("picks a plural by the language's rules", () => {
    const notes = "{count, plural, one {# note} other {# notes}}"
    expect(format("en", notes, { count: 1 })).toBe("1 note")
    expect(format("en", notes, { count: 0 })).toBe("0 notes")
    expect(format("en", notes, { count: 4 })).toBe("4 notes")
    // French counts 0 as one
    expect(
      format("fr", "{n, plural, one {# note} other {# notes}}", { n: 0 }),
    ).toBe("0 note")
    const kroky = "{n, plural, one {# krok} few {# kroky} other {# krokov}}"
    expect(format("sk", kroky, { n: 1 })).toBe("1 krok")
    expect(format("sk", kroky, { n: 3 })).toBe("3 kroky")
    expect(format("sk", kroky, { n: 5 })).toBe("5 krokov")
  })

  it("prefers an exact match, and falls back to other", () => {
    const steps = "{n, plural, =0 {no steps} one {# step} other {# steps}}"
    expect(format("en", steps, { n: 0 })).toBe("no steps")
    expect(format("ja", steps, { n: 1 })).toBe("1 steps")
  })

  it("fills blanks inside a plural's branch", () => {
    const on = "{count, plural, one {On step {steps}} other {On steps {steps}}}"
    expect(format("en", on, { count: 2, steps: "5, 9" })).toBe("On steps 5, 9")
  })

  it("writes fractions with the language's decimal mark", () => {
    expect(format("en", "round {times}×", { times: 1.5 })).toBe("round 1.5×")
    expect(format("fr", "tour {times}×", { times: 1.5 })).toBe("tour 1,5×")
    expect(format("en", "{n} notes", { n: 1234 })).toBe("1234 notes")
    expect(format("en", "{n} samples", { n: 100000 })).toBe("100,000 samples")
    // in Latin digits, as every other number in the app is
    expect(format("fa", "{times}×", { times: 1.5 })).toBe("⁨1.5⁩×")
  })

  it("keeps a value whole in right-to-left text", () => {
    // isolated, "+3" can't come out "3+" among Persian words
    expect(format("fa", "{amount} نیم‌پرده", { amount: "+3" })).toBe(
      "⁨+3⁩ نیم‌پرده",
    )
    expect(format("en", "{amount} st", { amount: "+3" })).toBe("+3 st")
  })
})

describe("languages", () => {
  const pluralCategories = (language: string) =>
    new Set<string>(
      new Intl.PluralRules(language).resolvedOptions().pluralCategories,
    )

  describe.each(
    LANGUAGES.filter((language) => language !== "en"),
  )("%s", (language) => {
    let table: Record<string, string> = {}
    beforeAll(async () => {
      await loadLanguage(language)
      table = localization[language]
    })

    it("has every English key, and no others", () => {
      expect(Object.keys(table).sort()).toEqual(Object.keys(en).sort())
    })

    // A count the English only picks a plural by needn't be in a
    // language without plurals, but everything the English shows must be,
    // and nothing it isn't given.
    it("fills the same blanks as the English", () => {
      const wrong = Object.entries(en).filter(([key, english]) => {
        const given = templateParts(english)
        const used = templateParts(table[key])
        return (
          [...given.shown].some((name) => !used.shown.has(name)) ||
          [...used.names].some((name) => !given.names.has(name))
        )
      })
      expect(wrong.map(([key]) => key)).toEqual([])
    })

    it("chooses only between plurals the language has", () => {
      const categories = pluralCategories(language)
      const wrong = Object.entries(table).filter(([, text]) => {
        const { branches } = templateParts(text)
        return (
          (branches.size > 0 && !branches.has("other")) ||
          [...branches].some(
            (branch) => !branch.startsWith("=") && !categories.has(branch),
          )
        )
      })
      expect(wrong.map(([key]) => key)).toEqual([])
    })

    it("leaves nothing empty", () => {
      expect(
        Object.entries(table)
          .filter(([, text]) => text.trim() === "")
          .map(([key]) => key),
      ).toEqual([])
    })
  })

  // A preset's name key is built from its core id and read with an English
  // fallback (presetName), so the compiler can't catch a missing one: a new
  // preset without its key would show in English in every language.
  it.each(
    LANGUAGES,
  )("%s names every rhythm preset, group and section", async (language) => {
    await loadLanguage(language)
    const table: Record<string, string | undefined> = localization[language]
    const keys = [
      ...RHYTHM_PRESETS.map(({ id }) => `sequencer-preset-name-${id}`),
      ...RHYTHM_PRESET_GROUPS.map((group) => `sequencer-preset-group-${group}`),
      ...RHYTHM_PRESET_SECTIONS.map(
        ({ id }) => `sequencer-preset-section-${id}`,
      ),
    ]
    expect(keys.filter((key) => !table[key]?.trim())).toEqual([])
  })

  // these keys are built from the core's ids too, so the compiler can't catch
  // a progression added without its name
  it.each(
    LANGUAGES,
  )("every language names every progression and group: %s", async (language) => {
    await loadLanguage(language)
    const table: Record<string, string | undefined> = localization[language]
    const keys = [
      ...CHORD_PROGRESSIONS.map(
        ({ id }) => `sequencer-chord-progression-name-${id}`,
      ),
      ...CHORD_PROGRESSION_GROUPS.map(
        (group) => `sequencer-chord-progression-group-${group}`,
      ),
    ]
    expect(keys.filter((key) => !table[key]?.trim())).toEqual([])
  })

  // instrumentName builds the key from the program number and falls back to
  // the core's English, so a program added to the core without its key would
  // show in English in every language.
  it.each(
    LANGUAGES,
  )("%s names every General MIDI program", async (language) => {
    await loadLanguage(language)
    const table: Record<string, string | undefined> = localization[language]
    expect(
      GM_PROGRAMS.map((_, program) => `sequencer-gm-program-${program}`).filter(
        (key) => !table[key]?.trim(),
      ),
    ).toEqual([])
    // the English must say what the core does, as the webmcp tools do
    expect(
      GM_PROGRAMS.filter(
        (name, program) => instrumentName(localization.en, program) !== name,
      ),
    ).toEqual([])
  })

  // paceLabel builds a pace's name from parts, and scaleNameLabel looks the
  // common scales up; in English both must still say exactly what the core
  // and the scale library do, which the webmcp tools keep using.
  it("says paces and scales in English as the core and library do", () => {
    const say = formatIn("en")
    expect(
      PACES.filter((pace) => paceLabel(say, pace) !== PACE_LABELS[pace]),
    ).toEqual([])
    expect(
      SCALE_CHOICES.filter(
        (choice) => scaleNameLabel(choice.name, say) !== choice.label,
      ).map((choice) => choice.name),
    ).toEqual([])
  })

  it("says paces and common scales in the page's language (3.1.2)", async () => {
    await loadLanguage("fr")
    const say = formatIn("fr")
    expect(paceLabel(say, "8thD")).toBe("Croche pointée")
    expect(paceLabel(say, "4bar")).toBe("4 mesures")
    expect(scaleNameLabel("minor", say)).toBe("mineur")
  })

  it("knows each language by the browser's tags for it", () => {
    const languageOf = (tag: string) =>
      LANGUAGE_ALIASES.find(([alias]) => alias.test(tag))?.[1] ?? null
    expect(languageOf("en-US")).toBe("en")
    expect(languageOf("fr-CA")).toBe("fr")
    expect(languageOf("sk-SK")).toBe("sk")
    expect(languageOf("ja-JP")).toBe("ja")
    expect(languageOf("ko-KR")).toBe("ko")
    expect(languageOf("th-TH")).toBe("th")
    expect(languageOf("fa-IR")).toBe("fa")
    expect(languageOf("zh-CN")).toBe("zh-Hans")
    expect(languageOf("zh-Hans-HK")).toBe("zh-Hans")
    expect(languageOf("zh")).toBe("zh-Hans")
    expect(languageOf("zh-TW")).toBe(null)
    expect(languageOf("zh-Hant")).toBe(null)
    expect(languageOf("de-DE")).toBe(null)
  })
})
