import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { checkShowcase } from "../site/scripts/showcase.mjs"

const [tag, decision, last] = process.argv.slice(2)
assert.match(tag, /^v\d+\.\d+\.\d+$/)
assert.match(decision, /^(true|false)$/)
assert.match(last, /^v\d+\.\d+\.\d+$/)
const manifest = "site/content/showcase.json"
const file = (item) => "site/public/showcase/" + item.media
const current = JSON.parse(readFileSync(manifest))
const ref = "refs/tags/" + last
const git = (...args) => execFileSync("git", args, { maxBuffer: 100 * 1024 * 1024 })
const prior = (path) => git("show", ref + ":" + path)
// The first deployment of this section follows a release without a manifest.
const previous = git("ls-tree", ref, "--", manifest).length ? JSON.parse(prior(manifest)) : null
if (!previous && decision === "false") git("merge-base", "--is-ancestor", "refs/tags/" + current.tag, ref)
checkShowcase(tag, decision === "true", current, readFileSync(file(current)),
  previous, previous && prior(file(previous)))
