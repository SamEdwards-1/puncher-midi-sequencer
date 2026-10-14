import en, { type SiteStrings } from "../locales/en"
import fa from "../locales/fa"
import ko from "../locales/ko"
import th from "../locales/th"

// The languages the guides are written in (the editor speaks more: only
// these have guides, so the editor links to the guides in these alone), by the editor's tags for them,
// in the order the language menu lists them. English is at the root of the
// site, the rest under their tag: /ko/docs/voices, /fa/docs/voices.
export const SITE_LANGUAGES = ["en", "ko", "th", "fa"] as const

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]

// each by its own name, as someone looking for it would know it
export const LANGUAGE_NAMES: Record<SiteLanguage, string> = {
  en: "English",
  ko: "한국어",
  th: "ไทย",
  fa: "فارسی",
}

const strings: Record<SiteLanguage, SiteStrings> = {
  en,
  ko,
  th,
  fa,
}

export const stringsFor = (language: SiteLanguage) => strings[language]

/** The path segment a language lives under: "ko", "fa". */
export const segmentOf = (language: SiteLanguage) => language.toLowerCase()

export const languageOfSegment = (segment: string) =>
  SITE_LANGUAGES.find((language) => segmentOf(language) === segment)

/** A site path in a language: "/docs/voices" → "/ko/docs/voices". */
export const localized = (language: SiteLanguage, path: string) =>
  language === "en"
    ? path
    : path === "/"
      ? `/${segmentOf(language)}`
      : `/${segmentOf(language)}${path}`

/** The same page in English: "/ko/docs/voices" → "/docs/voices". */
export const unlocalized = (path: string) => {
  const [, first, ...rest] = path.split("/")
  return first !== undefined && languageOfSegment(first) !== undefined
    ? `/${rest.join("/")}`
    : path
}

/**
 * What runs two lines together where a phone drops the break between them.
 * Every language here spaces its phrases; a language that doesn't (Chinese,
 * Japanese) would return "" for itself.
 */
export const wordSpaceOf = (_language: SiteLanguage) => " "

/** Which way a language's text runs: Persian's from the right. */
export const directionOf = (language: SiteLanguage) =>
  language === "fa" ? "rtl" : "ltr"
