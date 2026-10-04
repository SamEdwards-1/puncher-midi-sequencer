import type { Metadata } from "next"
import { DocPage, docMetadata } from "../../../../components/doc-page"
import { docs } from "../../../../lib/docs"

export function generateStaticParams() {
  return docs.map(({ slug }) => ({ slug }))
}
export const dynamicParams = false

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  return docMetadata("en", (await params).slug)
}

export default async function EnglishDocPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  return <DocPage lang="en" slug={(await params).slug} />
}
