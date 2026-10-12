# Puncher theme studio

Run the `midiseq-app` development configuration and open `/theme` (normally
<http://localhost:3000/theme>). This is a separate Vite development entry;
it does not initialize the app's persisted patch, audio or MIDI. Its preview
is the app's own pattern editor (`SequencerEditor`) on the Storybook stories'
demo patch (`design-system/demoPattern.tsx`), in isolated state, with voice 1
open on a dot and the CC 74 lane open: the top bar, the grid on its dot
pattern with the selected step's ring, the voice lanes and the open voice's
card, the step editor, and the envelope editor's lane tabs, tools, envelope
and roll. The preview's patch is in C major with an F#4 in the first step,
so the step editor shows a note out of key (its error state). Like the app, the editor scrolls in a window-high box (the roll
grows to fill it); the wheel scrolls it even while Pick colors is on.

Start with Default dark (Graphite Ink) or Default light (Inked Vellum), or
one of the saved themes under them in "Start a new theme": every
`theme/themes/*.puncher.json` (`savedThemes.ts`), opened as its project
with its groups and links. Save a project into that folder to list it there;
files sharing a name are told apart by file name. The two defaults were made
from `graphite-ink` and `inked-vellum`: to change one, open its project,
export, and copy the values into `styles.css`. Choose a palette anchor, then move
its OKLCH lightness, chroma or hue. Linked colors receive the same deltas;
choose Whole palette to transform every color. Colors start in groups by
role: Surfaces, Text, Piano roll, Accent (with the selected step's ring,
`step-ring`), Status, Voices and Markers (jumps and collisions). The overlays
at the ends of the scale (shadow, roll band, on-surface, scrollbars) start
unlinked, so they never pin a rigid move, and so does the grid's dot pattern
(`grid-dot`), which sits just off the background. A draft saved before a
palette token existed gets it as it opens: the ring at the draft's accent,
anything else at the matching default theme's value.
Groups are editable, and a blank group leaves a color unlinked; Group by role,
under the palette, puts a draft's token colors back in these groups. Rigid boundaries stop the selected group
together; Clamp limits each color independently. sRGB gamut mapping reduces
chroma when necessary. Drag points on the hue/chroma wheel or the lightness
rail beside it, use the sliders, or enter an anchor hex color. A color's
swatch opens a picker: lightness and chroma at its hue (the hatched part is
beyond sRGB) with a hue strip, or, switched to H × C as in
[Tristen's HCL picker](https://tristen.ca/hcl-picker/), hue and chroma at its
lightness with a lightness strip, for picking hues at an even lightness (the
choice is remembered); hex and values; and in Chromium browsers an
eyedropper that takes a color from anywhere on the screen. Dashed lines
join the anchor to the colors that follow it, and hovering a point names the
tokens that use it. Slider values, and the role offsets, drag up and down like
the app's steppers, or take typed values. Each drag is a single undo step;
Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z undo and redo outside text fields.

In the palette list, the link button unlinks a color so it stays put while its
group moves, and links it back to the same group. Reset returns a moved color
to where it started (for an older draft, where it was when opened). With Pick
colors on, clicking the preview selects the palette color behind what was
clicked: its text color on a glyph or icon, its border near an edge, otherwise
its fill. A card lists all three to switch between. Drag the editor's edge to
widen it; the wheel grows with it. This follows the relational workflow of
[ThemePunch](https://themepunch.netlify.app/) and its
[source](https://github.com/SamEdwards-1/vscode-theme-generator).

Roles assign palette colors to Puncher tokens with optional lightness offsets
and opacity. CSS overrides support component-specific values and expressions.
Contrast checks report a selection of important pairs; they do not prevent
edits or guarantee overall accessibility. Unlike ThemePunch, this first version
has no contrast guard, proportional boundary mode, or VSIX export.

From VS Code… takes a pasted VS Code color theme (its `*-color-theme.json`, or
the output of *Developer: Generate Color Theme From Current Settings*; comments
and trailing commas are fine) and makes it the draft. It runs the same
converter as `npm run theme` (`theme/fromVSCode.ts`, via `fromVSCodeProject.ts`)
with its default options, so a theme that needs `--accent`, `--voices` or
`--drama` to look right converts as the CLI does without them; adjust the
palette afterwards. Non-color tokens come from the default theme of the same
kind. The status line lists what the theme left out and how it was filled in.
The theme keeps its own `"name"`; one without (a settings export, say) is
named by Claude a moment after converting (`nameFromClaude`, a fast model),
unless the name was changed in the meantime. With no key it stays "Untitled
VS Code theme".

Fix with Claude opens a direction panel (`ClaudeDirection.tsx`): sliders for
Change (polish to reinvent: how far Claude may stray), Drama, Temperature and
Colour, mood chips, a brief, an optional reference image (scaled to 1024 px
and sent as JPEG, not kept), a Dark | Light toggle (on the draft's own kind
each visit; the other one asks Claude to turn it over, and the takes come
back that kind whatever Claude answers), what to keep (accent, voices,
name), and one take or three. What each control tells Claude is in
`claudeFix.ts` (`SLIDERS`, `directionText`); the panel remembers the last
direction. Claude reworks the palette and roles to that direction, still
minding hierarchy and contrast, and names the result.

Three takes are asked for side by side, each told a different reading, and
open in a popover under the button as they arrive: a name, a swatch strip,
and any contrast checks still falling short (Claude can't run them), with
Claude's account on hover. The first to arrive is tried on at once as one
undoable change; picking another swaps it in place of that one while it is
still the last change, so Undo goes back to the draft from before Claude,
and becomes a step of its own once the draft has moved on. ×, Escape or a
press outside closes the popover, keeping the take that's on; the direction
panel's "Show the last takes" opens it again until the next run. Save on a
take, or Save all, writes each as a project file, as Save project does
(`download.ts`, named without the theme id's "custom-"), to open later with
Import project; takes sharing a name are saved with their take number. The
calls go through the dev server
(`scripts/themeClaude.ts`), which holds the key: put `ANTHROPIC_API_KEY=...`
in `app/.env.local` (gitignored) or the environment; it is read on each
request. Never name it `VITE_ANTHROPIC_API_KEY`: Vite would hand it to the
page. Each answer is checked before it is applied (`claudeFix.ts`): unknown
colors and tokens are dropped, what the direction kept is left alone, values
are kept in range, and a name is tidied to one plain line of at most 40
characters.

Save project preserves the editable palette, links, role assignments, and
overrides. Import project validates that format before replacing the draft.
Undo restores the previous draft after an import, a VS Code conversion, or
starting a new theme. The
last draft autosaves under `puncher.theme-studio.project.v1`, independently of
Puncher's settings and patch storage.

To put a theme in the app, save the project into `app/src/theme/themes/`.
The build makes every `*.puncher.json` there a theme for Settings, with no
export step (`scripts/savedThemes.ts`, a Vite plugin that also runs under
Vitest and reloads the dev server when a project is added, changed or
removed). Its id is `custom-` plus the file's name, so takes saved under one
name stay separate themes; a shared name gets the file's name after it in
Settings. Only the resolved tokens ship, not the project JSON. Download theme
CSS is still there for using a theme elsewhere.

## Keeping it fast

Every color change rewrites `--midiseq-*` on the preview's root, and custom
properties inherit, so it restyles every preview element still rendered
(~1,400, ~10–20 ms); that is the floor for a drag, and the rest must stay off
that path. Measure in
headless Edge over CDP (long tasks, `UpdateLayoutTree` element counts), not in
a hidden Browser pane. The guards, each commented where it lives:

- Pick colors puts a layer over the preview (`te-inspect-layer`) and hit-tests
  through it (`inspect.ts`); never toggle the preview's own pointer-events,
  which restyled all of it twice per mouse move. The layer hands the wheel on.
- `tokensOf` probes with the preview hidden, so a pick costs ~0.1 s, not ~5 s.
- `data-moving` turns the preview's transitions off during a drag.
- From a drag's first move to its release, the preview's subtrees with
  nothing in view are shelved (`offscreen.ts`): `content-visibility: hidden`
  at their exact size, so they skip restyling and nothing on screen moves.
  At 1440×900 a move restyles ~575 elements, not ~1,410, and the slider's
  p95 frame drops from 40 to 20 ms. Scrolling or resizing unshelves them at
  once. Splitting the studio's selectors or throttling writes to rAF was
  measured too and isn't worth it: pointer moves already arrive once a frame,
  and the selectors are ~2 ms of a restyle.
- The pane width (`--te-pane`) is a non-inherited `@property`, so dragging the
  splitter doesn't restyle the page.
- Drags measure their box at the press, never per move.
- Palette rows, the wheel and the rail are memoised with stable handlers
  (`useStable`); a closed Roles group doesn't render its roles.

The Vite `themeEditor` plugin applies only during development. Production
`index.tsx` never imports this directory. `styles.css` excludes the directory
from Tailwind discovery, and editor styling is imported only by its own entry.
