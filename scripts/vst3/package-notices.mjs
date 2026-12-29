// Third-party notices and the dependency inventory for the VST3 plug-in
// (#432). Lists ONLY what the plug-in ships, unlike scripts/generate-notices.mjs
// (the browser app and site, which include the MP3 and WAV encoders that the
// plug-in must never carry, #425/#437; since #466 the plug-in does carry the
// synth and SoundFont, for step auditions):
//
//   - native code linked into the DLL: iPlug2 (with Cockos WDL), the VST 3
//     SDK, WIL, nlohmann/json, the WebView2 SDK's static loader, and the
//     Rust engine's crates (cargo tree, normal edges, no proc-macros: build
//     time only) plus the Rust standard library;
//   - JavaScript the editor bundle contains: every node_modules package its
//     sourcemaps name (the modules rolldown actually bundled, not the app's
//     whole dependency list), the UI font, and the auditions' SoundFont
//     (#466), which is an asset with no package;
//   - the WebView2 Runtime and the MSVC static runtime, listed in the
//     inventory as not redistributed / linked under Microsoft's terms.
//
// Run by scripts/vst3/package.mjs on the build machine (it needs plugin/.deps,
// node_modules and cargo). The licence texts come from the pinned sources
// themselves, so a pin bump updates them; a component with no text found
// fails rather than shipping an incomplete notice.
//
// The package-lookup helpers mirror scripts/generate-notices.mjs on purpose:
// that file is a top-level script, not a module.
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join, resolve, sep } from "node:path"
import { paths, pins, repoRoot } from "./lib.mjs"

// The MIT licence's terms (https://opensource.org/license/mit), for a
// component whose sources carry only an SPDX tag.
const MIT_BODY = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

const LICENCE_FILE =/^(licen[sc]e|copying|notice)([.-]|$)/i

const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))

const licenceTexts = (dir) =>
  readdirSync(dir)
    .filter((f) => LICENCE_FILE.test(f))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").trim())
    .join("\n\n")

/** node_modules/<name> (scoped or not) that contains `file`, or null. */
function packageDirOf(file) {
  const parts = file.split(/[\\/]/)
  const at = parts.lastIndexOf("node_modules")
  if (at < 0) return null
  const scoped = parts[at + 1]?.startsWith("@")
  const end = at + (scoped ? 3 : 2)
  if (end > parts.length - 1) return null
  const dir = parts.slice(0, end).join(sep)
  return existsSync(join(dir, "package.json")) ? realpathSync(dir) : null
}

function jsComponents(distDir) {
  const dirs = new Set()
  const maps = readdirSync(distDir, { recursive: true, withFileTypes: true }).filter(
    (e) => e.isFile() && e.name.endsWith(".map"),
  )
  if (maps.length === 0) {
    throw new Error(`no sourcemaps in ${distDir}: the JS inventory is read from them`)
  }
  for (const e of maps) {
    const file = join(e.parentPath, e.name)
    const map = JSON.parse(readFileSync(file, "utf8"))
    for (const source of map.sources ?? []) {
      const dir = packageDirOf(resolve(dirname(file), source))
      if (dir) dirs.add(dir)
    }
  }
  // the UI font is an asset (app/scripts/uiFont.ts), not a module
  const hasFont = readdirSync(distDir, { recursive: true }).some((f) => /\.woff2$/.test(f))
  if (hasFont) {
    const geist = join(repoRoot, "app", "node_modules", "geist")
    if (!existsSync(geist)) throw new Error("the editor ships a font but app/node_modules/geist is missing")
    dirs.add(realpathSync(geist))
  }
  return [...dirs].map((dir) => {
    const m = manifestOf(dir)
    const repo = typeof m.repository === "string" ? m.repository : m.repository?.url
    const licence = m.license?.type ?? m.license ?? "UNKNOWN"
    const author = typeof m.author === "string" ? m.author : m.author?.name
    // An MIT package that ships no licence file (use-l10n): the MIT terms
    // with its declared author. Any other licence without a text fails.
    const fallback =
      licence === "MIT" && author
        ? `(no licence file in the package; it declares MIT)\n\nMIT License\n\nCopyright (c) ${author}\n\n${MIT_BODY}`
        : ""
    return {
      name: m.name,
      version: m.version,
      licence,
      source: repo?.replace(/^git\+/, "").replace(/\.git$/, ""),
      kind: m.name === "geist" ? "font" : "js",
      shipped: true,
      text: licenceTexts(dir) || fallback,
    }
  })
}

// The auditions' SoundFont (#466): fetched by scripts/fetch-soundfont.mjs and
// staged into the editor build (vite.plugin.config.ts), so it has no package.
const AUDITION_SOUNDFONT = join("soundfonts", "MuseScore_General-0.2.0.sf3")

function soundFontComponents(distDir) {
  if (!existsSync(join(distDir, AUDITION_SOUNDFONT))) return []
  return [
    {
      name: "MuseScore_General.sf3",
      version: "0.2.0",
      licence: "MIT",
      source: "https://musescore.org",
      kind: "soundfont",
      shipped: true,
      notes: "Played by the editor's audition synth (spessasynth_core) for step auditions only",
      text: readFileSync(join(repoRoot, "scripts", "licenses", "MuseScore_General-LICENSE.md"), "utf8").trim(),
    },
  ]
}

function rustComponents() {
  const cwd = join(repoRoot, "packages", "engine-wasm")
  const target = pins.toolchain.rustTarget
  const tree = execFileSync(
    "cargo",
    ["tree", "--locked", "-p", "midiseq-native", "-e", "normal,no-proc-macro",
      "--target", target, "--prefix", "none", "--format", "{p}"],
    { cwd, encoding: "utf8", windowsHide: true },
  )
  const wanted = new Set(
    tree.split(/\r?\n/).map((l) => l.replace(/ \(\*\)$/, "").trim())
      .filter((l) => l && !l.includes("(")) // path crates print "(<dir>)": ours
      .map((l) => l.replace(" v", "@")),
  )
  const meta = JSON.parse(
    execFileSync("cargo", ["metadata", "--locked", "--format-version", "1"], {
      cwd, encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    }),
  )
  const crates = meta.packages
    .filter((p) => wanted.has(`${p.name}@${p.version}`))
    .map((p) => ({
      name: p.name,
      version: p.version,
      licence: p.license ?? "UNKNOWN",
      source: p.repository,
      kind: "rust",
      shipped: true,
      text: licenceTexts(dirname(p.manifest_path)),
    }))
  if (crates.length !== wanted.size) {
    throw new Error(`cargo metadata found ${crates.length} of ${wanted.size} crates`)
  }
  const sysroot = execFileSync("rustc", ["--print", "sysroot"], { encoding: "utf8" }).trim()
  const licences = join(sysroot, "share", "doc", "rust", "licenses")
  crates.push({
    name: "Rust standard library",
    version: pins.toolchain.rust,
    licence: "MIT OR Apache-2.0",
    source: "https://github.com/rust-lang/rust",
    kind: "rust",
    shipped: true,
    text: ["MIT.txt", "Apache-2.0.txt"]
      .map((f) => join(licences, f))
      .filter(existsSync)
      .map((f) => readFileSync(f, "utf8").trim())
      .join("\n\n"),
  })
  return crates
}

/** The leading licence comment of a WDL header (WDL has no licence file). */
function wdlText() {
  const header = readFileSync(join(paths.iplug2(), "WDL", "ptrlist.h"), "utf8")
  return header.slice(header.indexOf("/*") + 2, header.indexOf("*/")).replace("WDL - ptrlist.h", "Cockos WDL").trim()
}

function nativeComponents() {
  const s = pins.sources
  const read = (...p) => readFileSync(join(...p), "utf8").trim()
  const nlohmann = read(paths.iplug2(), "Dependencies", "Extras", "nlohmann", "json.hpp")
  return [
    { name: "iPlug2", version: s.iplug2.commit, licence: "Zlib", source: s.iplug2.repo,
      text: read(paths.iplug2(), "LICENSE.txt") },
    { name: "Cockos WDL (in iPlug2)", version: s.iplug2.commit, licence: "Zlib",
      source: "https://www.cockos.com/wdl", text: wdlText() },
    { name: "VST 3 SDK", version: `${s.vst3sdk.describe} (${s.vst3sdk.commit})`, licence: "MIT",
      source: s.vst3sdk.repo, text: read(paths.vst3sdk(), "LICENSE.txt"),
      notes: "MIT since SDK 3.8; using the VST name or logo is optional and, if used, follows Steinberg's trademark guidelines (VST3_Usage_Guidelines.pdf)" },
    { name: "Windows Implementation Libraries (WIL)", version: s.wil.describe.split(" (")[0], licence: "MIT",
      source: s.wil.repo, text: read(paths.wil(), "LICENSE") },
    { name: "nlohmann/json (in iPlug2)", version: nlohmann.match(/version (\d+\.\d+\.\d+)/)?.[1] ?? "unknown",
      licence: "MIT", source: "https://github.com/nlohmann/json",
      // json.hpp carries only SPDX tags; the MIT text with its copyright line
      text: `MIT License\n\nCopyright (c) ${nlohmann.match(/SPDX-FileCopyrightText: ([^\n]+)/)?.[1] ?? "Niels Lohmann"}\n\n${MIT_BODY}` },
    { name: "Microsoft.Web.WebView2 SDK (static loader)", version: s.webview2.version, licence: "BSD-3-Clause",
      source: "https://www.nuget.org/packages/Microsoft.Web.WebView2",
      text: read(paths.webview2(), "LICENSE.txt"),
      notes: "WebView2LoaderStatic.lib is linked into the DLL; the WebView2 Runtime itself is not redistributed" },
  ].map((c) => ({ kind: "native", shipped: true, ...c }))
}

const NOT_SHIPPED = [
  { name: "Microsoft Edge WebView2 Runtime (Evergreen)", version: "installed on the user's machine",
    licence: "Microsoft Edge WebView2 Runtime terms", source: "https://developer.microsoft.com/microsoft-edge/webview2/",
    kind: "runtime", shipped: false,
    notes: "Required to show the editor; not bundled. Preinstalled on Windows 11 and on Windows 10 with current updates. Bundling the Evergreen Standalone Installer would add Microsoft's redistribution terms (release decision)." },
  { name: "Microsoft C/C++ runtime (static, /MT)", version: `MSVC ${pins.toolchain.msvcFull}`,
    licence: "Visual Studio license, distributable code", source: "https://learn.microsoft.com/cpp/windows/redistributing-visual-cpp-files",
    kind: "runtime", shipped: true,
    notes: "Statically linked; no redistributable installer and no notice text required" },
]

/**
 * Builds the notices text and the inventory for the plug-in.
 * @param {{distDir: string, plugin: {name: string, version: string, commit: string}}} options
 *   distDir: the editor build with its sourcemaps (app/dist-plugin).
 */
export function pluginNotices({ distDir, plugin }) {
  const shipped = [
    ...nativeComponents(),
    ...rustComponents(),
    ...jsComponents(distDir).sort((a, b) => a.name.localeCompare(b.name)),
    ...soundFontComponents(distDir),
  ]
  const missing = shipped.filter((c) => !c.text)
  if (missing.length) {
    throw new Error(`no licence text found for: ${missing.map((c) => `${c.name}@${c.version}`).join(", ")}`)
  }
  const groups = new Map()
  for (const c of shipped) groups.set(c.text, [...(groups.get(c.text) ?? []), c])
  const rule = "=".repeat(78)
  const lines = [
    "THIRD-PARTY NOTICES",
    "",
    `${plugin.name} ${plugin.version} (VST3 plug-in, commit ${plugin.commit}) includes the`,
    "open-source components below, each used under the licence shown, whose",
    "text follows its list. Its synthesizer (spessasynth_core) and SoundFont",
    "(MuseScore_General) play step auditions only; it contains no audio",
    "encoder. The editor needs the Microsoft Edge WebView2 Runtime, which is",
    "installed separately and is not part of this package.",
    "",
  ]
  for (const [text, group] of groups) {
    lines.push(rule, "")
    for (const c of group)
      lines.push(`${c.name} ${c.version} (${c.licence})${c.source ? ` ${c.source}` : ""}`)
    lines.push("", text, "")
  }
  const inventory = {
    $comment: "Generated by scripts/vst3/package-notices.mjs (#432); do not edit.",
    plugin,
    components: [...shipped, ...NOT_SHIPPED].map(({ text, ...c }) => c),
  }
  return { text: `${lines.join("\n")}\n`, inventory }
}
