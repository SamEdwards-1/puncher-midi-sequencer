// The plug-in's absence check (#431, release gate 5): a built bundle carries
// no audio export, Web Audio playback or native synth, and no SoundFont or
// synth beyond the step auditions' own (#466): the editor's audition worker
// (spessasynth_core) and the one SoundFont it plays, AUDITION_SOUNDFONT.
// Run by validate.mjs after the validator and HostSmokeTest; prints one
// line per rule and exits 1 on any violation.
//
//   node scripts/vst3/absence.mjs <path to PuncherDev.vst3>
//
// What it reads, beyond the editor build's own module/file rules
// (app/scripts/pluginBundleCheck.ts, applied when Vite bundles the editor):
// - every file in the bundle, by name: no SoundFont or audio file but
//   AUDITION_SOUNDFONT, no audio or synth worker (the audition worker is
//   audition.worker);
// - the shell's binaries (Contents/x86_64-win), as ASCII and UTF-16 text: no
//   SoundFont, synth or audio-render name, so nothing native loads one (the
//   plug-in only copies the editor's rendered samples, AuditionSound.h);
// - the editor's code (.js/.html/.css, not source maps): no Web Audio,
//   encoder or other synth identifier anywhere, and the audition synth
//   (spessasynth, SoundFont file names) only in the audition worker; the
//   page's own code names the bundled SoundFont and no other;
// - the bundled notices: no encoder or other synth, so the package doesn't
//   claim components it doesn't carry, and the audition synth and SoundFont
//   it does carry are listed.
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
// The auditions' SoundFont (#466; app/src/audio/AuditionSynth.ts), where
// build.mjs puts the editor
const AUDITION_SOUNDFONT = "Contents/Resources/web/soundfonts/MuseScore_General-0.2.0.sf3"
const AUDITION_SOUNDFONT_NAME = "MuseScore_General-0.2.0.sf3"
// the audition synth's worker chunk (app/src/audio/audition.worker.ts)
const AUDITION_WORKER = /^audition\.worker-[\w-]+\.js$/
const NATIVE_TEXT = /soundfont|spessasynth|lamejs|fluidsynth|renderaudio|audio export|\.sf2\b|\.sf3\b/i
// nowhere in the editor: Web Audio playback, encoders, the browser's synth
const EDITOR_CODE =
  /lamejs|fluidsynth|spessasynth_lib|SoundFontSynth|AudioContext|AudioWorkletNode|audioWorklet|decodeAudioData|createOscillator/
// only in the audition worker: the synth, and the file types it reads
const SYNTH_CODE = /spessasynth|\.sf[23]\b/
const NOTICES_TEXT = /spessasynth_lib|lamejs|fluidsynth|wav-encoder/i
// what the notices must list, as the bundle carries it (#466)
const NOTICES_WANTED = [/\bspessasynth_core\b/, /\bMuseScore_General\.sf3\b/]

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
  if ((AUDIO_FILE.test(name) || AUDIO_NAME.test(name)) && rel !== AUDITION_SOUNDFONT)
    violations.push({ file: rel, rule: "no SoundFont, audio or synth file but the auditions' one" })
  if (rel.startsWith("Contents/x86_64-win/")) {
    const hit = findText(readFileSync(path), NATIVE_TEXT)
    if (hit) violations.push({ file: rel, rule: `the binary names no synth or audio render: ${hit}` })
  }
  if (/\.(js|html|css)$/.test(name)) {
    const code = readFileSync(path, "utf8")
    const match = code.match(EDITOR_CODE)
    if (match) violations.push({ file: rel, rule: `the editor has no audio export or playback engine: ${match[0]}` })
    const synth = AUDITION_WORKER.test(name) ? null : code.replaceAll(AUDITION_SOUNDFONT_NAME, "").match(SYNTH_CODE)
    if (synth) violations.push({ file: rel, rule: `the synth only in the audition worker: ${synth[0]}` })
  }
  if (/NOTICES/i.test(name)) {
    const text = readFileSync(path, "utf8")
    const match = text.match(NOTICES_TEXT)
    if (match) violations.push({ file: rel, rule: "notices name no encoder or other synth", match: match[0] })
    for (const wanted of NOTICES_WANTED)
      if (!wanted.test(text)) violations.push({ file: rel, rule: `notices list what auditions ship: ${wanted.source}` })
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
if (!files.some(({ rel }) => rel === AUDITION_SOUNDFONT)) {
  console.log(`FAIL the auditions' SoundFont is missing: ${AUDITION_SOUNDFONT}`)
  failures++
}
if (failures === 0)
  console.log(
    "ok   no audio export, Web Audio or native synth, and no SoundFont or synth but the auditions' own, in the bundle, its binary or the editor's code",
  )
process.exit(failures ? 1 : 0)
