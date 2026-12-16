// Release and package gates for the VST3 plug-in (#432). Mechanical proof,
// from the built files, that what we would hand a user is:
//   1. VST3 only: the build's out/ folder and the package hold one `.vst3`
//      bundle and no other plug-in format (VST2 .dll, AU .component, AAX
//      .aaxplugin, CLAP .clap, standalone .exe/.app);
//   2. a valid Windows VST3 bundle: Contents/x86_64-win/<name>.vst3 is an
//      x64 PE DLL, Contents/Resources/ exists, moduleinfo.json (when the SDK
//      tool wrote one) parses, and nothing else sits in the arch folder;
//   3. release-configured: the dev bridge probe is not in the DLL (strings),
//      the version resource matches config.h, and symbols are outside the
//      bundle;
//   4. free of audio-render and export payload, and of any SoundFont or
//      synth but the step auditions' own (#466): every file and every
//      sourcemap'd module goes through app/scripts/pluginBundleCheck.ts, the
//      same rules the editor build enforces (#425).
//
// Imported by build.mjs --release and package.mjs; also a CLI for CI:
//   node scripts/vst3/package-check.mjs                     # plugin/build/release
//   node scripts/vst3/package-check.mjs --package <staged package dir>
// Exit 0 = pass (known release blockers are reported, see below), 1 = fail.
//
// ENFORCED: dev-only markers that fail the release if found in the DLL or its
// PDB: the bridge probe, and the #422 test generator and status page, which
// PuncherDev.cpp compiles out under `#ifndef PUNCHER_RELEASE_BUILD` (#445;
// CMakeLists.txt defines it for --release).
// KNOWN_BLOCKERS (empty now): dev-only code known to be compiled in, reported
// as release blockers in build-info.json without failing CI; the sign job
// refuses such a package. An entry the build no longer contains reports
// CLEARED: move it unchanged to ENFORCED (plugin/RELEASE.md).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import { buildDir, bundlePath, flagValue, pluginDir, repoRoot, VARIANTS } from "./lib.mjs"

// === Formats ===============================================================

/** Plug-in formats other than VST3; any match in out/ or a package fails. */
const OTHER_FORMATS = [
  { test: /\.dll$/i, what: "a bare DLL (VST2 on Windows)" },
  { test: /\.vst$/i, what: "a VST2 bundle" },
  { test: /\.component$/i, what: "an AU component" },
  { test: /\.aaxplugin$/i, what: "an AAX plug-in" },
  { test: /\.clap$/i, what: "a CLAP plug-in" },
  { test: /\.(exe|app)$/i, what: "a standalone app" },
  { test: /\.vst3$/i, what: "a second VST3 bundle" },
]

// Files a Windows VST3 bundle root may carry besides Contents/ (the SDK's
// optional folder icon).
const BUNDLE_ROOT_EXTRAS = new Set(["desktop.ini", "PlugIn.ico"])

/** Media files that would mean audio rendering or instrument samples ship. */
const AUDIO_PAYLOAD = /\.(wav|mp3|ogg|oga|flac|aiff?|m4a|opus)$/i

// === DLL markers ===========================================================
// Strings that exist only in dev-only code. Searched as ASCII and UTF-16LE in
// the DLL, and (pdb: true) as type/function names in its PDB, which is how a
// header-only class with no strings of its own is still found.

const ENFORCED = [
  { what: "dev bridge probe (PUNCHER_DEV_BRIDGE_PROBE)", text: "PuncherBridgeProbe" },
  { what: "dev bridge probe (PUNCHER_DEV_BRIDGE_PROBE)", text: "PuncherBridgeStatus" },
  // compiled out by PuncherDev.cpp's #ifndef PUNCHER_RELEASE_BUILD (#445)
  { what: "#422 status page (kEditorHtml)", text: "window.puncherStatus" },
  { what: "#422 status page switch", text: "PUNCHER_STATUS_PAGE" },
  { what: "#422 MIDI test generator", text: "TestGenerator", pdb: true },
]

// Empty since the release candidate: every dev-only marker is ENFORCED. A
// new entry here is reported (build-info.json releaseBlockers), not failed,
// and the CI sign job refuses any package that lists one.
const KNOWN_BLOCKERS = []

const utf16 = (text) => Buffer.from(text, "utf16le")
const contains = (buf, text) => buf.includes(text) || buf.includes(utf16(text))

// === Helpers ===============================================================

function walk(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
}

const rel = (from, file) => relative(from, file).split(sep).join("/")

/** Throws unless `dll` is a 64-bit x86 PE DLL. */
function peMachine(dll) {
  const b = readFileSync(dll)
  if (b.readUInt16LE(0) !== 0x5a4d) return "not a PE file (no MZ header)"
  const pe = b.readUInt32LE(0x3c)
  if (b.readUInt32LE(pe) !== 0x4550) return "not a PE file (no PE signature)"
  const machine = b.readUInt16LE(pe + 4)
  const characteristics = b.readUInt16LE(pe + 22)
  if (machine !== 0x8664) return `machine 0x${machine.toString(16)}, not x64 (0x8664)`
  if (!(characteristics & 0x2000)) return "an executable, not a DLL"
  return null
}

/**
 * The value of a StringFileInfo entry in the DLL's version resource, or null.
 * VS_VERSIONINFO String layout (learn.microsoft.com, "String structure"):
 * UTF-16LE key, NUL, zero padding to a 32-bit boundary, UTF-16LE value, NUL.
 * Searching the key with its NUL keeps "FileVersion" from matching inside
 * "ProductVersion"'s neighbours or code that merely mentions the word.
 */
function versionValue(bin, key) {
  const at = bin.indexOf(Buffer.from(`${key}\0`, "utf16le"))
  if (at < 0) return null
  let i = at + (key.length + 1) * 2
  while (i % 4 !== 0 && bin[i] === 0) i++
  let end = i
  while (end + 1 < bin.length && bin.readUInt16LE(end) !== 0) end += 2
  return bin.subarray(i, end).toString("utf16le")
}

/**
 * The PDB file name the DLL's CodeView debug record (RSDS) names, or null.
 * Layout: "RSDS", GUID (16 bytes), age (4 bytes), NUL-terminated path.
 */
function codeViewPdb(bin) {
  const at = bin.indexOf("RSDS")
  if (at < 0) return null
  const start = at + 24
  return bin.subarray(start, bin.indexOf(0, start)).toString("utf8")
}

/** The version string in config.h and in project(VERSION ...); throws if they differ. */
export function pluginVersion() {
  const config = readFileSync(join(pluginDir, "config.h"), "utf8")
  const cmake = readFileSync(join(pluginDir, "CMakeLists.txt"), "utf8")
  const fromConfig = config.match(/#define PLUG_VERSION_STR "([^"]+)"/)?.[1]
  const fromCmake = cmake.match(/project\(\w+ VERSION ([\d.]+)/)?.[1]
  return { fromConfig, fromCmake }
}

// === Checks ================================================================

/**
 * Checks one bundle folder: layout, PE header, no other formats, no audio or
 * SoundFont payload. `allowDebug` lets the build-tree bundle keep editor
 * sourcemaps (the package never ships them).
 */
export async function checkBundle(bundle, name, { allowDebug = false } = {}) {
  const fails = []
  const notes = []
  if (!existsSync(bundle) || !statSync(bundle).isDirectory()) {
    return { fails: [`no bundle folder at ${bundle}`], notes }
  }
  for (const entry of readdirSync(bundle)) {
    if (entry !== "Contents" && !BUNDLE_ROOT_EXTRAS.has(entry))
      fails.push(`unexpected entry at the bundle root: ${entry}`)
  }
  const contents = join(bundle, "Contents")
  for (const entry of existsSync(contents) ? readdirSync(contents) : []) {
    if (entry !== "x86_64-win" && entry !== "Resources")
      fails.push(`unexpected folder Contents/${entry} (only x86_64-win is built)`)
  }
  const arch = join(contents, "x86_64-win")
  const dll = join(arch, `${name}.vst3`)
  if (!existsSync(dll)) fails.push(`missing Contents/x86_64-win/${name}.vst3`)
  else {
    const bad = peMachine(dll)
    if (bad) fails.push(`Contents/x86_64-win/${name}.vst3 is ${bad}`)
    for (const entry of readdirSync(arch))
      if (entry !== `${name}.vst3`) fails.push(`unexpected file Contents/x86_64-win/${entry}`)
  }
  const resources = join(contents, "Resources")
  if (!existsSync(resources)) fails.push("missing Contents/Resources")
  const moduleinfo = join(resources, "moduleinfo.json")
  if (existsSync(moduleinfo)) {
    try {
      JSON.parse(readFileSync(moduleinfo, "utf8"))
      notes.push("moduleinfo.json present and parses")
    } catch (error) {
      fails.push(`moduleinfo.json does not parse: ${error.message}`)
    }
  } else {
    notes.push("no moduleinfo.json (iPlug2's VST3.cmake does not run the SDK's moduleinfotool)")
  }

  // payload: the editor build's own rules, applied to the finished bundle
  const { findViolations } = await import(
    pathToFileURL(join(repoRoot, "app", "scripts", "pluginBundleCheck.ts")).href
  )
  const items = []
  for (const file of existsSync(resources) ? walk(resources) : []) {
    // Vite's allowlist is relative to the editor root. Keep other resources
    // outside that namespace, even if they have an identical soundfonts/ path.
    const resource = rel(resources, file)
    const fileName = resource.startsWith("web/") ? resource.slice(4) : `../${resource}`
    if (AUDIO_PAYLOAD.test(fileName)) fails.push(`audio file in the bundle: ${fileName}`)
    for (const { test, what } of OTHER_FORMATS.slice(0, 6))
      if (test.test(fileName)) fails.push(`${what} inside Resources: ${fileName}`)
    if (/\.(map|pdb)$/i.test(fileName) && !allowDebug)
      fails.push(`debug file in a user bundle: ${fileName} (symbols ship apart)`)
    if (fileName.endsWith(".map")) {
      // the module ids rolldown bundled, as the sourcemap lists them
      const map = JSON.parse(readFileSync(file, "utf8"))
      const base = resolve(file, "..")
      items.push({
        fileName: fileName.replace(/\.map$/, ""),
        type: "chunk",
        moduleIds: (map.sources ?? []).map((s) => resolve(base, s)),
      })
    } else {
      items.push({
        fileName,
        type: "asset",
        source: fileName.endsWith(".html") ? readFileSync(file, "utf8") : undefined,
      })
    }
  }
  for (const v of findViolations(items))
    fails.push(`pluginBundleCheck: ${v.rule}: ${v.item} (in ${v.chunk})`)
  notes.push(`${items.length} files under Resources checked against pluginBundleCheck.ts`)
  return { fails, notes }
}

/** Fails on anything in out/ other than the one VST3 bundle. */
export function checkFormats(outDir, name) {
  const fails = []
  for (const entry of readdirSync(outDir)) {
    if (entry === `${name}.vst3`) continue
    const format = OTHER_FORMATS.find((f) => f.test.test(entry))
    fails.push(`out/${entry}: ${format ? format.what : "not a VST3 bundle"}; VST3 only (#432)`)
  }
  return fails
}

/** The DLL/PDB marker scan: probe enforced, known blockers reported. */
export function checkMarkers(dll, pdb) {
  const fails = []
  const blockers = []
  const notes = []
  const bin = readFileSync(dll)
  const sym = pdb && existsSync(pdb) ? readFileSync(pdb) : null
  for (const m of ENFORCED) {
    if (contains(bin, m.text) || (sym && contains(sym, m.text)))
      fails.push(`${m.what} is in the release DLL ("${m.text}")`)
  }
  for (const m of KNOWN_BLOCKERS) {
    const source = m.pdb ? sym : bin
    if (!source) {
      fails.push(`cannot check ${m.what}: no PDB`)
      continue
    }
    if (contains(source, m.text)) blockers.push(`${m.what} still compiled in ("${m.text}")`)
    else notes.push(`CLEARED: ${m.what}; move it to ENFORCED in package-check.mjs`)
  }
  return { fails, blockers, notes }
}

/** Everything build.mjs --release asserts after the build. */
export async function checkReleaseBuild({ outDir, bundle, name, symbolsDir }) {
  const fails = [...checkFormats(outDir, name)]
  const b = await checkBundle(bundle, name, { allowDebug: true })
  fails.push(...b.fails)
  const notes = [...b.notes]
  const dll = join(bundle, "Contents", "x86_64-win", `${name}.vst3`)
  const pdb = join(symbolsDir, `${name}.pdb`)
  if (!existsSync(pdb)) fails.push(`no PDB at ${pdb} (release builds keep symbols apart)`)
  let blockers = []
  if (existsSync(dll)) {
    const m = checkMarkers(dll, pdb)
    fails.push(...m.fails)
    notes.push(...m.notes)
    blockers = m.blockers
    const { fromConfig, fromCmake } = pluginVersion()
    if (!fromConfig || fromConfig !== fromCmake)
      fails.push(`config.h PLUG_VERSION_STR ${fromConfig} != CMake project VERSION ${fromCmake}`)
    else {
      const bin = readFileSync(dll)
      const product = versionValue(bin, "ProductVersion")
      const file = versionValue(bin, "FileVersion")
      if (product !== fromConfig || file !== fromConfig)
        fails.push(`version resource ProductVersion ${product} / FileVersion ${file}, config.h ${fromConfig}`)
      else notes.push(`version resource ${fromConfig}`)
      // the build path must not leak into the DLL, and debuggers find the
      // symbols by this exact name (CMakeLists.txt /PDBALTPATH)
      const recorded = codeViewPdb(bin)
      if (recorded !== `${name}.pdb`) fails.push(`the DLL names its PDB "${recorded}", not "${name}.pdb"`)
      else notes.push(`DLL names its PDB ${recorded}`)
    }
  }
  return report(fails, blockers, notes)
}

function report(fails, blockers, notes) {
  const lines = [
    "--- package-check (#432) ---",
    ...notes.map((n) => `  ok    ${n}`),
    ...blockers.map((b) => `  BLOCK ${b}`),
    ...fails.map((f) => `  FAIL  ${f}`),
    fails.length
      ? `package-check: FAILED (${fails.length})`
      : `package-check: passed${blockers.length ? `, ${blockers.length} known release blocker(s)` : ""}`,
  ]
  return { ok: fails.length === 0, fails, blockers, notes, lines }
}

/** Checks a staged user package (package.mjs): one bundle, no debug files. */
export async function checkPackage(stageDir, name) {
  const fails = []
  for (const entry of readdirSync(stageDir)) {
    if (entry === `${name}.vst3`) continue
    const format = OTHER_FORMATS.find((f) => f.test.test(entry))
    if (format) fails.push(`${entry}: ${format.what} in the user package; VST3 only`)
  }
  for (const file of walk(stageDir)) {
    const r = rel(stageDir, file)
    if (/\.(map|pdb|ilk|exp|lib)$/i.test(r)) fails.push(`debug/build file in the user package: ${r}`)
  }
  const b = await checkBundle(join(stageDir, `${name}.vst3`), name)
  fails.push(...b.fails)
  return report(fails, [], b.notes)
}

// === CLI ====================================================================

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { name } = VARIANTS.release
  const staged = flagValue("--package")
  const result = staged
    ? await checkPackage(resolve(staged), name)
    : await checkReleaseBuild({
        outDir: join(buildDir("release"), "out"),
        bundle: bundlePath("release"),
        name,
        symbolsDir: join(buildDir("release"), "symbols"),
      })
  for (const line of result.lines) console.log(line)
  process.exit(result.ok ? 0 : 1)
}
