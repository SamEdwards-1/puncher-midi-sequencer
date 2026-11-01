// The plug-in's absence check (#431, release gate 5): a built bundle carries
// no voice instrument, SoundFont, synth or audio export. Run by
// validate.mjs after the validator and HostSmokeTest; prints one line per
// rule and exits 1 on any violation.
//
//   node scripts/vst3/absence.mjs <path to PuncherDev.vst3>
//
// What it reads, beyond the editor build's own module/file rules
// (app/scripts/pluginBundleCheck.ts, applied when Vite bundles the editor):
// - every file in the bundle, by name: no SoundFont or audio file, no
//   audio or synth worker;
// - the shell's binaries (Contents/x86_64-win), as ASCII and UTF-16 text: no
//   SoundFont, synth or audio-render name, so nothing native loads one;
// - the editor's code (.js/.html/.css, not source maps): no Web Audio or
//   synth engine identifier, so nothing in the editor could render audio;
// - the bundled notices: no synth or SoundFont, so the package doesn't
//   claim components it doesn't carry.
// Words in the shared i18n catalogs ("SoundFont" in every translation) are
// data the editor never renders; pluginEditor.test.tsx checks what is shown.
//
// KNOWN_OPEN lists violations already reported to an issue, so the check
// stays green for other lanes meanwhile. Each must still be violated: once
// it is fixed, its entry fails as stale until it is removed.
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

const AUDIO_FILE = /\.(sf2|sf3|sfz|sfogg|dls|wav|mp3|ogg|flac|aiff?)$/i
const AUDIO_NAME = /soundfont|synth|renderaudio|audio\.worker/i
const NATIVE_TEXT = /soundfont|spessasynth|lamejs|fluidsynth|renderaudio|audio export|\.sf2\b|\.sf3\b/i
const EDITOR_CODE =
  /spessasynth|lamejs|fluidsynth|SoundFontSynth|AudioContext|AudioWorkletNode|audioWorklet|decodeAudioData|createOscillator|\.sf[23]\b/
const NOTICES_TEXT = /spessasynth|lamejs|fluidsynth|soundfont|\.sf[23]\b/i
// The plug-in's notices (scripts/vst3/package-notices.mjs, put in the bundle
// by build.mjs) say "It contains no SoundFont, synthesizer or audio
// encoder": a denial, not a component. Only that exact phrase is dropped
// before NOTICES_TEXT runs, so a listed SoundFont still fails.
const NOTICES_DENIAL = /\bcontains no SoundFont\b/g

const KNOWN_OPEN = []

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}

/** The first match of `pattern` in `bytes` read as Latin-1 or UTF-16LE text. */
function findText(bytes, pattern) {
  for (const encoding of ["latin1", "utf16le"]) {
    const match = bytes.toString(encoding).match(pattern)
    if (match) return `${match[0]} (${encoding})`
  }
  return null
}

const bundle = process.argv[2]
if (!bundle) {
  console.error("usage: node scripts/vst3/absence.mjs <PuncherDev.vst3>")
  process.exit(2)
}
const files = walk(bundle).map((path) => ({
  path,
  rel: relative(bundle, path).replaceAll("\\", "/"),
}))
const violations = []
for (const { path, rel } of files) {
  const name = rel.split("/").pop()
  if (AUDIO_FILE.test(name) || AUDIO_NAME.test(name))
    violations.push({ file: rel, rule: "no SoundFont, audio or synth file" })
  if (rel.startsWith("Contents/x86_64-win/")) {
    const hit = findText(readFileSync(path), NATIVE_TEXT)
    if (hit) violations.push({ file: rel, rule: `the binary names no synth or audio render: ${hit}` })
  }
  if (/\.(js|html|css)$/.test(name)) {
    const match = readFileSync(path, "utf8").match(EDITOR_CODE)
    if (match) violations.push({ file: rel, rule: `the editor has no audio or synth engine: ${match[0]}` })
  }
  if (/NOTICES/i.test(name)) {
    const match = readFileSync(path, "utf8").replace(NOTICES_DENIAL, "").match(NOTICES_TEXT)
    if (match) violations.push({ file: rel, rule: "notices name no synth or SoundFont", match: match[0] })
  }
}

const binaries = files.filter(({ rel }) => rel.startsWith("Contents/x86_64-win/")).length
const editorFiles = files.filter(({ rel }) => /\.(js|html|css)$/.test(rel)).length
console.log(`absence: ${files.length} files, ${binaries} binary, ${editorFiles} editor code files`)
let failures = 0
for (const v of violations) {
  const known = KNOWN_OPEN.find((k) => k.file === v.file && k.rule === v.rule)
  if (known) console.log(`OPEN ${v.file}: ${v.rule} (${v.match ?? ""}); ${known.why}`)
  else {
    console.log(`FAIL ${v.file}: ${v.rule}`)
    failures++
  }
}
for (const k of KNOWN_OPEN)
  if (!violations.some((v) => v.file === k.file && v.rule === k.rule)) {
    console.log(`FAIL stale KNOWN_OPEN entry, now fixed: remove it (${k.file}: ${k.rule})`)
    failures++
  }
if (failures === 0)
  console.log("ok   no SoundFont, synth, instrument or audio export in the bundle, its binary or the editor's code")
process.exit(failures ? 1 : 0)
