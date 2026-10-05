# Puncher design system

Run `npm run storybook` from the repository root (port 6006). Run
`npm run build:storybook` to produce `app/storybook-static`. The app preview
uses `npm run dev --workspace app` or the `midiseq-app` launch configuration.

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
| `button-bg`, `button-fg`, `button-hover` | Neutral Button |
| `button-active-bg`, `button-active-fg`, `button-active-hover` | Primary / active Button |
| `field-bg`, `field-fg`, `field-border`, `field-hover` | Split ComboBox parameter select and native Select; ComboBox hover matches the numeric input's 5% foreground tint |
| `tooltip-bg`, `tooltip-fg`, `tooltip-border` | Contextual Tooltip surface and text |
| `panel-bg` | Panel |
| `slider-track`, `slider-thumb` | Slider; live fields set the thumb to envelope color |
| `step-selected`, `step-selected-label` | StepPad selection ring and bold number; both default to `fg` for contrast |
| `step-playing`, `step-progress`, `step-label` | Playing fill, progress arc (inherits the playing number color), and default number |
| `roll-note-opacity` | Piano-roll background notes; defaults to 0.25, matching the velocity editor |
| `voice-0` … `voice-3`, `voice-on` | VoiceBadge and piano-roll notes; `voice` is the locally resolved identity |
| `focus`, `radius`, `control-height`, `disabled-opacity` | Focus and supported component dimensions/states |
| `font`, `mono-font` | Interface and musical-value typography |

Button, ComboBox and Select support comfortable density; other controls retain the
sequencer's compact geometry. Existing className utilities still override
component defaults. Default app colors and sizes are preserved.

## Catalog and verification

- **Foundations:** design language, all palette tokens, dark/light comparison,
  an inventory of the actual MDI and custom icons, and a theme lab with live
  editing, CSS validation, reset and CSS download. Icons use currentColor,
  with 12/16/20/24 px examples and labeled icon-button states.
- **Controls:** production button variants, steppers, sliders, selects, searchable
  combos, switches and checkboxes, with disabled, selected and invalid examples.
  Parameter selects use the production ComboBox: drag the unfocused value up
  or down, click to type/filter, or open the separate arrow. Velocity and
  modulation use the same Slider geometry; active modulation retains the
  envelope color. The slider catalog shows both idle and active states.
- **Sequencer:** reusable StepPad / VoiceBadge and an interactive workstation
  composition. These new primitives are available for adoption; they do not
  replace the application's specialized sequence grid. The example transport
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
- **Patterns:** the production dialog and accordion, context/menu-bar actions,
  the working modulation popover, and themed hover/focus tooltips. Menus and
  popovers inherit `background-secondary`, `popup-border`, `fg` and `shadow`.
  Tooltips supplement a control's accessible name and dismiss on Escape;
  their popup remains inside the theme wrapper.

Storybook's Accessibility panel reports contrast and semantic issues. Custom
colors are not automatically contrast-corrected: check text against surfaces,
voice counts against fills, and selected/focus indicators in both themes.
Voice numbers, selection rings, progress arcs and accessible step names keep
meaning available beyond color. Reduced motion is respected inside ThemeScope.

## Step states

The **Sequencer / Step pad / States** story labels each example. Normal,
rest and skip are sequencer modes; selection, playback and recording are
independent indicators, so several can be present at once.

| State | Behavior and appearance |
| --- | --- |
| Normal, with notes (`state="note"`) | Visited in sequence; filled with `step`, centered number. |
| Normal, empty (`hasNotes={false}`) | Still visited; transparent fill with a `step` ring. |
| Rest | Visited for its duration without notes; CC envelopes can still run. Uses a muted `step-rest` close to Skip, with a custom quarter-rest icon in place of the number. The accessible name retains the step number. |
| Skip | Bypassed; `step-skip` fill and tertiary number, no playing arc. |
| Selected | Open in the editor; high-contrast 3px ring and bold number. Does not imply playback. |
| Playing / auditioning | Accent fill (rest retains its own fill), on-surface number, production 1.12× bounce and rotating 15° progress arc. |
| Selected + playing | Selection ring remains visible around the playing fill and arc. |
| Recording target | Incoming MIDI writes here; the record-colored ring takes precedence over selection. |
| Disabled | Unavailable UI control; dimmed, not clickable or keyboard-focusable. Not a sequencer mode. |
| Keyboard focus | Separate focus outline; can coexist with selection. |
| Jump annotations (app) | Paired color dots outside the circle: source upper-right, destination lower-left. Independent of step mode. |

`StepArcGraphic` is shared by the app and catalog: a round-ended 15° segment
over the 2px border, centered at twelve o'clock at zero progress. One clockwise
revolution represents one step duration. The app's `StepArc` reads the audio
playhead every frame, repeats during Hold, freezes on pause and disappears
when playback/audition ends. Its clock behavior is unchanged.

The catalog loops the same graphic with `durationMs` (default 2000); the
workstation uses four beats at the chosen BPM. Pass `progress` from 0 to 1 for
externally controlled or frozen progress instead. The **Progress** story
exposes this control. Reduced motion freezes automatic catalog rotation.

Run `npm run typecheck --workspace app` and `npm test --workspace app` for the
theme contract and application quick suite. Button, input and workstation
stories include browser interaction checks in Storybook's Interactions panel.
