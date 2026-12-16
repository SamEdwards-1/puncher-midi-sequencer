import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const docs = join(root, "site", "out")
const editor = join(root, "app", "dist")
const output = join(root, "dist", "publish")
const license = join(root, "LICENSE")

for (const path of [docs, editor, license]) {
  if (!existsSync(path)) throw new Error(`Missing publish input: ${path}`)
}

// Keep the cleanup scoped to this repository's generated publish directory.
if (relative(root, output) !== join("dist", "publish")) {
  throw new Error(`Unexpected publish directory: ${output}`)
}
rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
cpSync(docs, output, { recursive: true })
cpSync(editor, join(output, "edit"), {
  recursive: true,
  filter: (path) => !path.endsWith(".map"),
})
// The project's own licence goes out with every release, at the root and beside
// the editor's THIRD-PARTY-NOTICES.txt, which it refers to. It gets .txt here so
// that it is served as text rather than downloaded.
for (const dir of [output, join(output, "edit")]) {
  cpSync(license, join(dir, "LICENSE.txt"))
}
console.log(`Static site ready: ${output}`)
