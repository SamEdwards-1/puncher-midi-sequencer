import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { docsFor, translatedLanguages } from "./load-docs.mjs"
import { checkShowcase } from "../scripts/showcase.mjs"

const current = JSON.parse(readFileSync("content/showcase.json", "utf8"))
const media = readFileSync("public/showcase/" + current.media)
const previous = { ...current, tag: "v1.0.0", media: "older.png", copy: {} }

test("alternate screenshots cannot be missing, mis-sized or unlabeled", () => {
  for (const view of current.alternates ?? []) {
    assert.match(view.media, /^[a-z0-9-]+\.png$/)
    const bytes = readFileSync("public/showcase/" + view.media)
    checkShowcase(current.tag, true, { ...current, media: view.media }, bytes, null, media)
    for (const lang of ["en", ...translatedLanguages()]) {
      assert.ok(current.copy[lang].label.trim(), lang)
      assert.ok(view.copy[lang].label.trim(), lang)
      assert.ok(view.copy[lang].alt.trim(), lang)
    }
  }
})

test("a maintenance release keeps the last feature and its capture", () => {
  checkShowcase("v9.0.1", false, current, media, current, media)
  assert.throws(() => checkShowcase("v9.0.1", false, current, media, previous, media))
})

test("a featured release cannot reuse an old tag, renamed capture or placeholder", () => {
  assert.throws(() => checkShowcase("v9.0.0", true, current, media, previous, media))
  assert.throws(() => checkShowcase(current.tag, true, current, media, previous, media))
  assert.throws(() => checkShowcase(current.tag, true, current, Buffer.from("TODO"), previous, media))
  checkShowcase(current.tag, true, current, media, previous, Buffer.from("old"))
})

test("the showcase links to a real section and describes the media in every language", () => {
  for (const lang of ["en", ...translatedLanguages()]) {
    const doc = docsFor(lang).find(d => d.slug === current.guide)
    assert.ok(doc?.sections.some(s => s.id === current.section), lang)
    for (const key of ["title", "text", "alt"]) assert.ok(current.copy[lang][key].trim(), lang)
  }
})
