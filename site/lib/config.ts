import type { SiteLanguage } from "./i18n"

export const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.NODE_ENV === "production" ? "/edit" : "http://localhost:3000")

/** Carry the guide's language to the editor, keeping any query and fragment. */
export const appUrlFor = (language: SiteLanguage, url = appUrl) => {
  const [path, hash] = url.split("#", 2)
  const [base, query] = path.split("?", 2)
  const params = new URLSearchParams(query)
  params.set("lang", language)
  return `${base}?${params}${hash === undefined ? "" : `#${hash}`}`
}

// The Google Tag Manager container shared with the editor (see
// app/vite.config.ts). Only a production build loads it, so local visits
// aren't counted.
export const tagManagerId =
  process.env.NODE_ENV === "production" ? "GTM-TGX7SPN4" : null
