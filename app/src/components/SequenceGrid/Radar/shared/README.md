# Adding a wheel metric

Each tab exports a `WheelTab` from its directory's index. Empty metric lists hide the tab. Append definitions in pill order. The first definition is the initial choice. Keep the tab and metric IDs stable so session memory works across view changes.

See [Movement and Tension](../voiceLeading/index.tsx) for the real registrations and [the test-only metric](metrics.test.ts) for a small fixture. A read-only measure needs no candidate generator.

```tsx
const example: MetricDefinition = {
  id: "example",
  label: "voicing-example",
  unit: "sequencer-filter-semitones",
  hint: "voicing-example-hint",
  explanation: "voicing-example-description",
  limits: [0, 127],
  score: ({ notes }) => notes.length ? Math.max(...notes) : null,
  Detail: ExampleDetail,
}
```

- `notes`, `previous`, `next` and `steps` hold all stored MIDI pitches. Rests and skips are empty. Return `null` for a gap. Zero and signed scores have their own positions. The wheel uses four equal rings between the optional limits, otherwise it derives a stable range from the available choices. Use `formatValue` to format labels without changing the underlying score.
- `Detail` receives a zero-based inclusive `range`, selected `index`, the incoming grid `value`, original notes, active locks and the draft patch. Use the `motion-detail` class or `grid-area: detail` on the outer element. During jump preview, `successor` and `next` refer to the jump. Use `steps[(index + 1) % steps.length]` for the regular successor. The score function always receives grid order.
- `candidates(context, locks)` returns alternative note arrays for the current step. Read notes from the context, where candidate pitches are substituted during ranking. Respect the metric's musical rules in this generator. Common checks reject duplicate or out-of-range pitches and apply locks before ranking. The optional `blocked(context, proposal, locks)` returns a localized reason or null and also applies to direct roll edits. Use `unavailable` for missing-data guidance.
- In your directory's `messages.ts`, add each key to all eight language objects, keeping placeholder names identical. Prefix keys with the tab name to avoid collisions. The shared localization bridge already imports these maps. Run the localization tests after editing them.
- Keep formulas, diagrams, styles, examples and tests in the tab directory. Use a fresh Jotai Provider per app test to isolate metric and range memory. See [the host tests](../../stepRadar.test.tsx) for selection, audition and undo fixtures.
