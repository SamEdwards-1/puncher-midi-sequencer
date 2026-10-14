import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { DocPage, docMetadata } from "../../../../components/doc-page"
import { docs } from "../../../../lib/docs"
import { languageOfSegment } from "../../../../lib/i18n"

// each guide in each language the layout above makes
export function generateStaticParams() {
  return docs.map(({ slug }) => ({ slug }))
}
export const dynamicParams = false

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>
}): Promise<Metadata> {
  const { lang, slug } = await params
  return docMetadata(languageOfSegment(lang) ?? "en", slug)
}

export default async function LanguageDocPage({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>
}) {
  const { lang, slug } = await params
  const language = languageOfSegment(lang)
  if (language === undefined) notFound()
  return <DocPage lang={language} slug={slug} />
}
