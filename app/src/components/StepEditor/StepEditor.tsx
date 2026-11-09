import {
  inScale,
  modulatedVoice,
  noteNumberToName,
  rulePositions,
  StepState,
  stepPace,
  VoiceIndex,
} from "@midiseq/core"
import { comparer } from "mobx"
import {
  FC,
  HTMLAttributes,
  memo,
  ReactNode,
  useId,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { useSelectionActions } from "../../actions/selection"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useCopiedSteps,
  useSelectedStep,
  useStepEditorOpen,
} from "../../hooks/useSequencerView"
import {
  LocalizationKey,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { scaleLabel } from "../../theory/scales"
import { ScaleKeys } from "../Scale/ScaleKeys"
import { InsertChordsDialog, StepMenu } from "../SequenceGrid/StepMenu"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { focusAfter } from "../ui/focusAfter"
import { Point } from "../ui/Menu"
import {
  AlertIcon,
  ChevronDownIcon,
  CloseIcon,
  DotsHorizontalIcon,
  PlusIcon,
} from "../ui/mdi"
import { parseNoteText, sanitizeNoteText } from "../ui/noteInput"
import { paceLabel } from "../ui/PaceIcon"
import { GUTTER_RIGHT } from "../ui/Panel"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { LANES_WIDTH } from "../VoiceLanes/VoiceLane"
import { VoiceLanes } from "../VoiceLanes/VoiceLanes"
import { EnvelopeEditor } from "./EnvelopeEditor"
import { Column } from "./graphHeight"
import { hasJump, JumpPatcher } from "./JumpPatcher"
import { StepEditorMotion } from "./StepEditorMotion"

// a row of the step's notes or of what goes with them; `className` spaces it
const Row: FC<HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn("flex items-center", className)} {...props} />
)

const STATES: StepState[] = ["normal", "rest", "skip"]

// the whole step up or down, each by what it is named for
const TRANSPOSES: [number, LocalizationKey][] = [
  [-12, "sequencer-step-transpose-octave-down"],
  [-1, "sequencer-step-transpose-semitone-down"],
  [1, "sequencer-step-transpose-semitone-up"],
  [12, "sequencer-step-transpose-octave-up"],
]

// the most notes the "Notes per step" setting offers, whose rows the editor
// always has room for
const MAX_NOTES = 4

// The gutter beside the notes is as wide as the voice lanes' headers, so the
// notes line up with the lanes' dots below; in a narrow column it is only as
// wide as it needs to be, its keys over its labels.
const BODY = "grid grid-cols-[auto_minmax(0,1fr)]"
// a phone's body runs across its tab
const PHONE_GUTTER = "@min-[36rem]:grid-cols-[184px_minmax(0,1fr)]"
// The box's is narrower by the box's inset and its border, so it still ends
// where the lanes' headers do.
const BOX_GUTTER = "@min-[36rem]:grid-cols-[184px_minmax(0,1fr)]"

// a gutter's label, over its value
const LABEL = "text-tiny uppercase tracking-[0.06em] text-fg-tertiary"
const LABELLED = "m-0 text-small font-semibold text-fg"

// a dot in each voice's colour, as its lane's number has it, for the
// voices that can play a note
const VoiceDots: FC<{ voices: VoiceIndex[] }> = ({ voices }) => {
  const localized = useLocalization()
  return (
    <span
      role="img"
      aria-label={`${localized["sequencer-voices"]} ${voices.map((voice) => voice + 1).join(", ")}`}
      className="flex gap-bar"
    >
      {voices.map((voice) => (
        <span
          key={voice}
          className="h-2 w-2 rounded-full bg-voice"
          style={voiceStyle(voice)}
        />
      ))}
    </span>
  )
}

/**
 * The step in the editor, under the grid's actions: a header that is always
 * there — the step, its scale and pace, its notes as chips, and its state —
 * and under it, unless it is folded away, the notes to edit beside the
 * scale's keys, transposing, and the step's jump. Folded or not is
 * remembered. The voice lanes and the envelope editor follow it.
 *
 * `column` is the one the editor scrolls in, for the lanes and the roll to
 * fill. It sits under the grid, apart from it: the grid draws again each
 * time the sequence moves on.
 *
 * On a `phone` it has a tab of its own, and starts folded. Its header keeps
 * the step's scale and pace and its state, and the step's menu, as a press
 * held on a step opens it in the grid, takes the place of Copy, Paste and
 * Clear. The lanes are a phone's: the open voice in two rows of eight.
 */
export const StepEditor: FC<{
  column?: Column
  phone?: boolean
  // what goes over it on the same dots: the grid's actions
  lead?: ReactNode
}> = memo(({ column, phone = false, lead }) => {
  const [selected] = useSelectedStep()
  // the step and what it is held to, so edits elsewhere pass it by
  const { step, scale, maxNotesPerStep, pace } = usePatchSelector(
    (patch) => ({
      step: patch.steps[selected],
      scale: patch.scale,
      maxNotesPerStep: patch.maxNotesPerStep,
      // as the step lands, where its envelopes may set it
      pace: stepPace(patch, selected),
    }),
    [selected],
    comparer.shallow,
  )
  // each voice's rule as the step lands, where its envelopes may set it;
  // null for a voice that is off then, as they may switch it
  const rules = usePatchSelector(
    (patch) =>
      patch.voices.map((_, index) => {
        const voice = modulatedVoice(patch, index as VoiceIndex, selected, 0)
        return voice.enabled ? voice.rule : null
      }),
    [selected],
    comparer.structural,
  )
  const [copiedSteps] = useCopiedSteps()
  const [open, setOpen] = useStepEditorOpen(phone)
  // where the step's menu is open, under its button
  const [menu, setMenu] = useState<Point | null>(null)
  const [insertingChords, setInsertingChords] = useState(false)
  const selection = useSelectionActions()
  const localized = useLocalization()
  const format = useFormat()
  const stepMenu = localized["sequencer-step-more"]
  const body = useId()
  // the lanes and the roll under them, whose bottom a phone's roll keeps at
  // the window's
  const timeline = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  const {
    editStepState,
    addNote,
    editNote,
    removeNote,
    transpose,
    trimToLimit,
  } = usePatchEditor()

  // the step's notes, Add note and the jump, where the focus goes once a
  // note's or the jump's × has taken its own control away
  const noteList = useRef<HTMLDivElement>(null)

  // the step whose "Jump rule" was just clicked, so its jump shows before
  // it is set to anything
  const [openedJump, setOpenedJump] = useState<number | null>(null)

  const jumpShown = hasJump(step.jump) || openedJump === selected
  const beyondLimit = step.notes.length > maxNotesPerStep
  // the notes the voices play, lowest first, as the engine reads them
  const played = [...step.notes].sort((a, b) => a - b).slice(0, maxNotesPerStep)
  // the voices whose rules can come to the note at `rank` among them
  const voicesAt = (rank: number) =>
    rules.flatMap((rule, voice) =>
      rule !== null &&
      rulePositions(rule, played.length, voice as VoiceIndex).includes(rank)
        ? [voice as VoiceIndex]
        : [],
    )
  // each note as the editor shows it, in the step's own order
  const notes = step.notes.map((note) => {
    // past the limit, a note is among those too high to be played
    const rank = played.indexOf(note)
    return {
      note,
      beyond: rank === -1,
      voices: rank === -1 ? [] : voicesAt(rank),
      outside: scale !== null && !inScale(scale, note),
    }
  })

  return (
    <>
      <StepEditorMotion open={open} section={section} timeline={timeline} />
      {/* Beside the grid, running on to the lanes' header with no line
          across it, across the column however wide the step is; a phone's
          has a tab of its own. */}
      <div>
        <div>
          {lead}
          <section
            ref={section}
            aria-label={localized["sequencer-step-editor"]}
            // as wide as the lanes under it, so its gutter is over theirs
            className={cn("@container relative", !phone && LANES_WIDTH)}
            data-step-editor
          >
            {/* one 40 px row; in a narrow column, where the step's actions
            and state don't fit beside its number, they wrap under it rather
            than run out of sight. A phone's, with its menu in their place,
            stays one row, the scale giving way. */}
            <div
              className={cn(
                "box-border flex min-h-10 items-center gap-x-strip gap-y-label py-label ps-panel",
                phone ? "border-b border-divider" : "@max-[30rem]:flex-wrap",
                GUTTER_RIGHT,
              )}
              data-step-editor-header
            >
              {/* The chevron, the title, the scale and the chips are one
                  ground to click, which opens and closes the editor: the
                  chevron's button reaches over them all, so it is still the
                  one control, while the heading and the chips keep what
                  they are. It starts at the pane's edge, as the Patterns
                  pane under it does, the chevron where it was. */}
              <div
                className="relative -my-label -ms-panel flex min-w-0 items-center gap-x-strip self-stretch rounded-e-control py-label pe-strip ps-panel hover:bg-highlight has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-[var(--midiseq-focus,var(--midiseq-theme))] has-[button:focus-visible]:outline-solid"
                data-step-editor-toggle
              >
                <button
                  type="button"
                  aria-label={
                    localized[
                      open
                        ? "sequencer-step-editor-collapse"
                        : "sequencer-step-editor-expand"
                    ]
                  }
                  title={
                    localized[
                      open
                        ? "sequencer-step-editor-collapse"
                        : "sequencer-step-editor-expand"
                    ]
                  }
                  aria-expanded={open}
                  // the body is only there to point to while it is open
                  aria-controls={open ? body : undefined}
                  // The glyph's left edge is the Patterns label's: the button is as wide as
                  // the glyph and pulled in by its own padding, and the margin
                  // keeps the title where it was.
                  className="-ms-1 me-[0.65rem] flex h-[1.4rem] w-4 flex-none items-center justify-center text-fg-secondary outline-none after:absolute after:inset-0 after:content-['']"
                  onClick={() => setOpen(!open)}
                >
                  <ChevronDownIcon
                    size={16}
                    className={cn(
                      "transition-transform duration-150 motion-reduce:transition-none",
                      !open && "-rotate-90",
                    )}
                  />
                </button>
                <h2 className="m-0 flex-none text-[1rem] font-bold text-fg">
                  {/* two digits, as the pads number the steps */}
                  {format("sequencer-step-number", {
                    step: String(selected + 1).padStart(2, "0"),
                  })}
                </h2>
                {/* the scale the patch is in, and how long the step lasts; in a
              narrow column the gutter below has the scale */}
                <span
                  className={cn(
                    "min-w-0 truncate text-small text-fg-tertiary",
                    // a phone's header has the room, without the step's actions
                    !phone && "hidden @min-[30rem]:block",
                  )}
                  data-step-scale
                >
                  {[
                    scale === null ? null : scaleLabel(scale, format),
                    paceLabel(format, pace),
                  ]
                    .filter((part) => part !== null)
                    .join(" · ")}
                </span>
                {/* the notes, at a glance, folded or not; in a narrow column the
              rows below have them */}
                {notes.length > 0 && (
                  <ul
                    aria-label={localized["sequencer-step-notes"]}
                    className="m-0 hidden min-w-0 list-none gap-group overflow-hidden p-0 @min-[44rem]:flex"
                    data-note-chips
                  >
                    {notes.map(({ note, beyond, voices, outside }) => (
                      <li
                        key={note}
                        className={cn(
                          "flex h-[1.4rem] flex-none items-center gap-label rounded-[0.4rem] bg-background-dark px-2 font-mono text-small",
                          // struck through as well as red, so it isn't
                          // told by colour alone (1.4.1)
                          outside
                            ? "text-error line-through"
                            : "text-fg-secondary",
                          beyond && "opacity-45",
                        )}
                      >
                        {voices.map((voice) => (
                          <span
                            key={voice}
                            aria-hidden
                            className="h-[0.4rem] w-[0.4rem] rounded-full bg-voice"
                            style={voiceStyle(voice)}
                          />
                        ))}
                        {noteNumberToName(note)}
                        {outside && (
                          <span className="sr-only">
                            {", "}
                            {localized["sequencer-step-out-of-scale"]}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div
                className={cn(
                  "ms-auto flex flex-none items-center justify-end gap-strip",
                  !phone && "@max-[30rem]:shrink @max-[30rem]:flex-wrap",
                )}
              >
                {!phone && (
                  <ButtonGroup
                    aria-label={localized["sequencer-step-selection-edits"]}
                  >
                    <Button type="button" size="sm" onClick={selection.copy}>
                      <Localized name="sequencer-step-copy" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={copiedSteps === null}
                      onClick={selection.paste}
                    >
                      <Localized name="sequencer-step-paste" />
                    </Button>
                    <Button type="button" size="sm" onClick={selection.clear}>
                      <Localized name="sequencer-step-clear" />
                    </Button>
                  </ButtonGroup>
                )}
                <Select
                  compact
                  aria-label={localized["sequencer-step-state"]}
                  value={step.state}
                  onChange={(event) =>
                    editStepState(selected, event.target.value as StepState)
                  }
                >
                  {STATES.map((state) => (
                    <option key={state} value={state}>
                      {localized[`sequencer-step-state-${state}`]}
                    </option>
                  ))}
                </Select>
                {/* the step's menu, as a press held on the step opens it */}
                {phone && (
                  <IconButton
                    aria-label={stepMenu}
                    title={stepMenu}
                    aria-haspopup="menu"
                    aria-expanded={menu !== null}
                    className="h-7 w-7 bg-background-secondary"
                    // a press on it while the menu is open is the menu's to
                    // close, not a press elsewhere that closes it only for the
                    // click to open it again
                    onPointerDown={(event) => {
                      if (menu !== null) event.stopPropagation()
                    }}
                    onClick={(event) => {
                      const { right, bottom } =
                        event.currentTarget.getBoundingClientRect()
                      setMenu(
                        menu === null ? { x: right, y: bottom + 4 } : null,
                      )
                    }}
                  >
                    <DotsHorizontalIcon size={16} aria-hidden="true" />
                  </IconButton>
                )}
              </div>
            </div>

            {open && (
              // in a box of its own on the dots, as wide as the lanes, with
              // no sides; a phone's across its tab
              <div
                data-step-editor-motion-body
                className={cn(!phone && "pb-group @min-[48rem]:pb-strip")}
              >
                <div
                  id={body}
                  className={cn(
                    BODY,
                    "text-body",
                    phone
                      ? cn(PHONE_GUTTER, "border-b border-divider")
                      : cn(
                          BOX_GUTTER,
                          "border-x-0 border-y border-divider bg-background",
                        ),
                  )}
                  data-step-editor-body
                >
                  {/* the scale's keys, and how many notes the step has of those
                the voices can play */}
                  <div className="flex flex-col items-start gap-strip border-e border-divider px-panel py-strip @min-[36rem]:flex-row">
                    <ScaleKeys
                      scale={scale}
                      label={
                        scale === null
                          ? localized["sequencer-scale-none"]
                          : undefined
                      }
                    />

                    <dl className="m-0 flex flex-col gap-label">
                      <dt className={LABEL}>
                        {localized["sequencer-step-notes"]}
                      </dt>
                      <dd className={LABELLED} data-note-count>
                        {format("sequencer-step-notes-of", {
                          count: step.notes.length,
                          limit: maxNotesPerStep,
                        })}
                      </dd>
                      <dt className={LABEL}>{localized["sequencer-scale"]}</dt>
                      <dd className={LABELLED}>
                        {scale === null
                          ? localized["sequencer-scale-none"]
                          : scaleLabel(scale, format)}
                      </dd>
                    </dl>
                  </div>

                  <div
                    ref={noteList}
                    className={cn(
                      "flex min-w-0 flex-col gap-label ps-panel",
                      GUTTER_RIGHT,
                      "py-strip text-fg-secondary",
                    )}
                  >
                    {/* The notes always take the room of MAX_NOTES rows, so
                        the editor never changes height as playback moves
                        between steps: a hidden sizer of that many rows sets
                        the height, and the rows shown sit over it, scrolling
                        only when a step has more notes than that or its
                        over-limit warning shows. The rows' layer reaches 5px
                        past the sizer on every side, padded back in, so its
                        scrolling doesn't clip a focus ring (2px outline at a
                        3px offset, components.css). */}
                    <div className="relative">
                      <div
                        aria-hidden
                        data-notes-sizer
                        className="flex flex-col gap-label"
                        style={{ visibility: "hidden" }}
                      >
                        {Array.from({ length: MAX_NOTES }, (_, slot) => (
                          <Row
                            // biome-ignore lint/suspicious/noArrayIndexKey: sizer rows have no identity
                            key={slot}
                          >
                            <div className="grow">
                              <Stepper
                                label=""
                                value={60}
                                min={0}
                                max={127}
                                onChange={() => {}}
                              />
                            </div>
                          </Row>
                        ))}
                      </div>
                      <div className="absolute -inset-[5px] flex flex-col gap-label overflow-y-auto p-[5px]">
                        {notes.map(
                          ({ note, beyond, voices, outside }, position) => (
                            <Row
                              key={note}
                              className={cn(
                                "gap-group",
                                beyond && "opacity-45",
                              )}
                              data-beyond={beyond}
                              data-out-of-scale={outside}
                            >
                              <div className="grow">
                                <Stepper
                                  label={`${localized["sequencer-step-note"]} ${position + 1}`}
                                  value={note}
                                  min={0}
                                  max={127}
                                  format={noteNumberToName}
                                  parse={(text) => parseNoteText(text, note)}
                                  sanitize={sanitizeNoteText}
                                  invalid={outside}
                                  marker={
                                    voices.length > 0 ? (
                                      <VoiceDots voices={voices} />
                                    ) : undefined
                                  }
                                  onChange={(next) =>
                                    editNote(selected, position, next)
                                  }
                                />
                              </div>
                              {/* kept for every note while there is a scale, so the
                      notes line up whether or not they are in it */}
                              {scale !== null && (
                                <span
                                  className="flex w-4 flex-none justify-center text-error"
                                  title={
                                    outside
                                      ? localized["sequencer-step-out-of-scale"]
                                      : undefined
                                  }
                                >
                                  {outside && (
                                    <AlertIcon
                                      size={16}
                                      role="img"
                                      aria-label={
                                        localized["sequencer-step-out-of-scale"]
                                      }
                                    />
                                  )}
                                </span>
                              )}
                              <IconButton
                                bare
                                aria-label={format(
                                  "sequencer-step-remove-note-of",
                                  {
                                    note: position + 1,
                                  },
                                )}
                                title={localized["sequencer-step-remove-note"]}
                                data-note-remove
                                onClick={() => {
                                  removeNote(selected, position)
                                  // to the note that took its place, else the
                                  // one before, else Add note
                                  focusAfter(() => {
                                    const removes =
                                      noteList.current?.querySelectorAll(
                                        "[data-note-remove]",
                                      )
                                    return (
                                      removes?.[position] ??
                                      removes?.[position - 1] ??
                                      noteList.current?.querySelector(
                                        "[data-add-note]",
                                      )
                                    )
                                  })
                                }}
                              >
                                <CloseIcon size={16} />
                              </IconButton>
                            </Row>
                          ),
                        )}

                        {/* Room for every note a step can have, so the editor holds
                        its height as playback moves between steps with fewer
                        or more. Each empty slot is a hidden copy of a note's
                        row, so it is exactly as tall as one however the
                        stepper is styled. */}
                        {Array.from(
                          { length: Math.max(0, MAX_NOTES - notes.length) },
                          (_, slot) => (
                            <Row
                              // biome-ignore lint/suspicious/noArrayIndexKey: empty slots have no identity
                              key={`empty-${slot}`}
                              aria-hidden
                              data-empty-note
                              className="relative"
                            >
                              <div
                                className="grow"
                                style={{ visibility: "hidden" }}
                              >
                                <Stepper
                                  label=""
                                  value={60}
                                  min={0}
                                  max={127}
                                  onChange={() => {}}
                                />
                              </div>
                              {notes.length === 0 && slot === 0 && (
                                <div className="absolute inset-0 flex items-center text-fg-tertiary">
                                  <Localized name="sequencer-step-no-notes" />
                                </div>
                              )}
                            </Row>
                          ),
                        )}

                        {beyondLimit && (
                          <Row className="gap-strip">
                            <div className="text-yellow">
                              <Localized name="sequencer-step-over-limit" />
                            </div>
                            <div className="grow" />
                            <Button
                              type="button"
                              size="sm"
                              onClick={trimToLimit}
                            >
                              <Localized name="sequencer-step-trim" />
                            </Button>
                          </Row>
                        )}
                      </div>
                    </div>

                    {/* The step's actions, and its jump in their row once it
                        has one. The row is always as tall as the jump's
                        controls (the hidden ComboBox), so showing a jump
                        doesn't shift the layout. */}
                    <Row className="mt-group flex-wrap gap-strip">
                      <Button
                        type="button"
                        size="sm"
                        // filled as the button groups beside it are
                        className="ds-field-button"
                        data-add-note
                        onClick={() =>
                          addNote(
                            selected,
                            step.notes[step.notes.length - 1] ?? 60,
                          )
                        }
                      >
                        <PlusIcon size={14} />
                        <Localized name="sequencer-step-add-note" />
                      </Button>
                      {jumpShown ? (
                        <JumpPatcher
                          inline
                          onRemove={() => {
                            setOpenedJump(null)
                            // to Add jump, back in the jump's place
                            focusAfter(() =>
                              noteList.current?.querySelector(
                                "[data-add-jump]",
                              ),
                            )
                          }}
                        />
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="ds-field-button"
                          data-add-jump
                          onClick={() => setOpenedJump(selected)}
                        >
                          <PlusIcon size={14} />
                          <Localized name="sequencer-jump-add" />
                        </Button>
                      )}
                      <div
                        aria-hidden
                        inert
                        className="w-0 overflow-hidden"
                        style={{ visibility: "hidden" }}
                      >
                        <ComboBox value="" options={[]} onChange={() => {}} />
                      </div>
                      {/* the whole step up or down, at the far end */}
                      <ButtonGroup
                        className="ms-auto"
                        aria-label={localized["sequencer-step-transpose"]}
                      >
                        {TRANSPOSES.map(([semitones, name]) => (
                          <Button
                            key={semitones}
                            type="button"
                            size="sm"
                            className="font-mono"
                            // "+12" read out says nothing of what it does
                            aria-label={localized[name]}
                            title={localized[name]}
                            disabled={step.notes.length === 0}
                            onClick={() => transpose(selected, semitones)}
                          >
                            {semitones > 0 ? `+${semitones}` : semitones}
                          </Button>
                        ))}
                      </ButtonGroup>
                    </Row>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* A phone's room to grow into: as tall as the column's view, so the
          column scrolls on until the lane and the roll under it fill it.
          They are only as tall as the roll makes them. */}
      <div style={phone ? { minHeight: column?.view } : undefined}>
        <div ref={timeline} data-timeline>
          {/* every voice's pattern, across the column, between the step
              and the roll, its headers in line with the step's gutter */}
          <div className={cn(!phone && "@container flow-root")}>
            <VoiceLanes phone={phone} />
          </div>

          {/* the lane tabs, the tools, and the roll to the column's end */}
          {phone ? (
            <EnvelopeEditor step={selected} column={column} grows={timeline} />
          ) : (
            // Room to grow into under the lanes: as tall as the column's
            // view, so the column scrolls on past the lanes, the roll
            // growing as it does, until the lane tabs meet the sequence
            // bar and the editor fills the view. It is only as tall as the
            // roll makes it.
            <div style={{ minHeight: column?.view }} data-roll-room>
              <EnvelopeEditor step={selected} column={column} />
            </div>
          )}
        </div>
      </div>
      {menu !== null && (
        <StepMenu
          at={menu}
          onClose={() => setMenu(null)}
          onInsertChords={() => setInsertingChords(true)}
        />
      )}
      <InsertChordsDialog
        open={insertingChords}
        onClose={() => setInsertingChords(false)}
      />
    </>
  )
})
