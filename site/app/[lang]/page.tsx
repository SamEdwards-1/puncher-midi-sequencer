import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { HomePage } from "../../components/home-page"
import { languageOfSegment, localized, SITE_LANGUAGES } from "../../lib/i18n"

export const metadata: Metadata = {
  alternates: {
    languages: Object.fromEntries(
      SITE_LANGUAGES.map((each) => [each, localized(each, "/")]),
    ),
  },
}

export default async function LanguageHome({
  params,
}: {
  params: Promise<{ lang: string }>
}) {
  const language = languageOfSegment((await params).lang)
  if (language === undefined) notFound()
  return <HomePage lang={language} />
}
