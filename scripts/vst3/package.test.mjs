import assert from "node:assert/strict"
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { checkBundle } from "./package-check.mjs"
import { prepareStage, writeOutputs } from "./package.mjs"

const pkg = "Puncher-0.0.1-0123456789ab-win64"

function outputDir(t) {
  const out = mkdtempSync(join(tmpdir(), "puncher-package-"))
  t.after(() => rmSync(out, { recursive: true, force: true }))
  return out
}

test("the package gate allows the audition SoundFont only in the editor's web folder", async (t) => {
  const bundle = outputDir(t)
  const arch = join(bundle, "Contents", "x86_64-win")
  mkdirSync(arch, { recursive: true })
  // Minimal header for the x64 DLL check, no native build needed.
  const dll = Buffer.alloc(128)
  dll.write("MZ")
  dll.writeUInt32LE(64, 0x3c)
  dll.write("PE", 64)
  dll.writeUInt16LE(0x8664, 68)
  dll.writeUInt16LE(0x2000, 86)
  writeFileSync(join(arch, "PuncherDev.vst3"), dll)

  const font = "soundfonts/MuseScore_General-0.2.0.sf3"
  const resources = join(bundle, "Contents", "Resources")
  const addFont = (path) => {
    const file = join(resources, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, "")
    return file
  }
  addFont(`web/${font}`)
  assert.deepEqual((await checkBundle(bundle, "PuncherDev")).fails, [])
  for (const path of [font, `web/extra/${font}`, "web/soundfonts/other.sf3"]) {
    const file = addFont(path)
    const { fails } = await checkBundle(bundle, "PuncherDev")
    assert.ok(fails.some((failure) => failure.includes("SoundFont file")), path)
    rmSync(file)
  }
})

test("rebuilding a package preserves unrelated files and previous releases in --out", (t) => {
  const out = outputDir(t)
  const stage = prepareStage(out, pkg)
  writeFileSync(join(stage, "stale.txt"), "stale")
  writeFileSync(join(out, "notes.txt"), "keep")
  writeFileSync(join(out, "previous.zip"), "previous")
  assert.equal(prepareStage(out, pkg), stage)
  assert.equal(existsSync(join(stage, "stale.txt")), false)
  assert.equal(readFileSync(join(out, "notes.txt"), "utf8"), "keep")
  assert.equal(readFileSync(join(out, "previous.zip"), "utf8"), "previous")
})

test("rebuilding does not overwrite hard-linked backups of previous outputs", (t) => {
  const out = outputDir(t)
  const stage = prepareStage(out, pkg)
  const names = [`${pkg}.zip`, "SHA256SUMS.txt", "build-info.json"]
  // Open descriptors, like hard links, retain the original files after replacement.
  // This also works on filesystems where creating a hard link is forbidden.
  const originals = []
  try {
    for (const name of names) {
      writeFileSync(join(out, name), "previous")
      originals.push(openSync(join(out, name), "r"))
    }
    writeOutputs(out, stage, {})
    for (const file of originals) assert.equal(readFileSync(file, "utf8"), "previous")
  } finally {
    for (const file of originals) closeSync(file)
  }
})

test("checksums exclude unrelated archives and stale symbols when repacking", (t) => {
  const out = outputDir(t)
  const stage = prepareStage(out, pkg)
  const symbols = `${pkg}-symbols.zip`
  writeFileSync(join(out, symbols), "symbols")
  writeFileSync(join(out, "previous.zip"), "previous")
  const names = () => readFileSync(join(out, "SHA256SUMS.txt"), "utf8")
    .trim().split("\n").map((line) => line.split("  ")[1])
  writeOutputs(out, stage, {}, symbols)
  assert.deepEqual(names(), [symbols, `${pkg}.zip`])
  writeOutputs(out, stage, {})
  assert.deepEqual(names(), [`${pkg}.zip`])
})
