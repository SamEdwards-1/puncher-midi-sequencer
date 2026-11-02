import type { Plugin } from "vite"

// The plugin editor's bundle and dependency gate (issue #425). The VST3
// editor ships with no audio render or export, browser player or synth
// store, autosave, analytics or remote assets: the native side plays and
// saves. The one exception is step auditions (#466): the audition synth
// (spessasynth_core in audio/audition.worker.ts, with audio/synthPlay,
// audio/auditionRender and audio/AuditionSynth) and the one SoundFont it
// plays (AUDITION_FILES) are allowed, and nothing else of src/audio. A
// module or file matching a rule below FAILS the plugin build — in the
// page's own bundle and in every worker's, since Vite bundles workers
// separately (vite.plugin.config.ts adds this to both).
//
// The rules name what must stay out, so they catch an accidental import
// anywhere in the graph, however indirect: AppStore or a shared component
// importing a browser implementation as a value instead of a type, or a
// platform UI slot imported directly. See src/platform/Platform.ts.

export interface Violation {
  rule: string
  /** the module id or emitted file name that matched */
  item: string
  /** the output chunk it was found in */
  chunk: string
}

const nodeModule = (name: string) =>
  new RegExp(
    `[\\\\/]node_modules[\\\\/](\\.pnpm[\\\\/][^\\\\/]+[\\\\/]node_modules[\\\\/])?${name.replace("/", "[\\\\/]")}[\\\\/]`,
  )
const appModule = (path: string) =>
  new RegExp(
    `[\\\\/]src[\\\\/]${path.replaceAll("/", "[\\\\/]")}(\\.tsx?)?($|\\?)`,
  )

/** Modules the plugin editor's graph must never contain. */
export const FORBIDDEN_MODULES: readonly { rule: string; test: RegExp }[] = [
  // the browser's live synth and the audio encoders. Allowed for auditions
  // (#466): spessasynth_core, and stb-vorbis, the Ogg decoder it reads the
  // .sf3's samples with (a decoder: nothing is encoded or exported)
  ...["spessasynth_lib", "wav-encoder", "@breezystack/lamejs"].map((name) => ({
    rule: `package ${name}`,
    test: nodeModule(name),
  })),
  // the built-in synth, its SoundFonts, and audio render/export: all of
  // src/audio but the audition's own modules (#466)
  {
    rule: "app audio code",
    test: /[\\/]src[\\/]audio[\\/](?!(synthPlay|auditionRender|audition\.worker|AuditionSynth)\.ts)/,
  },
  ...[
    "stores/SynthStore",
    "stores/SoundFontStore",
    "services/SoundFontSynth",
    "services/SoundFontStorage",
    "services/AudioRenderer",
    "actions/audioRender",
    "components/FileMenu/RenderAudioDialog",
    "components/Settings/SoundFontSettings",
    "components/VoiceLanes/InstrumentField",
    // the browser player, its workers, and browser-only composition
    "services/SequencerPlayer",
    "services/PlaybackWorker",
    "services/PlaybackWorkerClient",
    "services/playback.worker",
    "services/AutoSaveService",
    "services/analytics",
    "stores/RootStore",
    "platform/browser",
    "platform/browserUI",
    "components/App/App",
    // dev only (plugin/main.tsx's import.meta.env.DEV gate): a production
    // editor holding it could talk to the fake instead of the plugin
    "plugin/fakeNativeBridge",
  ].map((path) => ({ rule: `module src/${path}`, test: appModule(path) })),
]

/** The files auditions need (#466): the one SoundFont the editor ships. */
export const AUDITION_FILES: readonly string[] = [
  "soundfonts/MuseScore_General-0.2.0.sf3",
]

/** Emitted files the plugin editor must never ship (AUDITION_FILES aside). */
export const FORBIDDEN_FILES: readonly { rule: string; test: RegExp }[] = [
  { rule: "SoundFont file", test: /\.(sf2|sf3|sfz|sfogg|dls)$/i },
  { rule: "soundfonts folder", test: /(^|\/)soundfonts\// },
  // the audition synth's worker is audition.worker (allowed)
  { rule: "audio worker", test: /(renderAudio|audio)\.worker/i },
  { rule: "playback worker", test: /playback\.worker/i },
  {
    rule: "service worker or web manifest",
    test: /(^|\/)(sw|service-?worker)\.js$|\.webmanifest$/i,
  },
]

/** Text that must not appear in emitted HTML: analytics and remote runtime assets. */
export const FORBIDDEN_HTML: readonly { rule: string; test: RegExp }[] = [
  { rule: "Google Tag Manager", test: /googletagmanager|GTM-/ },
  {
    rule: "remote script or stylesheet",
    test: /<(script|link)[^>]+(src|href)="https?:\/\//i,
  },
  { rule: "absolute asset URL", test: /<(script|link)[^>]+(src|href)="\// },
]

export interface BundleItem {
  fileName: string
  type: "chunk" | "asset"
  moduleIds?: readonly string[]
  source?: string | Uint8Array
}

/** Every rule the bundle breaks; empty when it is clean. */
export const findViolations = (items: Iterable<BundleItem>): Violation[] => {
  const found: Violation[] = []
  for (const item of items) {
    for (const { rule, test } of FORBIDDEN_FILES)
      if (test.test(item.fileName) && !AUDITION_FILES.includes(item.fileName))
        found.push({ rule, item: item.fileName, chunk: item.fileName })
    for (const id of item.moduleIds ?? [])
      for (const { rule, test } of FORBIDDEN_MODULES)
        if (test.test(id)) found.push({ rule, item: id, chunk: item.fileName })
    if (item.fileName.endsWith(".html") && typeof item.source === "string")
      for (const { rule, test } of FORBIDDEN_HTML)
        if (test.test(item.source))
          found.push({ rule, item: item.fileName, chunk: item.fileName })
  }
  return found
}

/** Fails the build on any violation, naming each. */
export const pluginBundleCheck = (): Plugin => ({
  name: "puncher-plugin-bundle-check",
  apply: "build",
  enforce: "post",
  generateBundle(_options, bundle) {
    const violations = findViolations(
      Object.values(bundle).map((output) =>
        output.type === "chunk"
          ? {
              fileName: output.fileName,
              type: "chunk",
              moduleIds: output.moduleIds,
            }
          : { fileName: output.fileName, type: "asset", source: output.source },
      ),
    )
    if (violations.length > 0) {
      this.error(
        `The plugin editor bundle contains what it must not (issue #425):\n${violations
          .map(({ rule, item, chunk }) => `  - ${rule}: ${item} (in ${chunk})`)
          .join("\n")}`,
      )
    }
  },
})
