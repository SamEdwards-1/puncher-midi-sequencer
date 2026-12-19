/**
 * The page's language and direction, from its path, set before it's drawn
 * so Persian lays out right to left from the first paint. On an English
 * guide (or the home page), a reader who hasn't chosen English goes to the
 * same page in their language: the one chosen in this site's menu, else the
 * one chosen in the editor (the same site, so its settings are here), else
 * the browser's, its tag matched as the editor matches it. It runs as the
 * page's first script, so it stands alone: `segments` maps each path
 * segment to its language, and `slugs` are the guides there are.
 */
function setLanguage(segments: Record<string, string>, slugs: string[]) {
  try {
    const path = location.pathname.replace(/\/$/, "") || "/"
    const language = segments[path.split("/")[1]] || "en"
    const root = document.documentElement
    root.lang = language
    root.dir = language === "fa" ? "rtl" : "ltr"
    const known =
      path === "/" ||
      (path.startsWith("/docs/") && slugs.includes(path.slice(6)))
    if (language !== "en" || !known) return
    let chosen: string | null = null
    try {
      chosen =
        localStorage.getItem("puncher-docs-language") ||
        JSON.parse(localStorage.getItem("midiseq.settings") || "null")?.language
    } catch {}
    const tag = chosen || navigator.language || ""
    const aliases: [RegExp, string][] = [
      [/^fr\b/i, "fr"],
      [/^sk\b/i, "sk"],
      [/^ja\b/i, "ja"],
      [/^zh\b(?!-(hant|tw|hk|mo)\b)/i, "zh-Hans"],
      [/^ko\b/i, "ko"],
      [/^th\b/i, "th"],
      [/^fa\b/i, "fa"],
    ]
    const wanted = aliases.find(([alias]) => alias.test(tag))?.[1]
    if (wanted) {
      location.replace(
        `/${wanted}${path === "/" ? "" : path}${location.search}${location.hash}`,
      )
    }
  } catch {}
}

export const languageScript = (
  segments: Record<string, string>,
  slugs: string[],
) =>
  `(${setLanguage.toString()})(${JSON.stringify(segments)},${JSON.stringify(slugs)})`
