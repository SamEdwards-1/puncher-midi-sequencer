import assert from "node:assert/strict"
import { test } from "node:test"
import { docs, docsFor } from "./load-docs.mjs"

// Start the built site first. Override SITE_TEST_URL to use another port.
const base = process.env.SITE_TEST_URL || "http://localhost:3001"

// every language's home and guides; English at the root
const prefixes = ["", "/fr", "/ja", "/sk", "/zh-Hans", "/ko", "/th", "/fa"]

test("editor launch links keep the site language in the header, navigation and home", async () => {
  for (const prefix of prefixes) {
    const language = prefix.slice(1) || "en"
    for (const route of [prefix || "/", `${prefix}/docs/voices`, `${prefix}/docs/webmcp`]) {
      const html = await (await fetch(`${base}${route}`)).text()
      const launches = [...html.matchAll(/<a\b([^>]*class="(?:launch-link|nav-launch|primary-button)"[^>]*)>/g)]
      assert.equal(launches.length, 3, `${route}: header, navigation and home/mobile launch`)
      for (const [, attributes] of launches) {
        const href = attributes.match(/href="([^"]+)"/)?.[1].replaceAll("&amp;", "&")
        assert.equal(new URL(href, base).searchParams.get("lang"), language, `${route}: ${href}`)
      }
      for (const [, href] of html.matchAll(/href="(https:\/\/www\.punchermidi\.app\/edit\/[^\"]*)"/g)) {
        assert.equal(new URL(href.replaceAll("&amp;", "&")).searchParams.get("lang"), language, `${route}: inline editor link`)
      }
    }
  }
})

test("the main navigation has a translated accessible name in every site language", async () => {
  for (const prefix of prefixes.slice(1)) {
    const html = await (await fetch(`${base}${prefix}`)).text()
    const name = html.match(/<nav aria-label="([^"]*)" class="main-nav"/)?.[1]
    assert.ok(name && name !== "Main", `${prefix}: untranslated main navigation`)
  }
})

test("every guide serves its title, section anchors, and internal links", async () => {
  const routes = new Set(
    prefixes.flatMap((prefix) => [prefix || "/", ...docs.map(({ slug }) => `${prefix}/docs/${slug}`)]),
  )
  for (const route of routes) {
    const response = await fetch(`${base}${route}`)
    assert.equal(response.status, 200, route)
    const html = await response.text()
    assert.match(html, /<main[^>]*id="main"/)
    assert.match(html, /<h1[ >]/)
    const doc = docsFor(route.split("/")[1]).find(({ slug }) => route.endsWith(`/docs/${slug}`))
    if (doc) assert.ok(html.includes(doc.title.replaceAll("&", "&amp;")), `${route}: translated title`)
    for (const section of doc?.sections || []) assert.ok(html.includes(`id="${section.id}"`), `${route}#${section.id}`)
    for (const [, href] of html.matchAll(/href="(\/[^"?]*)"/g)) {
      if (href.startsWith("/_next") || href.startsWith("/icon.svg") || href === "/apple-icon.png" || href === "/edit") continue
      if (href.startsWith("/showcase/") && href.endsWith(".png")) {
        const image = await fetch(`${base}${href}`, { method: "HEAD" })
        assert.equal(image.status, 200, href)
        assert.match(image.headers.get("content-type") || "", /^image\/png/, href)
      } else {
        assert.ok(routes.has(href.split("#")[0]), `${route} links to unknown route ${href}`)
      }
    }
  }
})

test("unknown guide returns a real 404", async () => {
  assert.equal((await fetch(`${base}/docs/this-guide-does-not-exist`)).status, 404)
})

test("documented screenshots are served", async () => {
  const images = new Set(docs.flatMap(({ sections }) => sections.flatMap(({ image }) => image ? [image] : [])))
  for (const image of images) {
    const response = await fetch(`${base}/screenshots/${image}`)
    assert.equal(response.status, 200, image)
    assert.match(response.headers.get("content-type") || "", /image\/png/)
    await response.arrayBuffer()
  }
})
