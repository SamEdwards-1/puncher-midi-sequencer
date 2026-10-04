import en, { type SiteStrings } from "../locales/en"
import fa from "../locales/fa"
import fr from "../locales/fr"
import ja from "../locales/ja"
import ko from "../locales/ko"
import sk from "../locales/sk"
import th from "../locales/th"
import zhHans from "../locales/zh-Hans"

// The languages the guides are written in, by the editor's tags for them,
// in the order the language menu lists them. English is at the root of the
// site, the rest under their tag: /fr/docs/voices, /zh-hans/docs/voices.
export const SITE_LANGUAGES = [
  "en",
  "fr",
  "sk",
  "ja",
  "ko",
  "zh-Hans",
  "th",
  "fa",
] as const

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]

// each by its own name, as someone looking for it would know it
export const LANGUAGE_NAMES: Record<SiteLanguage, string> = {
  en: "English",
  fr: "Français",
  sk: "Slovenčina",
  ja: "日本語",
  ko: "한국어",
  "zh-Hans": "简体中文",
  th: "ไทย",
  fa: "فارسی",
}

const strings: Record<SiteLanguage, SiteStrings> = {
  en,
  fr,
  sk,
  ja,
  ko,
  "zh-Hans": zhHans,
  th,
  fa,
}

export const stringsFor = (language: SiteLanguage) => strings[language]

/** The path segment a language lives under: "fr", "zh-hans". */
export const segmentOf = (language: SiteLanguage) => language.toLowerCase()

export const languageOfSegment = (segment: string) =>
  SITE_LANGUAGES.find((language) => segmentOf(language) === segment)

/** A site path in a language: "/docs/voices" → "/fr/docs/voices". */
export const localized = (language: SiteLanguage, path: string) =>
  language === "en"
    ? path
    : path === "/"
      ? `/${segmentOf(language)}`
      : `/${segmentOf(language)}${path}`

/** The same page in English: "/fr/docs/voices" → "/docs/voices". */
export const unlocalized = (path: string) => {
  const [, first, ...rest] = path.split("/")
  return first !== undefined && languageOfSegment(first) !== undefined
    ? `/${rest.join("/")}`
    : path
}

/**
 * What runs two lines together where a phone drops the break between them:
 * nothing in Chinese, which doesn't space its words, else a space.
 */
export const wordSpaceOf = (language: SiteLanguage) =>
  language === "zh-Hans" ? "" : " "

/** Which way a language's text runs: Persian's from the right. */
export const directionOf = (language: SiteLanguage) =>
  language === "fa" ? "rtl" : "ltr"
