// Writes the third-party notices the shipped app and docs site owe their
// dependencies: every production package, grouped by identical licence text.
//
//   node scripts/generate-notices.mjs
//
// It reads package-lock.json, so run it after an install changes the lockfile.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const output = join(root, "app", "public", "THIRD-PARTY-NOTICES.txt")
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"))
  .packages

// Optional native binaries Next.js lists for image optimisation. The docs site
// is a static export, so none of them reaches a visitor.
const NOT_SHIPPED = /^node_modules\/@img\/sharp/

const find = (from, name) => {
  let dir = from
  for (;;) {
    const key = `${dir ? `${dir}/` : ""}node_modules/${name}`
    if (lock[key]) {
      return key
    }
    const at = dir.lastIndexOf("/node_modules/")
    if (at >= 0) {
      dir = dir.slice(0, at)
    } else if (dir) {
      dir = ""
    } else {
      return null
    }
  }
}

const shipped = new Set()
const visit = (key) => {
  if (shipped.has(key)) {
    return
  }
  shipped.add(key)
  const { dependencies, optionalDependencies } = lock[key]
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies })) {
    const next = find(key, name)
    if (next) {
      visit(next)
    }
  }
}
for (const workspace of ["app", "site"]) {
  for (const name of Object.keys(lock[workspace].dependencies ?? {})) {
    const key = find(workspace, name)
    if (key && !lock[key].link) {
      visit(key)
    }
  }
}

const LICENCE_FILE = /^(licen[sc]e|copying|notice)(\.|$)/i

const entry = (key) => {
  const dir = join(root, key)
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
  const repo = manifest.repository
  const url = typeof repo === "string" ? repo : repo?.url
  const texts = readdirSync(dir)
    .filter((file) => LICENCE_FILE.test(file))
    .sort()
    .map((file) => readFileSync(join(dir, file), "utf8").trim())
  return {
    name: manifest.name,
    version: manifest.version,
    licence: lock[key].license ?? manifest.license ?? "UNKNOWN",
    url: url?.replace(/^git\+/, "").replace(/\.git$/, ""),
    text: texts.join("\n\n"),
  }
}

const packages = [...shipped]
  .filter((key) => !NOT_SHIPPED.test(key) && existsSync(join(root, key)))
  .map(entry)
  .sort((a, b) => a.name.localeCompare(b.name))

const groups = new Map()
for (const pkg of packages) {
  const text = pkg.text || `(no licence file in the package; ${pkg.licence})`
  groups.set(text, [...(groups.get(text) ?? []), pkg])
}

const rule = "=".repeat(78)
const lines = [
  "THIRD-PARTY NOTICES",
  "",
  "midiseq includes the open-source packages below. Each is used under the",
  "licence shown, whose text follows its list of packages.",
  "",
  "LGPL-3.0: @breezystack/lamejs, the MP3 encoder, is a JavaScript port of the",
  "LAME encoder. It is kept in its own file in this app's assets so it can be",
  "replaced, and its source is at https://github.com/shijinyu/lamejs",
  "",
]
for (const [text, group] of groups) {
  lines.push(rule, "")
  for (const pkg of group) {
    lines.push(
      `${pkg.name}@${pkg.version} (${pkg.licence})${pkg.url ? ` ${pkg.url}` : ""}`,
    )
  }
  lines.push("", text, "")
}

// LGPL-3.0 is written as additions to GPL-3.0, so a recipient needs both. The
// lamejs package carries an FAQ in place of either text.
if (packages.some((pkg) => /LGPL/.test(pkg.licence))) {
  for (const name of ["LGPL-3.0", "GPL-3.0"]) {
    const text = readFileSync(join(root, "scripts", "licenses", `${name}.txt`))
    lines.push(rule, "", `The ${name} text, for the LGPL packages above`, "")
    lines.push(text.toString("utf8").trim(), "")
  }
}

// The built-in synth's SoundFont is fetched by scripts/fetch-soundfont.mjs
// rather than installed, so it has no package to list.
lines.push(
  rule,
  "",
  "MuseScore_General.sf3 0.2.0 (MIT) https://musescore.org",
  "",
  readFileSync(
    join(root, "scripts", "licenses", "MuseScore_General-LICENSE.md"),
    "utf8",
  ).trim(),
  "",
)

writeFileSync(output, `${lines.join("\n")}\n`)
console.log(
  `${packages.length} packages, ${groups.size} licence texts: ${output}`,
)
