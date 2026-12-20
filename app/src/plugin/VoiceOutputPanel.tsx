/**
 * A voice output's editor (#464, plugin/VoiceLinks.h): the whole window
 * while this instance is one, in place of the sequencer. It has no pattern
 * of its own, so all it shows is which main it plays (by instance number,
 * as host reports name them), which voice, and the link's state, plus the
 * way back to being a main. Every change is a `voiceOutput` request; what
 * shows is what native's `outputs` answered.
 */
import { VoiceIndex } from "@midiseq/core"
import { FC, useId } from "react"
import { Button } from "../components/ui/Button"
import { Select } from "../components/ui/Select"
import { ThemeScope } from "../design-system/ThemeScope"
import { useMobxGetter } from "../hooks/useMobxSelector"
import { useFormat, useLocalization } from "../localize/useLocalization"
import type { LinkState } from "./nativeBridge"
import type { VoiceOutputsStore } from "./VoiceOutputsStore"

const VOICES: readonly VoiceIndex[] = [0, 1, 2, 3]

const STATE_KEYS = {
  linked: "plugin-output-linked",
  mainMissing: "plugin-output-main-missing",
  mainStopped: "plugin-output-main-stopped",
} as const satisfies Record<LinkState, string>

export const VoiceOutputPanel: FC<{ store: VoiceOutputsStore }> = ({
  store,
}) => {
  // `outputs` alone: a getter for a derived array (otherMains) would hand
  // useSyncExternalStore a new array on every read
  const outputs = useMobxGetter(store, "outputs")
  const localized = useLocalization()
  const format = useFormat()
  const mainId = useId()
  const voiceId = useId()
  if (outputs === null) return null
  const others = outputs.mains.filter((each) => each !== outputs.instance)
  // the main it names stays a choice while it is missing, so the select
  // shows what is linked rather than falling back to another main
  const mains =
    outputs.main === null || others.includes(outputs.main)
      ? others
      : [...others, outputs.main].sort((a, b) => a - b)
  const state = outputs.link ?? "mainMissing"
  return (
    <ThemeScope className="flex h-full flex-col items-start gap-group overflow-auto bg-background p-6 text-fg">
      <h1 className="m-0 text-title">
        {format("plugin-output-title", { instance: outputs.instance })}
      </h1>
      <div className="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-2">
        <label htmlFor={mainId} className="text-body">
          {localized["plugin-output-main"]}
        </label>
        <Select
          id={mainId}
          value={outputs.main ?? ""}
          onChange={(event) =>
            store.link(
              event.target.value === "" ? null : Number(event.target.value),
              outputs.voice,
            )
          }
        >
          <option value="">{localized["plugin-output-main-none"]}</option>
          {mains.map((number) => (
            <option key={number} value={number}>
              {format("plugin-output-main-option", { number })}
            </option>
          ))}
        </Select>
        <label htmlFor={voiceId} className="text-body">
          {localized["plugin-output-voice"]}
        </label>
        <Select
          id={voiceId}
          value={outputs.voice}
          onChange={(event) =>
            store.link(outputs.main, Number(event.target.value) as VoiceIndex)
          }
        >
          {VOICES.map((voice) => (
            <option key={voice} value={voice}>
              {format("plugin-output-voice-option", { voice: voice + 1 })}
            </option>
          ))}
        </Select>
        <span className="text-body">{localized["plugin-output-state"]}</span>
        <output data-link={state} className="text-body text-fg-secondary">
          {localized[STATE_KEYS[state]]}
        </output>
      </div>
      <p className="m-0 max-w-md text-body text-fg-secondary">
        {localized["plugin-output-routing"]}
      </p>
      <Button type="button" onClick={() => store.becomeMain()}>
        {localized["plugin-output-make-main"]}
      </Button>
    </ThemeScope>
  )
}
