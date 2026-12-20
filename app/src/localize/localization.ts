import en from "./en"

// every language the app speaks, by its BCP 47 tag, in the order the
// language picker lists them
export const LANGUAGES = [
  "en",
  "fr",
  "sk",
  "ja",
  "ko",
  "zh-Hans",
  "th",
  "fa",
] as const

export type Language = (typeof LANGUAGES)[number]

type Strings = typeof en

// Only English comes in the first download; the others load when they're
// first wanted (see loadLanguage), keeping the app's first download small.
const loaders: Record<Exclude<Language, "en">, () => Promise<Strings>> = {
  fr: () => import("./fr").then((m) => m.default),
  sk: () => import("./sk").then((m) => m.default),
  ja: () => import("./ja").then((m) => m.default),
  ko: () => import("./ko").then((m) => m.default),
  "zh-Hans": () => import("./zh-Hans").then((m) => m.default),
  th: () => import("./th").then((m) => m.default),
  fa: () => import("./fa").then((m) => m.default),
}

// Each language's strings, read as they're said: until a language has
// loaded, it says English.
const localization: Record<Language, Strings> = {
  en,
  fr: en,
  sk: en,
  ja: en,
  ko: en,
  "zh-Hans": en,
  th: en,
  fa: en,
}

export default localization

const loaded = new Set<Language>(["en"])

export const isLoaded = (language: Language) => loaded.has(language)

/** Fetches a language's strings into the table, once. */
export const loadLanguage = async (language: Language): Promise<void> => {
  if (language === "en" || loaded.has(language)) return
  localization[language] = await loaders[language]()
  loaded.add(language)
}

// The languages the support site has guides in (site/content/i18n); the
// rest of the editor's languages send readers to the English guides.
const GUIDE_LANGUAGES: readonly Language[] = ["fr", "ja", "sk", "zh-Hans", "ko", "th", "fa"]

/**
 * A page of the support site in a language: English at its root, the others
 * under their tag, as the site serves them ("/fa/docs/voices"). A language
 * without guides gets the English page.
 */
export const docsPath = (language: Language, path: string) =>
  GUIDE_LANGUAGES.includes(language)
    ? `/${language.toLowerCase()}${path === "/" ? "" : path}`
    : path

/** Which way a language's text runs: Persian's from the right. */
export const directionOf = (language: Language): "ltr" | "rtl" =>
  language === "fa" ? "rtl" : "ltr"

// each language by its own name, as someone looking for it would know it
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  fr: "Français",
  sk: "Slovenčina",
  ja: "日本語",
  ko: "한국어",
  "zh-Hans": "简体中文",
  th: "ไทย",
  fa: "فارسی",
}

// The browser's tags for each: "fr-CA" is French, "ja-JP" Japanese. Any
// Chinese but the Traditional (Hant, or Taiwan's, Hong Kong's or Macau's)
// is the Simplified; the Traditional falls back to English.
export const LANGUAGE_ALIASES: [RegExp, Language][] = [
  [/^en\b/i, "en"],
  [/^fr\b/i, "fr"],
  [/^sk\b/i, "sk"],
  [/^ja\b/i, "ja"],
  [/^ko\b/i, "ko"],
  [/^zh\b(?!-(hant|tw|hk|mo)\b)/i, "zh-Hans"],
  [/^th\b/i, "th"],
  [/^fa\b/i, "fa"],
]

/**
 * The language a setting means: the one chosen, or with none, the
 * browser's (or ?lang=ja's), as use-l10n picks it.
 */
export const resolveLanguage = (chosen: Language | null): Language => {
  if (chosen !== null) return chosen
  const asked =
    new URL(location.href).searchParams.get("lang") ?? navigator.language
  return (
    LANGUAGE_ALIASES.find(([alias]) => alias.test(asked))?.[1] ??
    (LANGUAGES.includes(asked as Language) ? (asked as Language) : "en")
  )
}
