import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SiteChrome } from "../../components/site-chrome"
import {
  languageOfSegment,
  SITE_LANGUAGES,
  segmentOf,
  stringsFor,
} from "../../lib/i18n"

// every language but English, under its tag: /fr, /zh-hans
export function generateStaticParams() {
  return SITE_LANGUAGES.filter((each) => each !== "en").map((each) => ({
    lang: segmentOf(each),
  }))
}
export const dynamicParams = false

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>
}): Promise<Metadata> {
  const language = languageOfSegment((await params).lang) ?? "en"
  const t = stringsFor(language).meta
  return {
    // absolute, so the English template above doesn't wrap it too
    title: { absolute: t.title, template: t.titleTemplate },
    description: t.description,
  }
}

export default async function LanguageLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ lang: string }>
}) {
  const language = languageOfSegment((await params).lang)
  if (language === undefined) notFound()
  return <SiteChrome lang={language}>{children}</SiteChrome>
}
