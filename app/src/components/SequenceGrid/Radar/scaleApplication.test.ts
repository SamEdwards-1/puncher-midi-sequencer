import { expect, it } from "vitest"
import { fitChord } from "./scaleApplication"

const scale = {
  tonic: 0,
  name: "major",
  steps: [0, 2, 4, 5, 7, 9, 11],
  fit: "up" as const,
}
it("avoids collisions with fixed notes and minimizes movement across the entire chord", () => {
  expect(fitChord([62, 60, 61], scale)).toEqual([62, 60, 59])
  expect(fitChord([1, 3, 5, 127], scale)).toEqual([0, 2, 5, 127])
  expect(fitChord([60, 61, 63, 64], scale)).toEqual([60, 59, 62, 64])
})
it("does not silently drop notes when the requested scale has too few MIDI keys", () => {
  expect(
    fitChord(
      Array.from({ length: 16 }, (_, i) => i),
      { ...scale, steps: [0] },
    ),
  ).toBeNull()
})
