# Puncher design system

Run `pnpm storybook` from the repository root (port 6006). Run
`pnpm build:storybook` to produce `app/storybook-static`. The app preview
uses `pnpm --dir app dev` or the `midiseq-app` launch configuration.

## Design reference

Start with [Sequencer / Workstation / Grid](http://localhost:6006/?path=/story/sequencer-workstation--grid).
It renders the app's `SequencerEditor` with its first-run patch. Switch
themes in Storybook and resize the canvas to check the phone layout.
The other Workstation stories open Pitch classes, Intervals, Voice leading
and the chord progression dialog using the same buttons as the app.

When changing a layout, use the component on the current branch as the
reference. Keep the story responsible for example data and initial selection.
Check the result against the running app at the same viewport width.
Storybook skips startup, hardware MIDI access and patch autosave. The
transport runs silently. Export buttons can still download files.

## Pattern editor

The **Sequencer / Pattern editor** stories use the same four example voices
as the theme studio. Each story has its own disposable RootStore and Jotai
scope in `SequencerStoryScope`. The `patch` callback supplies example data
and `SelectDot` selects a dot through the app's own view state.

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
- **Open voice** shows the same selected dot at three widths. Mute and solo
  sit by the voice name. Enable controls whether the voice plays in the
  patch. The wand opens Presets beside Pattern, Pace, Rule and Velocity.
  Gate sets note duration. Transpose and its scale fit, Instrument and
  Channel follow. `VoiceOptions` moves controls into More voice settings
  according to the space left in the card.
- **Sequence row** shows `SequenceRow` on its own. In Workstation, the grid
  adds the chord progression button, step navigation and audition controls.
- **Timeline** shows `StepEditor`, including note chips, the chord diagram,
  jumps, voice lanes and the editable piano roll. Use the full workstation
  to check how the grid, lanes and roll respond to scrolling.
- **Phone** stories frame the production Step tab and sheets at 390 × 780.
  Below 768 px the workstation switches to Grid and Step tabs. Use Grid to
  open sequence settings or insert chords. Step holds the voice, dot and
  preset sheets.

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
| `voice-0` … `voice-3`, `voice-on-0` … `voice-on-3` | Each voice's colour (dots, VoiceBadge, piano-roll notes) and the text drawn on it (ratchet counts, note marks, voice numbers, voice-coloured buttons). A theme without `voice-on-N` keeps `on-surface` there. `voice` and `voice-on` are the locally resolved pair, set by `voiceStyle` |
| `focus`, `radius`, `control-height`, `disabled-opacity` | Focus and supported component dimensions/states |
| `font`, `mono-font` | Interface and musical-value typography. `font` leads with Geist Sans, the self-hosted variable UI font preloaded from the page's head (`assets/fonts/README.md`), with kerning, standard ligatures, contextual alternates and tabular numbers. `mono-font` keeps its own features |

Button, ComboBox, Select and Stepper support comfortable density; other controls retain the
sequencer's compact geometry. Existing className utilities still override
component defaults. Default app colors and sizes are preserved.

## Catalog and verification

- **Foundations:** design language, all palette tokens, dark/light comparison,
  an inventory of the actual MDI and custom icons, and a theme lab with live
  editing, CSS validation, reset and CSS download. The icon inventory
  follows the exports of `ui/mdi` and includes the custom step controls.
- **Controls:** production button variants, steppers, sliders, selects, searchable
  combos, switches and checkboxes, with disabled, selected and invalid examples.
  **Controls / Inputs / Grouped steppers** shows the one stepper form in both
  default themes: plain, formatted, signed, with a marker, invalid and at a limit.
  Parameter selects use the production ComboBox: drag the unfocused value up
  or down, click to type/filter, or open the separate arrow. Velocity and
  modulation use the same Slider geometry; active modulation retains the
  envelope color. The slider catalog shows both idle and active states.
- **Sequencer** includes the live workstation and individual StepPad states.
  The grid uses fluid pads with the player-driven `StepArc`. The piano roll
  uses `EnvelopeEditor` with a choice of step lengths and ruler zooms.
- **Piano roll envelope editor:** the production editor with separate Velocity,
  CC Ramps and CC Steps stories. Real lane tabs, lollipops, point editing,
  drawing, erasing, snapping, ruler zoom, note/value labels and CC context menus.
  Each story has a disposable RootStore and Jotai scope, in-memory settings,
  no MIDI access and no audio outputs.
- **Pattern editor:** the production dot language, voice lanes, open voice
  with its options strip, the sequence row at three widths, timeline (step editor, lanes, roll) and phone Step
  tab with its options and voice sheets; see [Pattern editor](#pattern-editor). The open
  voice and the sheets check themselves in the Interactions panel.
- **Patterns:** MIDI export for a sequence or a single step, context/menu-bar actions,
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

The standalone pad loops the same graphic with `durationMs` (default 2000).
The workstation follows the player clock. Pass `progress` from 0 to 1 for
externally controlled or frozen progress instead. The **Progress** story
exposes this control. Reduced motion freezes automatic catalog animation.

Run `pnpm --dir app typecheck` and `pnpm --dir app test` for the
theme contract and application quick suite. Button, input and workstation
stories include browser interaction checks in Storybook's Interactions panel.

The app grid breathes the spacing scale's grid step, 42 px, above and below its steps, and the steps are 6 px apart (see [Spacing](#spacing)); the steps stay golden rectangles as the grid shrinks on scroll.

### Proposed grid layouts

Use **Workstation / Grid · 64 steps** to check all eight columns.
These two Storybook-only changes live in `.storybook/grid-preview.css`.
Track the app implementation in [#615](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/615)
and [#616](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/616).
Remove the corresponding preview styles when each change ships.

The grid gives up side padding before shrinking below 85 px on desktop or 44 px on
phones. Scale names stay on one line and can move below the keys. Phones
keep at least 8 px around the grid for the focus ring and 24 px of row
height for the numbers. Below 768 px the grid and step editor have separate
tabs. The Chords swatch panel is desktop only. The phone's sequence summary
still offers Insert chord progression.
