import type { Metadata } from "next"
import { tagManagerId } from "../lib/config"
import { docs } from "../lib/docs"
import { SITE_LANGUAGES, segmentOf } from "../lib/i18n"
import "./globals.css"
import "@fontsource-variable/dm-sans"
import "@fontsource-variable/space-grotesk"
import "@fontsource/ibm-plex-mono/latin-400.css"
import "@fontsource/ibm-plex-mono/latin-500.css"

export const metadata: Metadata = {
  title: {
    default: "PUNCHER — Support & documentation",
    template: "%s · PUNCHER Support",
  },
  description:
    "Learn PUNCHER, the browser MIDI step sequencer. Guides to independent voices, conditional jumps, modulation, recording, and export.",
}

const themeScript = `(function(){try{var m=localStorage.getItem('puncher-docs-mode');document.documentElement.dataset.mode=m==='dark'||m==='light'?m:(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.dataset.skin='moss'}catch(e){}})()`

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

const languageScript = (slugs: string[]) =>
  `(${setLanguage.toString()})(${JSON.stringify(
    Object.fromEntries(
      SITE_LANGUAGES.filter((each) => each !== "en").map((each) => [
        segmentOf(each),
        each,
      ]),
    ),
  )},${JSON.stringify(slugs)})`

// Google Tag Manager's own loader, as its install instructions give it
const tagManagerScript = (id: string) =>
  `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
    >
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Fixed bootstrap code, no user input; sets the language and direction before first paint.
          dangerouslySetInnerHTML={{
            __html: languageScript(docs.map(({ slug }) => slug)),
          }}
        />
        {tagManagerId !== null && (
          <script
            // biome-ignore lint/security/noDangerouslySetInnerHtml: Google Tag Manager's fixed loader, no user input; as high in the head as it goes.
            dangerouslySetInnerHTML={{ __html: tagManagerScript(tagManagerId) }}
          />
        )}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Fixed bootstrap code, no user input; applies the saved theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {tagManagerId !== null && (
          <noscript>
            <iframe
              title="Google Tag Manager"
              src={`https://www.googletagmanager.com/ns.html?id=${tagManagerId}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        {children}
      </body>
    </html>
  )
}
