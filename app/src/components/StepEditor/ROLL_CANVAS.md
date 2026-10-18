# Piano-roll canvas rendering (#337)

The roll in `EnvelopeGraph.tsx` used to draw every key row, grid line and
note as its own SVG element. The dense layers now go on canvases
(`RollCanvas.tsx`, drawn by `rollLayers.ts`). The SVG keeps everything that
has to be interactive, accessible or per-frame.

## Layers, bottom up

| Layer | Drawn by | Redrawn when |
| --- | --- | --- |
| background, key rows, step bands, grid lines | canvas `grid` | zoom, pan, resize, pixel ratio, theme |
| notes, hold stops, tie slurs | canvas `notes` | a note or articulation changes |
| pointed and lit bars (with their holds/ties), selection rings | canvas `highlights` | hover, selection |
| sounding notes, envelope, points (ARIA options), playhead, readouts, eraser | SVG | unchanged: per-frame layers already write only the attributes that move (#334) |

Each canvas compares a hash of the numbers it's drawn from (`layerKey`).
A render that rebuilds equal arrays draws nothing. A change of size, pixel
ratio, theme (a `MutationObserver` on the theme attributes and inline style
of every ancestor, so a `ThemeScope` like the theme editor's preview counts)
or a restored context redraws every layer. While `onscreen` is false
(`useOnscreen`) nothing is drawn, and the first render back catches up.
Content wholly outside the canvas is skipped.

Hit-testing, drag capture, context menus, snapping and keyboard access don't
change. They stay on the SVG over the canvases, which reads the same bars
(`hitBar`, with its later-bar-wins rule for duplicate times).

**Fallback.** Where no 2D context can be had (jsdom, or a context lost and
not yet restored), `onSupport(false)` tells the caller to draw these layers
as SVG, as before. Tests run on this path. The canvas path has its own tests
against a recording context (`RollCanvas.test.tsx`).

**Known difference from the SVG.** The selection rings sit under the SVG
sounding-note glow instead of over it. Notes keep the SVG's order, so where
bars overlap the one on top is the one `hitBar` finds.

## Weighed and not adopted

**WASM geometry and hit-testing.** The roll's geometry is a few hundred to a
few thousand rectangles from plain arithmetic, and `hitBar` is one linear
pass per pointer move: microseconds in JS. The engine's WASM module lives in
the playback and batch workers. Using it here means either loading a second
instance on the main thread or a worker round trip per pointer move. Each
costs more than the work it would replace, and the round trip adds latency to
hover. The cost the issue is after was the DOM and its reconciliation, which
the canvas removes. Revisit if profiles ever show geometry (not drawing) on
the main thread's critical path.

**OffscreenCanvas in a worker.** Drawing the static layers is cached, so a
worker would mostly save the redraw on an edit or zoom. In exchange, the note
data has to be serialised over on every change. Theme colours have to be
resolved on the main thread and sent too, since a worker can't read CSS
variables. The transferred canvas can't fall back to SVG or restore a lost
context from the page. And a frame where the canvas and the SVG overlay come
from different threads can show them out of step during a drag. It is worth
another look only if dense redraws on zoom show up as long tasks.

**Benchmarks.** The issue asks for Canvas 2D, WASM and worker rendering
measured on the same workloads. This change records no new measurements (out
of scope for the lane). The `performance/boundary` harness is where they
would go.
