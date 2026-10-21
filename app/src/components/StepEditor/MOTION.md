# Workspace motion

The brand enters over 220 ms and the workspace fades in over 280 ms. The
header stays untransformed so menus and dialogs retain their viewport placement;
entrance animations release their stacking contexts when finished. Grid surfaces
arrive over 240 ms with at most 120 ms of stagger. Explicit imports and
structural edits settle over 260 ms with a total wave budget of 420 ms;
ordinary content edits receive 160 ms of feedback on changed pads only.
Playback and selection do not count as content changes.

The step editor opens over 260 ms and closes over 180 ms. Its timeline uses
FLIP translation so the browser lays out the final state once instead of
animating height. The closing body is an inert, aria-hidden copy with IDs
removed, and is removed when the transition finishes or is superseded.

These apply the safeguards from `VoiceLanes/laneMotion.ts`:

- Read geometry in batches, before animation writes. Settle child layout
  effects before reading the final position.
- Animate only transform and opacity; no per-frame React updates or layout
  measurements. Grid feedback needs no geometry measurements at all.
- Cancel superseded motion and remove outgoing copies on reversal/unmount.
- Keep one animation per grid surface and at most two for an editor fold.
- Skip movement and outgoing copies under `prefers-reduced-motion`.

Validation: editor reversal, inert copies, cleanup, reduced motion, grid
selection isolation, update cancellation, and absence of grid geometry reads
have regression coverage. Real-browser checks exercised twelve rapid editor
reversals and phone open/close, verifying no remaining copies or running
timeline animations after settling. This is boundedness/cleanup evidence,
not a cross-device frame-rate benchmark.
