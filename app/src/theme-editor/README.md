# Puncher theme studio

Run the `midiseq-app` development configuration and open `/theme` (normally
<http://localhost:3000/theme>). This is a separate Vite development entry;
it does not initialize the app's persisted patch, audio or MIDI. Its sample
sequencer uses the shared production controls with isolated demo state.

Start with Default dark or Default light. Choose a palette anchor, then move
its OKLCH lightness, chroma or hue. Linked colors receive the same deltas;
choose Whole palette to transform every color. Groups are editable, and a
blank group leaves a color unlinked. Rigid boundaries stop the selected group
together; Clamp limits each color independently. sRGB gamut mapping reduces
chroma when necessary. Drag points on the hue/chroma plot, use the accessible
sliders, or enter an anchor hex color. Each drag is a single undo step;
Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z undo and redo outside text fields. This follows the relational workflow of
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
