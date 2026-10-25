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

  it("rejects the synth and audio codecs, wherever pnpm puts them", () => {
    expect(
      rules([
        chunk([
          "C:/repo/node_modules/.pnpm/spessasynth_core@4.3.22/node_modules/spessasynth_core/dist/index.js",
          "C:\\repo\\node_modules\\@breezystack\\lamejs\\index.js",
        ]),
      ]),
    ).toEqual(["package spessasynth_core", "package @breezystack/lamejs"])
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

  it("rejects SoundFont files, audio workers and absolute or remote URLs", () => {
    expect(
      rules([
        { fileName: "soundfonts/MuseScore_General-0.2.0.sf3", type: "asset" },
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
