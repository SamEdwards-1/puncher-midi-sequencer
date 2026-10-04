import assert from "node:assert/strict"
import { existsSync, readdirSync } from "node:fs"
import { test } from "node:test"
import { docs, docsFor, translatedLanguages } from "./load-docs.mjs"

test("guide URLs and section anchors are unique and safe", () => {
  assert.equal(new Set(docs.map(({ slug }) => slug)).size, docs.length)
  for (const doc of docs) {
    assert.match(doc.slug, /^[a-z0-9-]+$/)
    assert.equal(new Set(doc.sections.map(({ id }) => id)).size, doc.sections.length)
    for (const section of doc.sections) assert.match(section.id, /^[a-z0-9-]+$/)
  }
})

test("guide references and screenshot files resolve", () => {
  for (const doc of docs) {
    for (const section of doc.sections) {
      if (section.image) {
        assert.ok(existsSync(new URL(`../public/screenshots/${section.image}`, import.meta.url)), `${doc.slug}: missing ${section.image}`)
        assert.ok(section.caption, `${doc.slug}: missing image description`)
      }
      for (const match of section.body.matchAll(/\]\(\/docs\/([a-z0-9-]+)(?:#([a-z0-9-]+))?\)/g)) {
        const target = docs.find(({ slug }) => slug === match[1])
        assert.ok(target, `${doc.slug}: broken guide ${match[1]}`)
        if (match[2]) assert.ok(target.sections.some(({ id }) => id === match[2]), `Broken anchor ${match[2]}`)
      }
    }
  }
})

// Each language's guides are the English ones translated: every guide, the
// same sections in the same order, the same screenshots, and links that
// still lead somewhere.
const LANGUAGES = ["fr", "sk", "ja", "ko", "zh-Hans", "th", "fa"]

test("every language has every guide, and nothing else", () => {
  assert.deepEqual([...translatedLanguages()].sort(), [...LANGUAGES].sort())
  for (const language of LANGUAGES) {
    const files = readdirSync(new URL(`../content/i18n/${language}/`, import.meta.url)).filter((name) => name.endsWith(".md"))
    assert.deepEqual(files.map((name) => name.slice(0, -3)).sort(), docs.map(({ slug }) => slug).sort(), language)
  }
})

test("translated guides keep the English sections, screenshots and links", () => {
  for (const language of LANGUAGES) {
    const translated = docsFor(language)
    for (const [index, doc] of translated.entries()) {
      const english = docs[index]
      const where = `${language}/${doc.slug}`
      assert.equal(doc.slug, english.slug, where)
      assert.deepEqual(doc.sections.map(({ id }) => id), english.sections.map(({ id }) => id), `${where}: section IDs`)
      assert.deepEqual(doc.sections.map(({ image }) => image), english.sections.map(({ image }) => image), `${where}: screenshots`)
      for (const section of doc.sections) {
        if (section.image) assert.ok(section.caption, `${where}#${section.id}: missing image description`)
        for (const match of section.body.matchAll(/\]\(\/docs\/([a-z0-9-]+)(?:#([a-z0-9-]+))?\)/g)) {
          const target = docs.find(({ slug }) => slug === match[1])
          assert.ok(target, `${where}: broken guide ${match[1]}`)
          if (match[2]) assert.ok(target.sections.some(({ id }) => id === match[2]), `${where}: broken anchor ${match[2]}`)
        }
      }
    }
  }
})
