# Puncher theme studio

Run the `midiseq-app` development configuration and open `/theme` (normally
<http://localhost:3000/theme>). This is a separate Vite development entry;
it does not initialize the app's persisted patch, audio or MIDI. Its sample
sequencer uses the shared production controls with isolated demo state.

Start with Default dark or Default light. Choose a palette anchor, then move
its OKLCH lightness, chroma or hue. Linked colors receive the same deltas;
choose Whole palette to transform every color. Colors start in groups by
role: Surfaces, Text, Piano roll, Accent, Status, Voices and Markers (jumps
and collisions). The overlays at the ends of the scale (shadow, roll band,
on-surface, scrollbars) start unlinked, so they never pin a rigid move.
Groups are editable, and a blank group leaves a color unlinked; Group by role,
under the palette, puts a draft's token colors back in these groups. Rigid boundaries stop the selected group
together; Clamp limits each color independently. sRGB gamut mapping reduces
chroma when necessary. Drag points on the hue/chroma wheel or the lightness
rail beside it, use the sliders, or enter an anchor hex color. A color's
swatch opens a picker: lightness and chroma at its hue (the hatched part is
beyond sRGB), a hue strip, hex and values, and in Chromium browsers an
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
has no contrast guard, proportional boundary mode, VS Code import, or VSIX export.

Save project preserves the editable palette, links, role assignments, and
overrides. Import project validates that format before replacing the draft.
Undo restores the previous draft after import or starting a new theme. The
last draft autosaves under `puncher.theme-studio.project.v1`, independently of
Puncher's settings and patch storage.

Export native CSS into `app/src/theme/themes/`, then add the downloaded manifest
object to the array in `app/src/theme/themes/themes.json`. Choose it in Settings.
Keep a saved project alongside your development files. The manifest includes
`"source": "native"`; the existing CLI's `npm run theme -- --all` skips native
themes and preserves their CSS while regenerating themes from VS Code sources.

The Vite `themeEditor` plugin applies only during development. Production
`index.tsx` never imports this directory. `styles.css` excludes the directory
from Tailwind discovery, and editor styling is imported only by its own entry.
