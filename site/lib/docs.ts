import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { screenshots } from "./screenshots"

export type Section = {
  id: string
  title: string
  body: string
  image?: keyof typeof screenshots
  caption?: string
}
export type Doc = {
  slug: string
  title: string
  group: string
  description: string
  sections: Section[]
}

const contentDir = join(process.cwd(), "content", "docs")
// the guides in other languages, a folder each, named by language tag
const translationsDir = join(process.cwd(), "content", "i18n")

function parseDoc(
  filename: string,
  dir = contentDir,
): { doc: Doc; order: number } {
  const source = readFileSync(join(dir, filename), "utf8").replaceAll(
    "\r\n",
    "\n",
  )
  const frontmatter = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!frontmatter) throw new Error(`${filename}: missing frontmatter`)

  const metadata = Object.fromEntries(
    frontmatter[1].split("\n").map((line) => {
      const separator = line.indexOf(":")
      if (separator < 0)
        throw new Error(`${filename}: invalid frontmatter line: ${line}`)
      return [line.slice(0, separator), line.slice(separator + 1).trim()]
    }),
  )
  const { title, group, description } = metadata
  const order = Number(metadata.order)
  if (
    !title ||
    !group ||
    !description ||
    !Number.isInteger(order) ||
    order < 1
  ) {
    throw new Error(
      `${filename}: title, group, description, and positive order are required`,
    )
  }

  const markdown = frontmatter[2]
  const headings = [...markdown.matchAll(/^## (.+?) \{#([a-z0-9-]+)\}\s*$/gm)]
  if (!headings.length || markdown.slice(0, headings[0].index).trim()) {
    throw new Error(`${filename}: expected sections with explicit heading IDs`)
  }
  const sections = headings.map((heading, index): Section => {
    const start = heading.index + heading[0].length
    const end = headings[index + 1]?.index ?? markdown.length
    let body = markdown.slice(start, end).trim()
    const screenshot = body.match(
      /(?:^|\n\n)!\[([^\]\n]+)\]\(\/screenshots\/([a-z0-9-]+\.png)\)$/,
    )
    const section: Section = { id: heading[2], title: heading[1], body }
    if (screenshot) {
      body = body.slice(0, screenshot.index).trim()
      section.body = body
      section.image = screenshot[2] as keyof typeof screenshots
      section.caption = screenshot[1]
    }
    return section
  })

  return {
    order,
    doc: { slug: filename.slice(0, -3), title, group, description, sections },
  }
}

export const docs: Doc[] = readdirSync(contentDir)
  .filter((filename) => filename.endsWith(".md"))
  .map((filename) => parseDoc(filename))
  .sort((a, b) => a.order - b.order)
  .map(({ doc }) => doc)

// Static builds read the same guides for metadata, navigation and content.
// In development Markdown edits must be visible without restarting Next.
const translations =
  process.env.NODE_ENV === "production" ? new Map<string, Doc[]>() : null

/**
 * The guides as a language has them (content/i18n/<language>/<slug>.md):
 * the English ones' slugs, order and section IDs, with any guide not yet
 * translated in English.
 */
export const docsFor = (language: string): Doc[] => {
  const cached = translations?.get(language)
  if (cached) return cached
  const dir = join(translationsDir, language)
  if (language === "en" || !existsSync(dir)) return docs
  const guides = docs.map((doc) =>
    existsSync(join(dir, `${doc.slug}.md`))
      ? parseDoc(`${doc.slug}.md`, dir).doc
      : doc,
  )
  translations?.set(language, guides)
  return guides
}

/** The languages with guides of their own, by their folders' names. */
export const translatedLanguages = (): string[] =>
  existsSync(translationsDir)
    ? readdirSync(translationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
    : []
