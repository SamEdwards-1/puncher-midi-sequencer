import { describe, expect, it } from "vitest"
import { BundleItem, findViolations } from "../../scripts/pluginBundleCheck"

const APP = "C:/repo/app/src"
const chunk = (moduleIds: string[]): BundleItem => ({
  fileName: "assets/plugin-abc.js",
  type: "chunk",
  moduleIds,
})
const rules = (items: BundleItem[]) =>
  findViolations(items).map(({ rule }) => rule)

describe("the plugin bundle check", () => {
  it("passes the editor's own modules", () => {
    expect(
      rules([
        chunk([
          `${APP}/plugin/main.tsx`,
          `${APP}/stores/AppStore.ts`,
          `${APP}/components/App/AppShell.tsx`,
          `${APP}/platform/PlatformUI.tsx`,
          "C:/repo/node_modules/.pnpm/react@19.2.4/node_modules/react/index.js",
        ]),
        {
          fileName: "plugin.html",
          type: "asset",
          source: '<script src="./assets/plugin-abc.js"></script>',
        },
      ]),
    ).toEqual([])
  })

  it("rejects the browser's live synth and the audio encoders, wherever pnpm puts them", () => {
    expect(
      rules([
        chunk([
          "C:/repo/node_modules/.pnpm/spessasynth_lib@4.3.0/node_modules/spessasynth_lib/dist/index.js",
          "C:\\repo\\node_modules\\@breezystack\\lamejs\\index.js",
        ]),
      ]),
    ).toEqual(["package spessasynth_lib", "package @breezystack/lamejs"])
  })

  // #466: auditions are heard through the browser's built-in sound, so the
  // audition worker's synth, its Ogg decoder and the four audition modules
  // must get through, and the rest of src/audio (render and export) not
  it("passes the audition synth and nothing else of the app's audio code", () => {
    expect(
      rules([
        chunk([
          "C:/repo/node_modules/.pnpm/spessasynth_core@4.3.22/node_modules/spessasynth_core/dist/index.js",
          "C:/repo/node_modules/.pnpm/stb-vorbis@0.0.6/node_modules/stb-vorbis/dist/index.js",
          `${APP}/audio/synthPlay.ts`,
          `${APP}/audio/auditionRender.ts`,
          `${APP}/audio/audition.worker.ts?worker_file&type=module`,
          `${APP}/audio/AuditionSynth.ts`,
        ]),
      ]),
    ).toEqual([])
    expect(
      rules([
        chunk([
          `${APP}/audio/renderAudio.ts`,
          `${APP}/audio/encodeWav.ts`,
          `${APP}/audio/renderAudio.worker.ts`,
        ]),
      ]),
    ).toEqual(["app audio code", "app audio code", "app audio code"])
  })

  it("rejects the browser's synth, SoundFont, player and audio render modules", () => {
    expect(
      rules([
        chunk([
          `${APP}/stores/SynthStore.ts`,
          `${APP}/stores/SoundFontStore.ts`,
          `${APP}/services/SequencerPlayer.ts`,
          `${APP}/audio/audioExport.ts`,
          `${APP}/components/VoiceLanes/InstrumentField.tsx`,
          `${APP}/services/analytics.ts`,
        ]),
      ]),
    ).toEqual([
      "module src/stores/SynthStore",
      "module src/stores/SoundFontStore",
      "module src/services/SequencerPlayer",
      "app audio code",
      "module src/components/VoiceLanes/InstrumentField",
      "module src/services/analytics",
    ])
  })

  it("rejects the fake native bridge, which a production editor would talk to instead of the plugin", () => {
    expect(rules([chunk([`${APP}/plugin/fakeNativeBridge.ts`])])).toEqual([
      "module src/plugin/fakeNativeBridge",
    ])
  })

  it("passes the auditions' SoundFont and their worker", () => {
    expect(
      rules([
        { fileName: "soundfonts/MuseScore_General-0.2.0.sf3", type: "asset" },
        {
          fileName: "assets/audition.worker-x.js",
          type: "chunk",
          moduleIds: [],
        },
      ]),
    ).toEqual([])
  })

  it("rejects another SoundFont, audio workers and absolute or remote URLs", () => {
    expect(
      rules([
        { fileName: "soundfonts/FluidR3_GM.sf2", type: "asset" },
        {
          fileName: "assets/renderAudio.worker-x.js",
          type: "chunk",
          moduleIds: [],
        },
        {
          fileName: "plugin.html",
          type: "asset",
          source:
            '<script src="https://www.googletagmanager.com/gtm.js"></script><link href="/favicon.svg">',
        },
      ]),
    ).toEqual([
      "SoundFont file",
      "soundfonts folder",
      "audio worker",
      "Google Tag Manager",
      "remote script or stylesheet",
      "absolute asset URL",
    ])
  })
})
