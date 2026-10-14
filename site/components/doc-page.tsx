import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { appUrlFor } from "../lib/config"
import { docsFor } from "../lib/docs"
import {
  localized,
  SITE_LANGUAGES,
  type SiteLanguage,
  stringsFor,
} from "../lib/i18n"
import { Navigation } from "./navigation"
import { Screenshot } from "./screenshot"

/** A guide's title and description, and where it is in each language. */
export function docMetadata(lang: SiteLanguage, slug: string): Metadata {
  const doc = docsFor(lang).find((each) => each.slug === slug)
  return {
    title: doc?.title,
    description: doc?.description,
    alternates: {
      languages: Object.fromEntries(
        SITE_LANGUAGES.map((each) => [each, localized(each, `/docs/${slug}`)]),
      ),
    },
  }
}

/** A guide, in a language, with the guides around it. */
export function DocPage({ lang, slug }: { lang: SiteLanguage; slug: string }) {
  const docs = docsFor(lang)
  const doc = docs.find((each) => each.slug === slug)
  if (!doc) notFound()
  const t = stringsFor(lang).guide
  const guide = (each: string) => localized(lang, `/docs/${each}`)
  const position = docs.indexOf(doc)
  const previous = docs[position - 1]
  const next = docs[position + 1]
  return (
    <div className="docs-layout">
      <aside className="sidebar">
        <Navigation
          lang={lang}
          items={docs.map(({ slug, title, group }) => ({ slug, title, group }))}
        />
      </aside>
      <main id="main" className="doc-main" lang={lang}>
        <div className="doc-breadcrumb">
          <Link href={localized(lang, "/")}>
            {stringsFor(lang).header.support}
          </Link>
          <span>/</span>
          <span>{doc.group}</span>
        </div>
        <header className="doc-title">
          <p className="eyebrow">{doc.group}</p>
          <h1>{doc.title}</h1>
          <p>{doc.description}</p>
        </header>
        <details className="mobile-toc">
          <summary>{t.onThisPage}</summary>
          <nav aria-label={t.pageContents}>
            {doc.sections.map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                {section.title}
              </a>
            ))}
          </nav>
        </details>
        <article className="doc-article">
          {doc.sections.map((section) => (
            <section key={section.id} id={section.id}>
              <h2>
                <a href={`#${section.id}`}>
                  {section.title}
                  <span aria-hidden="true">#</span>
                </a>
              </h2>
              <div className="prose">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    // a link to another guide stays in this language
                    a: ({ href, children }) =>
                      href?.startsWith("/docs/") ? (
                        <Link href={localized(lang, href)}>{children}</Link>
                      ) : (
                        <a
                          href={
                            href?.startsWith(
                              "https://www.punchermidi.app/edit/",
                            )
                              ? appUrlFor(lang, href)
                              : href
                          }
                        >
                          {children}
                        </a>
                      ),
                    table: ({ children }) => (
                      <section
                        className="table-scroll"
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll this overflow region.
                        tabIndex={0}
                        aria-label={t.referenceTable(section.title)}
                      >
                        <table>{children}</table>
                      </section>
                    ),
                  }}
                >
                  {section.body}
                </Markdown>
              </div>
              {section.image && (
                <Screenshot
                  src={section.image}
                  lang={lang}
                  caption={section.caption || section.title}
                />
              )}
            </section>
          ))}
        </article>
        <nav aria-label={t.adjacentGuides} className="page-pagination">
          {previous ? (
            <Link href={guide(previous.slug)}>
              <span>
                <ArrowLeft size={14} className="flip-rtl" /> {t.previous}
              </span>
              <strong>{previous.title}</strong>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={guide(next.slug)} className="next">
              <span>
                {t.next} <ArrowRight size={14} className="flip-rtl" />
              </span>
              <strong>{next.title}</strong>
            </Link>
          )}
        </nav>
        <div className="doc-bottom">
          PUNCHER <span>/ {t.supportAndDocs}</span>
        </div>
      </main>
      <aside className="toc">
        <p>{t.onThisPage}</p>
        <nav aria-label={t.onThisPage}>
          {doc.sections.map((section) => (
            <a key={section.id} href={`#${section.id}`}>
              {section.title}
            </a>
          ))}
        </nav>
        <div className="toc-help">
          <span className="eyebrow">{t.needAHand}</span>
          <p>{t.signalPath}</p>
          <Link href={guide("troubleshooting")}>
            {t.troubleshooting} <ArrowUpRight size={13} className="flip-rtl" />
          </Link>
        </div>
      </aside>
    </div>
  )
}
