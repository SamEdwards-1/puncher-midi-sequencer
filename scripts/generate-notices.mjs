// Writes the third-party notices the shipped app and docs site owe their
// dependencies: every production package, grouped by identical licence text.
//
//   node scripts/generate-notices.mjs
//
// It walks the installed packages from the app's and site's production
// dependencies, so run it after a `ppnpm install` that changes the lockfile.
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const output = join(root, "app", "public", "THIRD-PARTY-NOTICES.txt")

// Optional native binaries Next.js lists for image optimisation, and what only
// they depend on. The docs site is a static export, so none of them reaches a
// visitor.
const NOT_SHIPPED = /^@img\/sharp/

const manifestOf = (dir) =>
  JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))

// Node's own lookup: the nearest node_modules/<name> from a package's real
// directory up. In pnpm's layout that finds a package's dependencies beside
// it, in node_modules/.pnpm/<package>@<version>/node_modules.
const find = (from, name) => {
  let dir = from
  for (;;) {
    const candidate = join(dir, "node_modules", name)
    if (existsSync(join(candidate, "package.json"))) {
      return realpathSync(candidate)
    }
    const parent = dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
}

const shipped = new Set()
const visit = (dir) => {
  const { name, dependencies, optionalDependencies } = manifestOf(dir)
  if (shipped.has(dir) || NOT_SHIPPED.test(name)) {
    return
  }
  shipped.add(dir)
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies })) {
    const next = find(dir, name)
    if (next) {
      visit(next)
    }
  }
}
for (const workspace of ["app", "site"]) {
  const from = join(root, workspace)
  for (const name of Object.keys(manifestOf(from).dependencies ?? {})) {
    const dir = find(from, name)
    // Workspace packages, such as @midiseq/core, are this repository's own.
    if (dir?.includes(`${sep}node_modules${sep}`)) {
      visit(dir)
    }
  }
}

const LICENCE_FILE = /^(licen[sc]e|copying|notice)(\.|$)/i

const entry = (dir) => {
  const manifest = manifestOf(dir)
  const repo = manifest.repository
  const url = typeof repo === "string" ? repo : repo?.url
  const texts = readdirSync(dir)
    .filter((file) => LICENCE_FILE.test(file))
    .sort()
    .map((file) => readFileSync(join(dir, file), "utf8").trim())
  const licence = manifest.license?.type ?? manifest.license ?? "UNKNOWN"
  return {
    name: manifest.name,
    version: manifest.version,
    licence,
    url: url?.replace(/^git\+/, "").replace(/\.git$/, ""),
    text: texts.join("\n\n"),
  }
}

const packages = [...shipped]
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
