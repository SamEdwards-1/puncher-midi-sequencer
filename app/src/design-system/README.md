# Puncher design system

Run `pnpm storybook` from the repository root (port 6006). Run
`pnpm build:storybook` to produce `app/storybook-static`. The app preview
uses `pnpm --dir app dev` or the `midiseq-app` launch configuration.

## Pattern editor

The **Sequencer / Pattern editor** stories draw the production pattern
editor, direction A ("Timeline") from the design canvas at
<https://claude.ai/artifact/58AhBVY2qgieTgbJ4hXDLw>. One patch, with all
four voices at four paces and lengths and their dots carrying every option,
drives the voice lanes, the open voice, the timeline and the phone; each
story has a disposable RootStore and Jotai scope (`SequencerStoryScope`, whose
`patch` reworks the story's patch), and selects its dot through
`useSetSelectedDot()`, as a click or a right-click does. Everything in it is
spaced by the one scale under [Spacing](#spacing).

- **Dots** (story *Dot language*): every option on its own channel. Fill for
  on, a radial `divider` pip for off, a conic wedge for probability, 1.15× / 0.8× for
  accent, split hits for a ratchet, a corner pip for a condition, a white
  underline plus glow while playing, a white ring 2 px off when selected
  (and with keyboard focus, a round `focus` ring just outside it or the dot),
  its parts at 25% inside a dashed `divider` ring past the pattern's length, and while a note it played is
  pointed at in the roll, a pulse and its voice's pace as a note: the `pace`
  prop, drawn with `PaceIcon` in the PUNCHER Notes font
  (`assets/fonts`), sized to the dot and its ink centred in it, the pace the
  step in the editor has where the note starts, if it modulates it (a plain
  music note without one). 36 px on the
  open voice, 12 px pips elsewhere, keeping every state. The dot is
  `PatternDot` (`PatternDot.tsx`, styled in `components.css`). A pip keeps
  its collisions as small marks inside its 28 px row.
  A hold's bridge and a tie's slur are the lane's to draw (`RowMarks` in
  `VoiceLanes/VoiceLane.tsx`), not the dot's. Both join a dot to the one
  after, as the engine plays them: a hold sounds the dot's note on through
  the next, which plays nothing; a tie carries the dot's note into the
  next one's. On the pattern's last dot they come round to its first, drawn
  in two halves at the row's ends.
- **Lanes** (*Voice lanes*): each voice's sixteen cyclic dots in sixteen
  shared columns, so the four patterns line up schematically. The reach band
  (the dots this step plays, from wherever the voice has got to) is the
  accent colour at 14% with a 1 px edge, cut square where the pattern's end
  breaks it. A header per voice: number, instrument, mute, solo; the margin
  shows how many times the cycle plays in a step. These are `VoiceLanes` /
  `VoiceLane` (`components/VoiceLanes`), under the step editor and over the
  roll, with the patterns' import and export on the lanes' own header.
- **Open voice** (*Open voice*): selecting a dot — a click, which switches
  it too, or a right-click or a long-press, which don't — or a click on a
  lane's name opens its voice into a bordered card, three rows on the lanes'
  own columns (184 px name column · dots · 36 px margin). At the top the
  voice: its name, mute and solo in the name column (mute is its Enable,
  with Enable's gear), and from the dots' first column the `VoiceOptions`
  strip: Pace (with its note), Rule, Length (a slider, its value in its
  name), Transpose with its Scale fit, Velocity, and at the far end Channel
  and Instrument with the sync-instruments and built-in-synth buttons. Then
  numbered 36 px dots, the Pattern stepper at their head and the cycles in
  the margin. Then the dot's options in the `DotOptions` strip, Dot n · of m
  and its switch leading. Both strips use the production Toggle, ButtonGroup,
  Stepper, Slider and `ComboBox` (so nothing needs a native select), every
  setting a CC can drive with its gear (`Strip/Strip`); a voice's velocity and
  a dot's accent and velocity have none. Each strip's far end goes behind ⋯
  where the strip itself hasn't the room (measured, not the window): the
  voice's settings one after another, the least used first (Channel,
  Instrument, Velocity, Length, Transpose, Rule, Pace; `useStripFolds`),
  into a panel of the same controls in the strip's order; the dot's copy,
  paste, shift, swap, insert and reset edits into a menu; narrower still
  the dot's strip wraps, the name first. A phone's sheet has the
  edits as a grid. The other voices shrink to pip rows. The second click of
  a double-click, which opening moved the card under, goes to the dot or to
  nothing. A bare close × at the card's top-right corner, just inside its
  ring; Escape closes it, and the arrow keys, Home and End move along its
  dots. No option needs a right-click. The selected dot is view state,
  `useSelectedDot()`. The story draws the card at the states board's three
  widths: 1416 px with everything inline, 1100 px with Channel and
  Instrument behind ⋯, and 560 px with only Pace and Rule beside ⋯.
- **Sequence row** (*Sequence row*): the sequencer's settings, as a strip
  between the top bar and the grid in the grid's column
  (`SequenceRow/SequenceRow`), built from the dot strip's pieces
  (`Strip/Strip`): a small name over each control, what is lit in the theme
  colour. Its steps (Size, Pace with its note, Direction as six glyphs with
  the chosen one named over them, Loop with a custom loop's end beside it),
  Sync voices, Notes per step, then its pitch (the scale's tonic and name
  joined with the detect wand, Transpose joined with Recording fit), with no
  hairlines.
  Where the strip itself hasn't the room they go behind ⋯ one after
  another, the least used first (Sync voices, Notes per step, Transpose with
  Recording fit, Loop, Direction, Pace, Scale, Size; `useStripFolds`, as the
  voice strip does), so the row never wraps; ⋯ opens a small panel of the
  same controls in the row's order, gears and all. While Audition step is
  on, a copy of the selected step closes the row at its far right, after ⋯
  (`data-strip-tail`): a press sounds it, as a click on it in the grid does,
  and it waits while the sequence plays. The
  scales found in the notes head the scale menu, each with a bar for how
  well it fits. The story draws it at a wide grid column (1344 px), a 1440
  px window's (1100 px, its ⋯ panel open) and a narrow one (520 px). In the
  app it is stuck to the column's top, the grid shrinking under it as the
  column scrolls; there is no title bar over the grid, and the patch's name
  and Audition step sit on chips of the pane's ground in its top corners. With the
  sequencer's settings over the grid and a voice's in its card, the editor
  is the window's one column at every width (`SequencerEditor/layout.ts`);
  a phone has the sequencer's settings and a voice's in sheets (see Phone).
- **Timeline** (*Timeline*): `StepEditor` with its 40 px header (folded or
  not is remembered), the notes and the jump, then the lanes, the lane tabs,
  the CC tools and the ruler, and the roll, which takes all the remaining
  height. The roll is the envelope editor (`StepEditor/EnvelopeEditor`,
  `EnvelopeGraph`): the collapse-scale toggle in the ruler's corner over the
  keys, and across the column's full width the keys at their own width, the
  roll, and the 36 px axis, a modulated setting's longer value names reaching
  left over the roll. It doesn't line up with the lanes' columns: the roll
  has the width their header and margin would take. Every voice's notes are
  in full colour; a selected dot rings the notes of the dots its holds and
  ties join it to, and names the first
  ("Dot 4 · E4 · 109"); the playing dot's note glows under the playhead. In
  the app the grid starts no taller than leaves everything down to the roll,
  at its 240 px, in view, and no shorter than its smallest; the roll then
  grows to the window's bottom as the column scrolls. Once the grid is at its
  smallest it goes up with the editors under the sequence row, so they are
  never under it, until the lanes' header meets the row and the lanes and
  the roll fill the view under it. Keys that don't fit at 12 px a row
  scroll inside the roll while the values stay put.
- **Phone** (*Phone / Step tab*, *Phone / Options sheet*, *Phone / Voice
  sheet*, *Phone / Sequence sheet*): the one-column layout below 768 px
  (`STEP_UNDER_GRID` in `SequencerEditor/layout.ts`) has Grid · Step tabs.
  The Grid tab is the grid and its actions, under
  `SequenceRow/SequenceSummary`: one 56 px line, all of it one target,
  saying what the sequencer's settings are — size, the pace with its note,
  the direction's glyph, the loop, the scale, the transpose — that opens the
  Sequence sheet, the sequence row's controls as rows in its order and
  groups (a custom loop's end in a row under it, the scales found in the
  notes as chips under the scale, recording fit and notes per step as segmented
  bars), gears and all. The Step tab is `StepEditor/PhoneStep`: the step editor folded,
  with its menu in place of Copy · Paste · Clear, `VoiceLanes` with `phone`
  (the open voice as 2 × 8 with 44 px targets, pip rows for the others), the
  roll down to the window's bottom or, once a dot is selected, to the bar
  naming it, and the sheet, `DotOptions` with `sheet`. The open voice's
  head has its summary at a glance, then its settings button (sliders),
  mute with the Enable's gear, and solo; the button opens the Voice sheet,
  `VoiceOptions` with `sheet`: Pace, Pattern, Rule, Length (a slider across
  the row, its value beside it), Transpose with its scale fit, Velocity,
  Channel and Instrument with the sync and built-in synth buttons, gears
  and all. All three sheets are `Sheet/Sheet`: rows 44 px tall, each its name
  beside its control (`STRIP_SHEET` in `Strip/Strip`), a bare close × and
  Done. A tap switches a dot and opens its voice on it; a press held on one opens its voice without
  switching it; a finger drawn across a voice's dots paints them, opening
  nothing; a note tapped in the roll flashes its dot. The
  top bar keeps the logo's mark, one menu and the transport. The stories
  frame the tab in a 390 × 780 screen that keeps the sheet inside it.

## Spacing

One scale across the pattern editor: 16 px, and each step φ apart. The
deeper a thing sits, the step below it it takes. `styles.css` sets the steps
once, as `--midiseq-space-*` in a `:root` block of their own (no part of the
palette, the same in every theme), and Tailwind names them as spacing, so
`p-panel`, `gap-strip`, `mt-label`, `-ml-label` and the rest are utilities;
an arbitrary value or a stylesheet says `var(--midiseq-space-panel)`. The
*Foundations / Design language* story draws them.

| Step | px | Where |
| --- | --- | --- |
| `grid` | 42 | the grid's breathing, above and below its steps |
| `section` | 26 | a section's header: the Patterns row's height; the top bar's gaps |
| `panel` | 16 | every edge-to-content inset: the strips, the step editor, the lanes' names, the tools, a sheet |
| `strip` | 10 | within a strip: between its groups and its rows; the card's inner padding; the close × in from the card's corner |
| `group` | 6 | within a group: a pair (a stepper and its fit, the scale's selects and the wand); the card's ring in from the lane; the grid's steps apart; the edits' bars |
| `label` | 4 | a name over its control (`STRIP_NAMED`); a lane's name to its buttons |
| `bar` | 2 | inside a bar: between grouped buttons, as Instrument's two |

The open voice's ring sits 6 in from its lane and what is in it a further
10, so everything in it starts 16 in, level with the closed lanes' names
(the name button's own 4 px inset reaches out past the lane's, `-ml-label`,
so the number sits on it); its three rows keep the lanes' columns. A lane's
name, the Patterns header, the step editor, the CC tools and the sequence
row all start 16 in. Controls keep the app's own chrome: 27 px tall, 2 px
corners, 4 px on a bar of buttons, a button's or a chip's own padding; close
and remove buttons (the card's ×, a note's, the jump's, a CC's, an envelope
point's) are bare glyphs, `IconButton bare`. A phone keeps its 44 px touch
targets and takes the scale for its spacing where it has the room: the
narrowest phones keep the open voice's card 4 px in, for eight dots in a
row.

## Theme contract

Storybook currently registers **Default Dark** and **Default Light** only.
`presets.ts` reads their values from `styles.css`; it is a catalog-only module,
so the application does not ship Storybook or raw stylesheet copies.
Later, register another `{ id, name, type, tokens }` in `themePresets`; the
toolbar, gallery and theme lab all use that registry. This does not alter the
application's existing theme registry.

1. **Palette:** the existing `--midiseq-*` variables in `styles.css` provide
   independent surface, text, action, voice, jump, collision and editor colors.
2. **Semantic roles:** accent (`theme`), recording (`record`), modulation
   (`envelope`), voice identity and step states have distinct roles.
3. **Component overrides:** optional variables fall back to the palette at
   their point of use. Do not declare aliases such as `--button: var(--theme)`
   on `:root`: those resolve too early for nested palette overrides.

Import `styles.css` once, then use the public exports from `design-system`:

```tsx
import { Button, ThemeScope } from "./design-system"

<ThemeScope
  colorScheme="dark"
  density="comfortable"
  tokens={{
    theme: "oklch(64% 0.18 260)",
    "on-surface": "white",
    "voice-0": "#aa68f1",
    "button-active-bg": "var(--midiseq-voice-0)",
    radius: "8px",
  }}
>
  <Button primary>Voice action</Button>
</ThemeScope>
```

`ThemeScope` inherits its parent's palette and only overrides supplied tokens.
`colorScheme` controls native browser widgets, not the palette; supply colors
as tokens to change the palette. `style` can override individual CSS variables.
The scope never changes document attributes or local storage. Keep popups
inside it; a future portal must mount inside the same scope or copy its tokens.

| Override family | Used by |
| --- | --- |
| `button-bg`, `button-fg`, `button-hover` | Neutral Button. Stepper's − and + take `button-fg` for their glyph (default `fg-secondary`, `fg` while hovered) and `button-hover` for their hover fill; they have no fill of their own. |
| `button-active-bg`, `button-active-fg`, `button-active-hover` | Primary / active Button |
| `icon-toggle-fg`, `icon-toggle-hover`, `icon-toggle-active` | Standalone `IconToggleButton` for voice mute/solo: 24px glyphs in 32px targets, transparent in every state. Active state tints the glyph; `aria-pressed` exposes the state and keyboard focus keeps its outline. A `bare` `IconButton` (the open voice's and the phone sheet's close ×) takes `icon-toggle-fg` and `icon-toggle-hover` too: round, with no fill or tap highlight in any state, and keyboard focus draws a circle round it. Without `icon-toggle-hover` its hover goes past `fg`, lighter on a dark theme and darker on a light one. |
| `field-bg`, `field-fg`, `field-border`, `field-hover` | Shared field styling; text inputs, Stepper and split ComboBox controls use the same 5% foreground hover tint, including while focused. `field-hover` overrides that tint. Every numeric Stepper is one grouped field: a `field-border` frame on `field-bg`, − and + inside at its ends, the value centred in `mono-font` and `field-fg`. Hovering the value lights the whole field (a hovered button lights only itself); typing in it turns the frame `focus`, and doubles it on a live field, whose frame is already the envelope colour. It is as tall as a compact Select or a small ButtonGroup, so they line up in a row. |
| `tooltip-bg`, `tooltip-fg`, `tooltip-border` | Contextual Tooltip surface and text |
| `popover-bg`, `popover-fg`, `popover-border`, `popover-hover` | Context menus, parameter dropdowns, and editor popovers |
| `dialog-bg`, `dialog-backdrop` | Modal surface and scrim |
| `toggle-track`, `toggle-thumb`, `toggle-active` | Switch states |
| `panel-bg` | Panel |
| `slider-track`, `slider-thumb` | Slider; live modulation sets both track and thumb to the envelope accent. Live fields also set `field-fg` and `field-border` to that accent for numeric values, text and selects. Stopped or unmodulated controls use their normal tokens; pointing at or editing a live control shows its own value and normal color. |
| `step-border` | An empty step's outline, its only edge; a theme without one outlines it in `divider` (3:1, as the built-in two do), and the studio starts it as a palette color of its own at step's value, linked with the surfaces |
| `step-selected`, `step-selected-label` | StepPad selection border and bold number; border defaults to `theme`. Unset, the number follows the fill (below), or `fg` on an empty step |
| `step-playing`, `step-progress`, `step-label` | Playing fill, progress arc (the theme's darkest color, darkened to 3:1 against the accent where needed), and default number. Unset, every number on a fill is near-black or near-white by the fill's lightness, tinted with its hue, so no fill can hide it (`.ds-step` in components.css) |
| `grid-dot` | The dot pattern behind the sequence grid |
| `roll-note-opacity` | The Piano roll specimen's background notes; defaults to 0.25. The app's roll draws every note in full colour |
| `voice-0` … `voice-3`, `voice-on-0` … `voice-on-3` | Each voice's colour (dots, VoiceBadge, piano-roll notes) and the text drawn on it (ratchet counts, note marks, voice numbers, voice-coloured buttons). A theme without `voice-on-N` keeps `on-surface` there. `voice` and `voice-on` are the locally resolved pair, set by `voiceStyle` |
| `focus`, `radius`, `control-height`, `disabled-opacity` | Focus and supported component dimensions/states |
| `font`, `mono-font` | Interface and musical-value typography. `font` leads with booksss, the variable UI font inlined in the page's head (`assets/fonts/README.md`), with kern, case, lnum, tnum, zero and ss01 on wherever it is set; the `font-dnom` and `font-ordn` utilities add its denominators and ordinals to a run of text. `mono-font` keeps its own features |

Button, ComboBox, Select and Stepper support comfortable density; other controls retain the
sequencer's compact geometry. Existing className utilities still override
component defaults. Default app colors and sizes are preserved.

## Catalog and verification

- **Foundations:** design language, all palette tokens, dark/light comparison,
  an inventory of the actual MDI and custom icons, and a theme lab with live
  editing, CSS validation, reset and CSS download. Icons use currentColor,
  with 12/16/20/24 px examples and labeled icon-button states.
- **Controls:** production button variants, steppers, sliders, selects, searchable
  combos, switches and checkboxes, with disabled, selected and invalid examples.
  **Controls / Inputs / Grouped steppers** shows the one stepper form in both
  default themes: plain, formatted, signed, with a marker, invalid and at a limit.
  Parameter selects use the production ComboBox: drag the unfocused value up
  or down, click to type/filter, or open the separate arrow. Velocity and
  modulation use the same Slider geometry; active modulation retains the
  envelope color. The slider catalog shows both idle and active states.
- **Sequencer:** reusable StepPad / VoiceBadge and an interactive workstation
  composition. The app grid uses StepPad in fluid mode, with its audio-clock
  StepArc supplied through `playbackIndicator`. Grid selection, jumps, MIDI
  drag, edit animations and responsive sizing stay in SequenceGrid. Voice tabs
  use the centered VoiceNumber primitive; voice fields and envelope lanes share
  its voice identity helper. The example transport
  illustrates states with a silent looping progress arc; it does not sequence
  notes, send MIDI or play audio.
  The piano-roll specimen uses the production `bandBeats` and `rulerMarks`
  helpers, regroups on zoom and resize, and overlays `roll-band` below the
  notes on both light and dark key lanes. Zoom examples span 16 bars to half
  a beat; a dedicated Piano roll story exposes the visible span as a control.
- **Piano roll envelope editor:** the production editor with separate Velocity,
  CC Ramps and CC Steps stories. Real lane tabs, lollipops, point editing,
  drawing, erasing, snapping, ruler zoom, note/value labels and CC context menus.
  Each story has a disposable RootStore and Jotai scope, in-memory settings,
  no MIDI access and no audio outputs.
- **Pattern editor:** the production dot language, voice lanes, open voice
  with its options strip, the sequence row at three widths, timeline (step editor, lanes, roll) and phone Step
  tab with its options and voice sheets; see [Pattern editor](#pattern-editor). The open
  voice and the sheets check themselves in the Interactions panel.
- **Patterns:** the production dialog and accordion, context/menu-bar actions,
  the working modulation popover, and themed hover/focus tooltips. Menus and
  popovers inherit `background-secondary`, `popup-border`, `fg` and `shadow`.
  Compact app transport controls use Tooltip for their accessible context.
  Tooltips supplement a control's accessible name and dismiss on Escape;
  their popup remains inside the theme wrapper.

Storybook's Accessibility panel reports contrast and semantic issues. Custom
colors are not automatically contrast-corrected: check text against surfaces (the app's themes are held to the floors in `theme/contrast.ts` by `themes.test.ts`),
voice counts against fills, and selected/focus indicators in both themes.
Voice numbers, selection borders, progress arcs and accessible step names keep
meaning available beyond color. Reduced motion is respected inside ThemeScope.

## Step states

The **Sequencer / Step pad / States** story labels each example. Normal,
rest and skip are sequencer modes; selection, playback and recording are
independent indicators, so several can be present at once.

| State | Behavior and appearance |
| --- | --- |
| Normal, with notes (`state="note"`) | Visited in sequence; filled with `step`, two-digit number at the upper left. |
| Normal, empty (`hasNotes={false}`) | Still visited; `background` fill, so the grid's dots stay behind it, with a `step-border` outline (`divider`, 3:1 on the ground, where a theme has none). |
| Rest | Visited for its duration without notes; CC envelopes can still run. Uses a muted `step-rest` close to Skip, with a custom quarter-rest icon at the lower left, the height of the number's digits. The accessible name retains the step number. |
| Skip | Bypassed; `step-skip` fill and tertiary number, no playing arc. |
| Selected | Open in the editor; high-contrast 3px outline and bold number. Does not imply playback. |
| Playing / auditioning | Accent fill (rest retains its own fill), a number that follows the fill, unchanged pad size and a 15-degree spinner around the number. No border while playing. |
| Selected + playing | Bold number and 3px focus outline retain selection while playing or paused. |
| Recording target | Incoming MIDI writes here; the record-colored border takes precedence over selection while stopped. Playback hides the recording border; a selected playing step retains its focus outline. |
| Disabled | Unavailable UI control; dimmed, not clickable or keyboard-focusable. Not a sequencer mode. |
| Keyboard focus | 3px focus outline ringed by a 2px `fg` line, so it reads apart from selection and stays while the playhead passes; 150ms CSS transition. Reduced motion disables the transition. |
| Jump annotations (app) | Paired color target icons inside the pad: source upper-right, destination lower-right. Independent of step mode. |

The app root uses ThemeScope without choosing a palette or density: existing
settings and embedding themes continue to inherit normally. Production imports
only runtime primitives; presets, stories and catalog stores stay out of its bundle.
Reduced-motion settings suppress decorative bounces and catalog animation while
the production arc remains tied to the audio clock.

Steps are golden rectangles (1.618034:1) with 4px rounded corners and two-digit numbers at the upper left. The number scales from 0.9rem on the smallest steps to 1.1rem on the largest, its cap height top-aligned with the jump-source icon. The number, and the rest icon in the lower left, sit 1/φ of the number size in from the pad's corner; a rest between steps with notes replaces the number with a rest icon of the digits' height. Step tiles do not show voice markers. Each jump crosshair has its jump's letter (A–H, one per jump colour) beside it, so a source and its destination pair up without telling their colours apart (WCAG 1.4.1); a big pattern dot's collision chevrons carry their collision's number for the same reason.
The surface and selection border share the same outline. Playback never scales the pad or animates its border.

`StepArcGraphic` is shared by the app and catalog: a round-ended 15-degree spinner
centered on the number's digits and clear of them, centered at the top at zero progress. One clockwise
revolution represents one step duration. The app's `StepArc` reads the audio
playhead every frame, repeats during Hold, freezes on pause and disappears
when playback/audition ends. Its clock behavior is unchanged.

The catalog loops the same graphic with `durationMs` (default 2000); the
workstation uses four beats at the chosen BPM. Pass `progress` from 0 to 1 for
externally controlled or frozen progress instead. The **Progress** story
exposes this control. Reduced motion freezes automatic catalog animation.

Run `pnpm --dir app typecheck` and `pnpm --dir app test` for the
theme contract and application quick suite. Button, input and workstation
stories include browser interaction checks in Storybook's Interactions panel.

The app grid breathes the spacing scale's grid step, 42 px, above and below its steps, and the steps are 6 px apart (see [Spacing](#spacing)); the steps stay golden rectangles as the grid shrinks on scroll.

The scrollable app grid stops at 85px-wide steps (about 53px tall). The grid keeps its original rows and columns at every viewport width. Side padding is at least step width divided by phi. The shell is one column at every width from 768px, the sequencer's settings in a row over the grid and a voice's in its card among the lanes; a phone has tabs.
