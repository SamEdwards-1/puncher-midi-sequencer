import { FC, PropsWithChildren, useEffect, useState } from "react"
import { useSettings } from "../../hooks/useSettings"
import {
  directionOf,
  isLoaded,
  Language,
  loadLanguage,
  resolveLanguage,
} from "../../localize/localization"
import {
  LocalizationContext,
  useCurrentLanguage,
} from "../../localize/useLocalization"

// The page says which language it's in, so that screen readers speak it
// and the browser picks Japanese or Chinese glyphs for the shared
// characters, and which way it runs, so Persian mirrors the layout.
const DocumentLanguage: FC = () => {
  const language = useCurrentLanguage()
  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = directionOf(language)
  }, [language])
  return null
}

// A language other than English loads when first wanted: until it has, the
// app keeps to the one it was in, or at the start, waits rather than flash
// English.
export const LocalizationProvider: FC<PropsWithChildren> = ({ children }) => {
  const { language, setLanguage } = useSettings()
  // A launch from the guides is an explicit choice, even if Settings saved
  // another language. Apply it once so the editor's picker still works.
  const [linkedLanguage, setLinkedLanguage] = useState<Language | null>(() =>
    new URL(location.href).searchParams.has("lang")
      ? resolveLanguage(null)
      : null,
  )
  const wanted = resolveLanguage(linkedLanguage ?? language)
  const [shown, setShown] = useState<Language | null>(() =>
    isLoaded(wanted) ? wanted : null,
  )

  useEffect(() => {
    if (linkedLanguage === null) return
    setLanguage(linkedLanguage)
    setLinkedLanguage(null)
  }, [linkedLanguage, setLanguage])

  useEffect(() => {
    let current = true
    loadLanguage(wanted)
      .catch(() => {})
      .then(() => {
        if (current) setShown(isLoaded(wanted) ? wanted : "en")
      })
    return () => {
      current = false
    }
  }, [wanted])

  if (shown === null) return null
  return (
    <LocalizationContext.Provider value={{ language: shown }}>
      <DocumentLanguage />
      {children}
    </LocalizationContext.Provider>
  )
}
