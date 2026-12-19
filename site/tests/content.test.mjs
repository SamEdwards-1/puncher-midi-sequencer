import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { docs, docsFor, loadModule, translatedLanguages } from "./load-docs.mjs"

test("a guide saved with Windows line endings keeps its screenshot, caption and body", (t) => {
  const root = mkdtempSync(join(tmpdir(), "puncher-guide-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "content", "docs")
  mkdirSync(dir, { recursive: true })
  const lines = [
    "---", "title: Steps", "description: Edit a step", "group: Sequencer", "order: 1", "---",
    "## Select a step {#select}", "", "Click the step.", "", "![Selected step](/screenshots/grid.png)",
  ]
  writeFileSync(join(dir, "crlf.md"), lines.join("\r\n"))
  writeFileSync(join(dir, "lf.md"), lines.join("\n"))
  const loader = new URL("./load-docs.mjs", import.meta.url)
  const readSections = `
    import { docs } from ${JSON.stringify(loader.href)}
    console.log(JSON.stringify(Object.fromEntries(docs.map(doc => [doc.slug, doc.sections]))))
  `
  const output = execFileSync(process.execPath, ["--input-type=module", "--eval", readSections], {
    cwd: root, encoding: "utf8",
  })
  const { lf, crlf } = JSON.parse(output)
  assert.deepEqual(lf, [
    { id: "select", title: "Select a step", body: "Click the step.", image: "grid.png", caption: "Selected step" },
  ])
  assert.deepEqual(crlf, lf)
})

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
const LANGUAGES = ["fr", "ja", "sk", "zh-Hans", "ko", "th", "fa"]

test("production reuses translated guides while development picks up edits", (t) => {
  const root = mkdtempSync(join(tmpdir(), "puncher-translations-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const english = join(root, "content", "docs")
  const french = join(root, "content", "i18n", "fr")
  mkdirSync(english, { recursive: true })
  mkdirSync(french, { recursive: true })
  const guide = "---\ntitle: Steps\ndescription: Edit a step\ngroup: Sequencer\norder: 1\n---\n## Steps {#steps}\n"
  writeFileSync(join(english, "steps.md"), guide + "English")
  const loader = new URL("./load-docs.mjs", import.meta.url)
  const script = `
    import { writeFileSync } from "node:fs"
    import { docsFor } from ${JSON.stringify(loader.href)}
    const body = () => docsFor("fr")[0].sections[0].body
    const before = body()
    writeFileSync("content/i18n/fr/steps.md", ${JSON.stringify(guide)} + "Updated")
    console.log(JSON.stringify([before, body()]))
  `
  for (const mode of ["development", "production"]) {
    writeFileSync(join(french, "steps.md"), guide + "Original")
    const result = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
      cwd: root, encoding: "utf8", env: { ...process.env, NODE_ENV: mode },
    })
    assert.deepEqual(JSON.parse(result), ["Original", mode === "production" ? "Original" : "Updated"], mode)
  }
})

test("the inline language script redirects to known translations and sets direction before paint", async () => {
  const { languageScript } = await loadModule(new URL("../lib/languageScript.ts", import.meta.url))
  const script = languageScript(
    Object.fromEntries(LANGUAGES.map((language) => [language, language])),
    docs.map(({ slug }) => slug),
  )
  const run = (tag, chosen = null, path = "/docs/voices") => {
    const root = {}
    let redirect
    runInNewContext(script, {
      document: { documentElement: root },
      navigator: { language: tag },
      localStorage: { getItem: (key) => key === "puncher-docs-language" ? chosen : null },
      location: { pathname: path, search: "?from=help", hash: "#pattern-dots", replace: (url) => { redirect = url } },
    })
    return { root, redirect }
  }
  for (const [tag, language] of [
    ["fr-CA", "fr"], ["ja-JP", "ja"], ["sk-SK", "sk"],
    ["fa-IR", "fa"], ["th-TH", "th"], ["ko-KR", "ko"],
    ["zh", "zh-Hans"], ["zh-CN", "zh-Hans"], ["zh-Hans-HK", "zh-Hans"],
  ]) {
    assert.equal(run(tag).redirect, `/${language}/docs/voices?from=help#pattern-dots`, tag)
  }
  for (const tag of ["zh-Hant", "zh-TW", "zh-HK", "zh-MO"]) assert.equal(run(tag).redirect, undefined, tag)
  assert.equal(run("ja-JP", "en").redirect, undefined, "explicit English beats the browser")
  assert.equal(run("en-US", "fr").redirect, "/fr/docs/voices?from=help#pattern-dots")
  assert.deepEqual(run("en-US", null, "/fa/docs/voices").root, { lang: "fa", dir: "rtl" })
  assert.deepEqual(run("en-US", null, "/zh-Hans/docs/voices").root, { lang: "zh-Hans", dir: "ltr" })
})

test("every language has every guide, and nothing else", async () => {
  const locale = async (language) => (await loadModule(new URL(`../locales/${language}.ts`, import.meta.url))).default
  const shape = (value) => typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, shape(value[key])]))
    : typeof value
  const englishShape = shape(await locale("en"))
  assert.deepEqual([...translatedLanguages()].sort(), [...LANGUAGES].sort())
  for (const language of LANGUAGES) {
    assert.deepEqual(shape(await locale(language)), englishShape, `${language}: locale keys`)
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
        if (section.id === "preset-table") {
          const rhythmRows = (body) => body.split("\n")
            .filter((row) => row.startsWith("|") && row.includes("●"))
            .map((row) => row.split("|")[3].match(/[●○–](?:\s+[●○–])*/)?.[0].match(/[●○–]/g))
          assert.deepEqual(rhythmRows(section.body), rhythmRows(english.sections.find(({ id }) => id === "preset-table").body), `${where}: preset rhythms`)
        }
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
