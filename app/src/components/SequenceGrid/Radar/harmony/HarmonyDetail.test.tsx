import { createDefaultPatch } from "@midiseq/core"
import { render, screen } from "@testing-library/react"
import { expect, it } from "vitest"
import { contextFor, type MetricDefinition } from "../shared/metrics"
import { HarmonyDetail } from "./HarmonyDetail"
import { brightness, chromaticism, gravity } from "./index"
import { messages } from "./messages"

const scale = {
  tonic: 0,
  name: "major",
  steps: [0, 2, 4, 5, 7, 9, 11],
  fit: "ignore" as const,
}
function props(metric: MetricDefinition, notes = [52, 55, 59, 62]) {
  const patch = { ...createDefaultPatch(), scale }
  const ctx = contextFor([notes, [53, 57, 60, 64], [48, 52, 55]], 0, patch)
  return {
    ...ctx,
    value: metric.score(ctx),
    metric,
    original: notes,
    locks: { bass: false, pitches: false },
    range: { start: 0, end: 2 },
    comparingJump: false,
    ring: 1,
  }
}
it("explains cue points and counts a doubled leading tone only once", () => {
  render(<HarmonyDetail {...props(gravity, [52, 55, 59, 71])} />)
  expect(screen.getByText(/A resolution cue is/)).toBeVisible()
  expect(screen.getByText(/one cue point/)).toBeVisible()
  const cues = screen.getByRole("list", { name: "Resolution cues" })
  const active = cues.querySelectorAll('[data-active="true"]')
  expect(active).toHaveLength(1)
  expect(active[0]).toHaveTextContent("Leading tone")
  expect(active[0]).toHaveTextContent("B → C")
  expect(active[0]).toHaveTextContent("+1")
  expect(screen.getByText("Total: 1/3")).toBeInTheDocument()
})
it("keeps possible gravity and actual grid successor separate when previewing a jump", () => {
  const base = props(gravity)
  const view = render(<HarmonyDetail {...base} />)
  expect(screen.getByText("Total: 1/3")).toBeInTheDocument()
  expect(screen.getByText("Actual next step 2: Fmaj7")).toBeInTheDocument()
  view.rerender(
    <HarmonyDetail
      {...base}
      successor={2}
      next={base.steps[2]}
      comparingJump
    />,
  )
  expect(screen.getByText("Possible jump to step 3: C")).toBeInTheDocument()
  expect(screen.getByText("Actual next step 2: Fmaj7")).toBeInTheDocument()
  expect(screen.getByText("Total: 1/3")).toBeInTheDocument()
  expect(document.querySelectorAll(".harmony-cues li")).toHaveLength(3)
})
it("names signed fifths contributions and distinguishes a zero score from no notes", () => {
  const base = props(brightness, [41, 50, 56, 60])
  const view = render(<HarmonyDetail {...base} />)
  expect(screen.getByText("Mean: −2.75 fifths")).toBeInTheDocument()
  expect(screen.getByText("● A♭")).toBeInTheDocument()
  view.rerender(<HarmonyDetail {...props(gravity, [48, 52, 55])} />)
  expect(screen.getByText("Total: 0/3")).toBeInTheDocument()
  view.rerender(<HarmonyDetail {...props(gravity, [])} />)
  expect(screen.getByText("No notes in this step.")).toBeInTheDocument()
})
it("keeps the Chromaticism definition and wheel explanation above the keyboard even on an empty step", () => {
  const view = render(<HarmonyDetail {...props(chromaticism, [])} />)
  const definition = screen.getByText(/Chromaticism measures/)
  const reading = screen.getByText(/Read the steps clockwise/)
  expect(definition).toAppearBefore(reading)
  expect(reading).toHaveTextContent(/inner ring.*0%.*outer ring.*100%/)
  expect(reading).toAppearBefore(screen.getByText("No notes in this step."))
  view.rerender(<HarmonyDetail {...props(chromaticism, [60, 64, 68, 72])} />)
  expect(reading).toAppearBefore(
    screen.getByText(/1\/3 distinct pitch classes/),
  )
})
it("links directly to the illustrated guide without navigating away from a draft", () => {
  render(<HarmonyDetail {...props(chromaticism, [48, 52, 54, 55])} />)
  const link = screen.getByRole("link", { name: "Learn about chromaticism" })
  expect(link.getAttribute("href")).toMatch(/\/docs\/steps#chromaticism$/)
  expect(link).toHaveAttribute("target", "_blank")
  expect(
    screen.getByText(
      "Borrowed tones are identified, never automatically corrected.",
    ),
  ).toAppearBefore(link)
})
it("transposes the one-semitone illustration with the scale and omits it when no outside pitch exists", () => {
  const base = props(chromaticism)
  const view = render(<HarmonyDetail {...base} />)
  const example = screen.getByRole("figure")
  expect(example).toHaveTextContent(/E♭.*E /)
  expect(example).toHaveTextContent("0%")
  expect(example).toHaveTextContent("33%")
  const keys = example.querySelectorAll('svg[role="img"]')
  expect(keys).toHaveLength(2)
  expect(keys[0].querySelectorAll("[data-outside-mark]")).toHaveLength(0)
  expect(
    keys[1].querySelector('[data-pitch="3"] [data-outside-mark]'),
  ).toBeInTheDocument()
  view.rerender(
    <HarmonyDetail
      {...base}
      patch={{ ...base.patch, scale: { ...scale, tonic: 2 } }}
    />,
  )
  expect(example).toHaveTextContent(/F .*F♯/)
  view.rerender(
    <HarmonyDetail
      {...base}
      patch={{
        ...base.patch,
        scale: { ...scale, steps: Array.from({ length: 12 }, (_, i) => i) },
      }}
    />,
  )
  expect(screen.queryByRole("figure")).toBeNull()
})
it("explains borrowed-tone counts and scale membership without changing the stored notes", () => {
  const base = props(chromaticism, [41, 50, 56, 60, 72])
  render(<HarmonyDetail {...base} />)
  expect(
    screen.getByText("1/4 distinct pitch classes outside the scale · 25%"),
  ).toBeInTheDocument()
  expect(screen.getByText("Outside tones: A♭")).toBeInTheDocument()
  const keyboard = document.querySelector(".harmony-card svg")
  expect(keyboard?.querySelectorAll("[data-pitch]")).toHaveLength(12)
  expect(keyboard?.querySelectorAll('[data-lit="true"]')).toHaveLength(4)
  expect(
    keyboard?.querySelector('[data-pitch="8"] [data-outside-mark]'),
  ).toBeInTheDocument()
  expect(base.notes).toEqual([41, 50, 56, 60, 72])
})
it("keeps every Harmony translation complete with matching placeholders", () => {
  for (const map of Object.values(messages)) {
    expect(Object.keys(map).sort()).toEqual(Object.keys(messages.en).sort())
    for (const key of Object.keys(
      messages.en,
    ) as (keyof typeof messages.en)[]) {
      expect(map[key].match(/\{\w+\}/g)?.sort()).toEqual(
        messages.en[key].match(/\{\w+\}/g)?.sort(),
      )
      expect(map[key].length).toBeGreaterThan(0)
    }
  }
})
