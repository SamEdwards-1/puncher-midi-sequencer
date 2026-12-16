// Packages the release VST3 build (#432) into a user zip, a symbols zip kept
// apart from it, checksums and build metadata.
//
//   node scripts/vst3/build.mjs --release          # first
//   node scripts/vst3/package.mjs [--out <dir>]    # default plugin/build/package
//   node scripts/vst3/package.mjs --repack <staged dir> [--out <dir>] [--signed]
//
// --repack re-zips a staged package folder after scripts/vst3/sign.ps1 signed
// its DLL (the CI signing job), without node_modules, cargo or the build tree.
//
// Output in <out>:
//   Puncher-<version>-<commit>-win64/          staged user package
//     PuncherDev.vst3/                         the bundle, no sourcemaps
//     Install-Puncher.ps1, INSTALL.txt          install / upgrade / rollback / uninstall
//     THIRD-PARTY-NOTICES.txt                   what the plug-in ships (also in the bundle)
//     dependency-inventory.json, build-info.json
//   Puncher-<version>-<commit>-win64.zip        the user download
//   Puncher-<version>-<commit>-win64-symbols.zip  PDB + editor sourcemaps (never for users)
//   SHA256SUMS.txt, build-info.json
//
// Invariants:
// - Reads only the build tree and writes only under <out>: never installs.
// - The user package passes package-check.mjs (VST3 only, valid bundle, no
//   debug files, no SoundFont/synth/audio payload) before it is zipped.
// - Zips are deterministic for identical inputs (sorted entries, fixed
//   timestamps, no OS metadata), so a rebuild with the same inputs gives the
//   same checksum and a changed checksum means changed content.
import { createHash } from "node:crypto"
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import { crc32, deflateRawSync } from "node:zlib"
import {
  buildDir,
  bundlePath,
  capture,
  flagValue,
  hasFlag,
  pins,
  pluginDir,
  repoRoot,
  VARIANTS,
} from "./lib.mjs"
import { checkPackage, checkReleaseBuild, pluginVersion } from "./package-check.mjs"
import { pluginNotices } from "./package-notices.mjs"

const { name } = VARIANTS.release
const INSTALLER = join(repoRoot, "scripts", "vst3", "package-installer")

// Lowest Windows the package claims (INSTALL.txt, Install-Puncher.ps1):
// Windows 10 1909 (build 18363) x64, Ableton Live 11's own minimum. WebView2
// and the MSVC 14.38 static runtime support older builds; not yet proven on
// a clean machine (plugin/qualification/packaging).
const MIN_WINDOWS = { label: "Windows 10 version 1909 (build 18363), 64-bit", build: 18363 }

// === Deterministic zip ======================================================
// Local headers + central directory, deflate, UTF-8 names, every timestamp
// 1980-01-01 00:00 (DOS epoch), entries sorted by path. No zip64: the
// package is a few MB and the writer throws past 4 GiB.

function zip(files, outFile) {
  const DOS_DATE = (0 << 9) | (1 << 5) | 1 // 1980-01-01
  const locals = []
  const centrals = []
  let offset = 0
  for (const { path, data } of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const name = Buffer.from(path, "utf8")
    const packed = deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(8, 8) // deflate
    local.writeUInt16LE(0, 10) // time
    local.writeUInt16LE(DOS_DATE, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4) // made by: MS-DOS/FAT, 2.0
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(DOS_DATE, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, packed)
    centrals.push(central, name)
    offset += local.length + name.length + packed.length
    if (offset > 0xffffffff) throw new Error("zip over 4 GiB; no zip64 support")
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  replaceOutput(outFile, Buffer.concat([...locals, directory, end]))
}

// Replacing a file in a shared output directory must not truncate a linked backup.
function replaceOutput(file, data) {
  rmSync(file, { force: true })
  writeFileSync(file, data, { flag: "wx" })
}

const walk = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))

/** Every file under `dir`, as zip entries prefixed with `prefix/`. */
const entriesOf = (dir, prefix) =>
  walk(dir).map((file) => ({
    path: `${prefix}/${relative(dir, file).split(sep).join("/")}`,
    data: readFileSync(file),
  }))

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex")

// === Package ================================================================

function commitOf() {
  try {
    const sha = capture("git", ["rev-parse", "--short=12", "HEAD"], { cwd: repoRoot })
    const dirty = capture("git", ["status", "--porcelain", "--", "plugin", "scripts/vst3", "app/src", "packages",
      ":(exclude)plugin/qualification"], { cwd: repoRoot })
    return dirty ? `${sha}-dirty` : sha
  } catch {
    return "unknown"
  }
}

/** The VST3 processor class ID the release DLL was built with (config.h). */
function classId() {
  const config = readFileSync(join(pluginDir, "config.h"), "utf8")
  const m = config.match(/#define VST3_PROCESSOR_UID ([^\n]+)/)
  return m ? m[1].replace(/0x|\s/g, "").split(",").join("-") : "unknown"
}

export function prepareStage(out, pkg) {
  // --out can be a shared directory. Only the generated staging tree is disposable.
  if (!/^Puncher-[\w.-]+-win64$/.test(pkg)) throw new Error(`Invalid package name: ${pkg}`)
  const stage = join(out, pkg)
  rmSync(stage, { recursive: true, force: true })
  mkdirSync(stage, { recursive: true })
  return stage
}

export function writeOutputs(out, stage, buildInfo, symbolsZip) {
  const pkg = basename(stage)
  const userZip = join(out, `${pkg}.zip`)
  zip(entriesOf(stage, pkg), userZip)
  const archives = [basename(userZip)]
  if (symbolsZip) archives.push(symbolsZip)
  const sums = archives
    .sort()
    .map((f) => `${sha256(join(out, f))}  ${f}`)
  replaceOutput(join(out, "SHA256SUMS.txt"), `${sums.join("\n")}\n`)
  replaceOutput(join(out, "build-info.json"), `${JSON.stringify(buildInfo, null, 2)}\n`)
  console.log(`\nUser package: ${userZip} (${(statSync(userZip).size / 1024 / 1024).toFixed(2)} MB)`)
  for (const line of sums) console.log(`  ${line}`)
}

async function repack(stage, out) {
  const check = await checkPackage(stage, name)
  for (const line of check.lines) console.log(line)
  if (!check.ok) throw new Error("staged package fails package-check")
  const infoFile = join(stage, "build-info.json")
  const info = JSON.parse(readFileSync(infoFile, "utf8"))
  info.signed = hasFlag("--signed")
  info.dllSha256 = sha256(join(stage, `${name}.vst3`, "Contents", "x86_64-win", `${name}.vst3`))
  replaceOutput(infoFile, `${JSON.stringify(info, null, 2)}\n`)
  mkdirSync(out, { recursive: true })
  writeOutputs(out, stage, info)
}

async function main() {
  const out = resolve(flagValue("--out") ?? join(pluginDir, "build", "package"))
  const staged = flagValue("--repack")
  if (staged) return repack(resolve(staged), out)

  const build = buildDir("release")
  const bundle = bundlePath("release")
  const symbolsDir = join(build, "symbols")
  const release = await checkReleaseBuild({ outDir: join(build, "out"), bundle, name, symbolsDir })
  for (const line of release.lines) console.log(line)
  if (!release.ok) throw new Error("the release build fails package-check; rebuild with build.mjs --release")

  const { fromConfig: version } = pluginVersion()
  const commit = commitOf()
  const pkg = `Puncher-${version}-${commit}-win64`
  const stage = prepareStage(out, pkg)

  // the bundle without sourcemaps; they go to the symbols zip
  const stagedBundle = join(stage, `${name}.vst3`)
  cpSync(bundle, stagedBundle, { recursive: true, filter: (src) => !src.endsWith(".map") })

  const plugin = { name: "Puncher (dev)", bundle: `${name}.vst3`, version, commit }
  const { text, inventory } = pluginNotices({ distDir: join(repoRoot, "app", "dist-plugin"), plugin })
  // build.mjs already put the plug-in's notices in the bundle (the copy the
  // editor's Settings dialog links); the package root carries the same file.
  // `text` is a cross-check only: lines 1-3 name the commit, and the bundle's
  // copy names the build's (build.mjs), which can differ from this one's.
  const bundled = readFileSync(join(stagedBundle, "Contents", "Resources", "web", "THIRD-PARTY-NOTICES.txt"), "utf8")
  const body = (t) => t.split("\n").slice(3).join("\n")
  if (body(bundled) !== body(text)) {
    throw new Error("the bundle's THIRD-PARTY-NOTICES.txt is not the plug-in's notices; rebuild with build.mjs --release")
  }
  writeFileSync(join(stage, "THIRD-PARTY-NOTICES.txt"), bundled)
  writeFileSync(join(stage, "dependency-inventory.json"), `${JSON.stringify(inventory, null, 2)}\n`)
  for (const file of ["Install-Puncher.ps1", "INSTALL.txt"]) copyFileSync(join(INSTALLER, file), join(stage, file))

  const dll = join(stagedBundle, "Contents", "x86_64-win", `${name}.vst3`)
  const buildInfo = {
    $comment: "Written by scripts/vst3/package.mjs (#432).",
    plugin: plugin.name,
    bundle: plugin.bundle,
    version,
    commit,
    vst3ProcessorClassId: classId(),
    identity: "dev (release identity pending the user's branding decision, plugin/PLAN.md)",
    minimumWindows: MIN_WINDOWS,
    toolchain: pins.toolchain,
    sources: Object.fromEntries(Object.entries(pins.sources).map(([k, v]) => [k, v.commit ?? v.version])),
    releaseBlockers: release.blockers,
    signed: false,
    dllSha256: sha256(dll),
  }
  writeFileSync(join(stage, "build-info.json"), `${JSON.stringify(buildInfo, null, 2)}\n`)

  const check = await checkPackage(stage, name)
  for (const line of check.lines) console.log(line)
  if (!check.ok) throw new Error("the staged user package fails package-check")

  const symbols = [
    ...entriesOf(symbolsDir, "symbols").filter((e) => /\.pdb$/i.test(e.path) && !e.path.includes("/obj/")),
    ...walk(join(bundle, "Contents", "Resources", "web"))
      .filter((f) => f.endsWith(".map"))
      .map((f) => ({
        path: `sourcemaps/${relative(join(bundle, "Contents", "Resources", "web"), f).split(sep).join("/")}`,
        data: readFileSync(f),
      })),
  ]
  const symbolsZip = `${pkg}-symbols.zip`
  zip(symbols, join(out, symbolsZip))
  writeOutputs(out, stage, buildInfo, symbolsZip)
  if (release.blockers.length) {
    console.log(`\nNOT RELEASABLE: ${release.blockers.length} known release blocker(s) in build-info.json.`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
