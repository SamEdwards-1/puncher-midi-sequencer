import { docsFor } from "../lib/docs"
import { type SiteLanguage, stringsFor } from "../lib/i18n"
import { Header } from "./header"
import { ScrollingMark } from "./scrolling-mark"

/** What every page has around it, in its language: the header and search. */
export function SiteChrome({
  lang,
  children,
}: {
  lang: SiteLanguage
  children: React.ReactNode
}) {
  const index = docsFor(lang).map(
    ({ slug, title, description, group, sections }) => ({
      slug,
      title,
      description,
      group,
      sections: sections.map(({ id, title, body }) => ({ id, title, body })),
    }),
  )
  return (
    <>
      <a href="#main" className="skip-link">
        {stringsFor(lang).header.skipToContent}
      </a>
      <Header index={index} lang={lang} />
      <ScrollingMark />
      {children}
    </>
  )
}
