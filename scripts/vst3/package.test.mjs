import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { prepareStage, writeOutputs } from "./package.mjs"

const pkg = "Puncher-0.0.1-0123456789ab-win64"

function outputDir(t) {
  const out = mkdtempSync(join(tmpdir(), "puncher-package-"))
  t.after(() => rmSync(out, { recursive: true, force: true }))
  return out
}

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
