/**
 * "Bind to CC" on the controls that are host parameters (#570): a right-click
 * (or the menu key) on one opens a small menu that arms native's learn of
 * the next CC from the host's track, stops it, or removes the binding.
 * Settings → MIDI lists the bindings (HostMIDISettings).
 *
 * Why this shape: the controls are the browser app's shared components, and
 * the plugin must not change them for a host feature. So the menu finds a
 * control by its accessible name, worked out from the same localized
 * strings the components use (hostParamLabels), walking up from what was
 * clicked: a Stepper's up and down buttons and an action's "live" suffix
 * included. pluginEditor.test.tsx checks every parameter's control is found
 * in the rendered editor, so a renamed label fails a test, not silently.
 */
import { FC, useEffect, useMemo, useState } from "react"
import { ContextMenu, MenuItem, type Point } from "../components/ui/Menu"
import { useMobxGetter } from "../hooks/useMobxSelector"
import {
  type Format,
  useFormat,
  useLocalization,
} from "../localize/useLocalization"
import type { CCBindingsStore } from "./CCBindingsStore"
import { HOST_PARAMS, type HostParam, hostParamId } from "./nativeBridge"

type Localized = ReturnType<typeof useLocalization>

/** Each host parameter's name, as Settings → MIDI lists it. */
export const hostParamName = (
  param: number,
  localized: Localized,
  format: Format,
): string => {
  const name: HostParam | undefined = HOST_PARAMS[param]
  switch (name) {
    case "hold":
    case "sync":
    case "flip":
    case "transpose":
      return localized[`sequencer-action-${name}`]
    case "mute1":
    case "mute2":
    case "mute3":
    case "mute4":
      return format("sequencer-voice-mute-of", { voice: Number(name.slice(4)) })
    case "solo":
      return localized["sequencer-voice-solo"]
    case "accent":
      return localized["sequencer-accent-amount"]
    case "pace":
      return localized["sequencer-pace"]
    case "notesPerStep":
      return localized["sequencer-max-notes"]
    case "syncVoices":
      return localized["sequencer-sync-voices"]
    default:
      return ""
  }
}

/** The accessible names of each host parameter's controls, to its ID. */
export const hostParamLabels = (
  localized: Localized,
  format: Format,
): Map<string, number> => {
  const labels = new Map<string, number>()
  const add = (label: string, param: HostParam) =>
    labels.set(label, hostParamId(param))
  for (const action of ["hold", "sync", "flip", "transpose"] as const)
    add(localized[`sequencer-action-${action}`], action)
  for (const voice of [1, 2, 3, 4] as const) {
    add(format("sequencer-voice-mute-of", { voice }), `mute${voice}`)
    add(format("sequencer-voice-solo-of", { voice }), "solo")
  }
  const accent = localized["sequencer-accent-amount"]
  add(accent, "accent")
  add(format("sequencer-stepper-down", { label: accent }), "accent")
  add(format("sequencer-stepper-up", { label: accent }), "accent")
  add(localized["sequencer-pace"], "pace")
  add(localized["sequencer-max-notes"], "notesPerStep")
  add(localized["sequencer-sync-voices"], "syncVoices")
  return labels
}

/**
 * The host parameter whose control `element` is or is inside, or null. An
 * action's name may carry a ", live" note after it.
 */
export const hostParamAt = (
  element: Element | null,
  labels: Map<string, number>,
): number | null => {
  for (let at = element, depth = 0; at !== null && depth < 8; depth++) {
    const label = at.getAttribute("aria-label")
    if (label !== null) {
      const param = labels.get(label) ?? labels.get(label.split(",")[0])
      if (param !== undefined) return param
    }
    at = at.parentElement
  }
  return null
}

export const HostParamMenu: FC<{
  store: CCBindingsStore
  target?: EventTarget
}> = ({ store, target }) => {
  const localized = useLocalization()
  const format = useFormat()
  const info = useMobxGetter(store, "info")
  const labels = useMemo(
    () => hostParamLabels(localized, format),
    [localized, format],
  )
  const [open, setOpen] = useState<{ param: number; at: Point } | null>(null)

  useEffect(() => {
    const on = target ?? (typeof document === "undefined" ? null : document)
    if (on === null) return
    const listener = (event: Event) => {
      const mouse = event as MouseEvent
      if (mouse.defaultPrevented || !(mouse.target instanceof Element)) return
      const param = hostParamAt(mouse.target, labels)
      if (param === null) return
      mouse.preventDefault()
      // from the keyboard (the menu key) there is no pointer: at the control
      const { left, top, width, height } = mouse.target.getBoundingClientRect()
      const at =
        mouse.clientX !== 0 || mouse.clientY !== 0
          ? { x: mouse.clientX, y: mouse.clientY }
          : { x: left + width / 2, y: top + height / 2 }
      setOpen({ param, at })
    }
    on.addEventListener("contextmenu", listener)
    return () => on.removeEventListener("contextmenu", listener)
  }, [labels, target])

  if (info === null || open === null) return null
  const { param } = open
  const bound = info.bindings.find((each) => each.param === param)
  const learning = info.learning === param
  return (
    <ContextMenu
      label={`${hostParamName(param, localized, format)}: ${localized["sequencer-cc-menu"]}`}
      at={open.at}
      onClose={() => setOpen(null)}
    >
      {(close) => (
        <>
          {learning ? (
            <MenuItem close={close} onSelect={() => store.cancel(param)}>
              {localized["sequencer-cc-cancel"]}
            </MenuItem>
          ) : (
            <MenuItem close={close} onSelect={() => store.learn(param)}>
              {localized["sequencer-cc-bind"]}
            </MenuItem>
          )}
          {bound !== undefined && (
            <MenuItem close={close} onSelect={() => store.unbind(param)}>
              {`${localized["sequencer-cc-unbind"]} (${format("sequencer-cc-binding", { cc: bound.cc, channel: bound.channel })})`}
            </MenuItem>
          )}
        </>
      )}
    </ContextMenu>
  )
}
