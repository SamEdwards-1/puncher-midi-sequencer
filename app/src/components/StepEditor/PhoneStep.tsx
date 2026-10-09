import {
  GM_PROGRAMS,
  PatternStepJSON,
  playedVelocity,
  shownAccent,
  VoiceDot,
} from "@midiseq/core"
import ChevronUpIcon from "mdi-react/ChevronUpIcon"
import { comparer } from "mobx"
import {
  CSSProperties,
  FC,
  RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { usePatchSelector } from "../../hooks/usePatch"
import { useSelectedDot } from "../../hooks/useSequencerView"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { conditionLabel } from "../Modulation/labels"
import { Button } from "../ui/Button"
import { cn } from "../ui/cn"
import { useScrollbarGutter } from "../ui/Panel"
import { Sheet } from "../ui/Sheet"
import { DotOptions } from "../VoiceLanes/DotOptions"
import { Column } from "./graphHeight"
import { StepEditor } from "./StepEditor"

// The roll's smallest on a phone, where it takes whatever height the open
// voice and the pip rows leave it; its keys scroll inside it.
const PHONE_GRAPH = 160

const useHeight = (ref: RefObject<HTMLElement | null>) => {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return
    }
    const measure = () => setHeight(element.clientHeight)
    measure()
    if (typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return height
}

/**
 * The Step tab on a phone: the step editor's header, folded to start with,
 * the open voice two rows of eight over the others' pip rows, and the roll
 * taking the height that is left; under them all, once a dot is selected,
 * a bar naming it, its Options opening a sheet with all of the dot's
 * options.
 */
export const PhoneStep: FC<{ className?: string }> = ({ className }) => {
  const scroller = useRef<HTMLDivElement>(null)
  const view = useHeight(scroller)
  const gutter = useScrollbarGutter(scroller)
  const column: Column = useMemo(
    () => ({ scroller, view, minGraph: PHONE_GRAPH }),
    [view],
  )
  return (
    <div className={cn("flex flex-col", className)} data-phone-step>
      <div
        ref={scroller}
        data-step-scroller
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ "--scrollbar-gutter": `${gutter}px` } as CSSProperties}
      >
        <StepEditor column={column} phone />
      </div>
      <DotBar />
    </div>
  )
}

/**
 * A dot's options at a glance, as the bar and the sheet name them: off if
 * it is, then whichever of articulation, accent, ratchet, chance and
 * condition it has, with the velocity it plays at always.
 */
const useDotSummary = (at: VoiceDot | null) => {
  const localized = useLocalization()
  const { accentAmount } = useAccentAmount()
  const found = usePatchSelector(
    (patch) =>
      at === null
        ? null
        : {
            dot: patch.voices[at.voice].pattern[at.dot] as PatternStepJSON,
            velocity: patch.voices[at.voice].velocity,
            program: patch.voices[at.voice].program,
          },
    [at?.voice, at?.dot],
    comparer.shallow,
  )
  if (found === null) {
    return null
  }
  const { dot, velocity, program } = found
  const accent = shownAccent(velocity, accentAmount, dot)
  const parts = [
    dot.on ? null : localized["sequencer-dot-off"],
    dot.articulation === "none"
      ? null
      : localized[`sequencer-dot-articulation-${dot.articulation}`],
    accent === "none"
      ? null
      : `${localized["sequencer-dot-accent"]} ${accent === "-" ? "−" : "+"}`,
    String(playedVelocity(velocity, accentAmount, dot)),
    dot.ratchet > 1 ? `${dot.ratchet}×` : null,
    dot.probability < 100 ? `${dot.probability}%` : null,
    dot.condition === "always"
      ? null
      : conditionLabel(dot.condition, localized),
  ]
  return {
    dot,
    instrument: GM_PROGRAMS[program],
    summary: parts.filter((part) => part !== null).join(" · "),
  }
}

/**
 * The bar under the roll: the dot selected, its voice and its options, and
 * the button that opens them all in a sheet. With none selected there is no
 * bar, and the roll has its height.
 */
const DotBar: FC = () => {
  const selectedDot = useSelectedDot()
  const shown = useDotSummary(selectedDot)
  const localized = useLocalization()
  const format = useFormat()
  const [sheet, setSheet] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const closeSheet = () => {
    setSheet(false)
    bar.current
      ?.querySelector<HTMLElement>("[data-dot-options-button]")
      ?.focus({ preventScroll: true })
  }
  if (selectedDot === null || shown === null) {
    return null
  }
  return (
    <div
      ref={bar}
      data-dot-bar
      className="flex h-16 flex-none items-center gap-2.5 border-t border-divider px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-0"
      style={voiceStyle(selectedDot.voice)}
    >
      <VoiceNumber
        voice={selectedDot.voice}
        aria-hidden="true"
        className="h-7 w-7 basis-7 text-[0.75rem]"
      />
      <div className="flex min-w-0 flex-1 flex-col" aria-live="polite">
        <b className="truncate text-body font-semibold text-fg">
          {format("sequencer-dot-name", {
            dot: selectedDot.dot + 1,
            instrument: shown.instrument,
          })}
        </b>
        <small
          className="truncate font-mono text-tiny text-fg-tertiary"
          data-dot-summary
        >
          {shown.summary}
        </small>
      </div>
      <Button
        primary
        data-dot-options-button
        aria-haspopup="dialog"
        aria-expanded={sheet}
        aria-label={format("sequencer-dot-options-of", {
          voice: selectedDot.voice + 1,
          dot: selectedDot.dot + 1,
        })}
        className="h-11 flex-none rounded-[10px] font-semibold"
        onClick={() => setSheet(true)}
      >
        {localized["sequencer-dot-options"]}
        <ChevronUpIcon size={16} aria-hidden="true" />
      </Button>
      {sheet && (
        <DotSheet
          at={selectedDot}
          dot={shown.dot}
          title={format("sequencer-dot-name", {
            dot: selectedDot.dot + 1,
            instrument: shown.instrument,
          })}
          summary={shown.summary}
          onClose={closeSheet}
        />
      )}
    </div>
  )
}

/**
 * The dot's options in a sheet: the switch, the choices, the velocity and
 * the menus as rows 44 px tall, and the edits as a grid of buttons.
 */
const DotSheet: FC<{
  at: VoiceDot
  dot: PatternStepJSON
  title: string
  summary: string
  onClose: () => void
}> = ({ at, dot, title, summary, onClose }) => {
  const localized = useLocalization()
  const format = useFormat()
  return (
    <Sheet
      kind="dot"
      label={format("sequencer-dot-options-of", {
        voice: at.voice + 1,
        dot: at.dot + 1,
      })}
      lead={
        <VoiceNumber
          voice={at.voice}
          aria-hidden="true"
          className="h-[1.9rem] w-[1.9rem] basis-[1.9rem] text-[0.8rem]"
        />
      }
      title={title}
      summary={summary}
      closeLabel={localized["sequencer-dot-options-close"]}
      doneLabel={localized["sequencer-dot-done"]}
      onClose={onClose}
      style={voiceStyle(at.voice)}
    >
      <DotOptions voiceIndex={at.voice} dotIndex={at.dot} dot={dot} sheet />
    </Sheet>
  )
}
