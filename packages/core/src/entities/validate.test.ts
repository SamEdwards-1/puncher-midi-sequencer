import { describe, expect, it } from "vitest"
import {
  array,
  integer,
  object,
  oneOf,
  optional,
  string,
  union,
  validate,
  variant,
  withDefault,
} from "./validate"

describe("validate", () => {
  const point = object({ time: integer(0, 4), label: optional(string) })
  const envelope = object({ points: array(point, { max: 3 }) })

  it("copies what it knows and leaves the rest behind", () => {
    const value = { points: [{ time: 1, extra: true }], other: 1 }
    const checked = validate(envelope, value)
    expect(checked).toEqual({ ok: true, value: { points: [{ time: 1 }] } })
    expect(checked.ok && checked.value.points).not.toBe(value.points)
  })

  it("says where the first thing wrong is", () => {
    expect(validate(envelope, { points: [{ time: 1 }, { time: 9 }] })).toEqual({
      ok: false,
      error: "points.1.time: Too big: expected at most 4",
    })
    expect(validate(envelope, { points: [{ time: 0.5 }] })).toMatchObject({
      error: "points.0.time: Expected a whole number",
    })
    expect(validate(envelope, "points")).toMatchObject({
      error: "Expected an object, got string",
    })
  })

  it("fills in a default only for what's missing", () => {
    const fit = withDefault(oneOf(["up", "down"]), "up")
    expect(validate(fit, undefined)).toEqual({ ok: true, value: "up" })
    expect(validate(fit, null).ok).toBe(false)
  })

  it("picks a variant by its kind, and says when there's none", () => {
    const rule = variant("kind", {
      always: object({ kind: oneOf(["always"]) }),
      times: object({ kind: oneOf(["times"]), n: integer(1, 7) }),
    })
    expect(validate(rule, { kind: "times", n: 3 }).ok).toBe(true)
    expect(validate(rule, { kind: "times", n: 9 })).toMatchObject({
      error: "n: Too big: expected at most 7",
    })
    expect(validate(rule, { kind: "never" })).toMatchObject({
      error: 'kind: Expected one of "always", "times"',
    })
  })

  it("takes the first of a union that passes", () => {
    const value = union(integer(), string)
    expect(validate(value, "a")).toEqual({ ok: true, value: "a" })
    expect(validate(value, true)).toEqual({
      ok: false,
      error: "Invalid input",
    })
  })
})
