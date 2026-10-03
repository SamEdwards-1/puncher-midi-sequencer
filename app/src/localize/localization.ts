import en from "./en"

// every language the app speaks, by its BCP 47 tag, in the order the
// language picker lists them
export const LANGUAGES = ["en", "fr", "sk", "ja", "zh-Hans"] as const

export type Language = (typeof LANGUAGES)[number]

type Strings = typeof en

// Only English comes in the first download; the others load when they're
// first wanted (see loadLanguage), keeping the app's first download small.
const loaders: Record<Exclude<Language, "en">, () => Promise<Strings>> = {
  fr: () => import("./fr").then((m) => m.default),
  sk: () => import("./sk").then((m) => m.default),
  ja: () => import("./ja").then((m) => m.default),
  "zh-Hans": () => import("./zh-Hans").then((m) => m.default),
}

// Each language's strings, read as they're said: until a language has
// loaded, it says English.
const localization: Record<Language, Strings> = {
  en,
  fr: en,
  sk: en,
  ja: en,
  "zh-Hans": en,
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

// each language by its own name, as someone looking for it would know it
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  fr: "Français",
  sk: "Slovenčina",
  ja: "日本語",
  "zh-Hans": "简体中文",
}

// The browser's tags for each: "fr-CA" is French, "ja-JP" Japanese. Any
// Chinese but the Traditional (Hant, or Taiwan's, Hong Kong's or Macau's)
// is the Simplified; the Traditional falls back to English.
export const LANGUAGE_ALIASES: [RegExp, Language][] = [
  [/^en\b/i, "en"],
  [/^fr\b/i, "fr"],
  [/^sk\b/i, "sk"],
  [/^ja\b/i, "ja"],
  [/^zh\b(?!-(hant|tw|hk|mo)\b)/i, "zh-Hans"],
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
