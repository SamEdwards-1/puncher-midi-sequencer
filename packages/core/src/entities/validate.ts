/**
 * Checks for reading JSON of unknown shape, such as a file being opened.
 * Each takes a value and returns it as the type it checks for — a fresh
 * copy, holding only the fields it knows — or throws an Invalid saying
 * what's wrong. Where it went wrong is added only as the throw passes back
 * up through objects and arrays, so a value that checks out builds no path.
 */
export type Check<T> = (value: unknown) => T

/** What a check gives back. */
export type Out<C> = C extends Check<infer T> ? T : never

export class Invalid extends Error {
  readonly path: (string | number)[] = []
}

const fail = (message: string): never => {
  throw new Invalid(message)
}

// `error` with `key` put in front of where it went wrong
const within = (error: unknown, key: string | number): unknown => {
  if (error instanceof Invalid) {
    error.path.unshift(key)
  }
  return error
}

const describe = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "an array" : typeof value

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string }

/**
 * `value` checked, or the first thing wrong with it and where, e.g.
 * "patch.tempo: Too big: expected at most 400".
 */
export const validate = <T>(check: Check<T>, value: unknown): Validated<T> => {
  try {
    return { ok: true, value: check(value) }
  } catch (error) {
    if (!(error instanceof Invalid)) {
      throw error
    }
    const where = error.path.join(".")
    return {
      ok: false,
      error: where === "" ? error.message : `${where}: ${error.message}`,
    }
  }
}

export const boolean: Check<boolean> = (value) =>
  typeof value === "boolean"
    ? value
    : fail(`Expected a boolean, got ${describe(value)}`)

export const string: Check<string> = (value) =>
  typeof value === "string"
    ? value
    : fail(`Expected a string, got ${describe(value)}`)

export const number =
  (min = -Infinity, max = Infinity): Check<number> =>
  (value) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fail(`Expected a number, got ${describe(value)}`)
    }
    if (value < min) {
      return fail(`Too small: expected at least ${min}`)
    }
    if (value > max) {
      return fail(`Too big: expected at most ${max}`)
    }
    return value
  }

export const integer = (min?: number, max?: number): Check<number> => {
  const ranged = number(min, max)
  return (value) =>
    Number.isInteger(ranged(value))
      ? (value as number)
      : fail("Expected a whole number")
}

/** One of `values`, exactly. */
export const oneOf = <const T extends readonly (string | number)[]>(
  values: T,
): Check<T[number]> => {
  const allowed = new Set<unknown>(values)
  return (value) =>
    allowed.has(value)
      ? (value as T[number])
      : fail(
          `Expected one of ${values.map((each) => JSON.stringify(each)).join(", ")}`,
        )
}

/** An object with these fields; any others are left behind. */
export const object = <F extends Record<string, Check<unknown>>>(
  fields: F,
): Check<{ [K in keyof F]: Out<F[K]> }> => {
  const keys = Object.keys(fields)
  return (value) => {
    if (!isObject(value)) {
      return fail(`Expected an object, got ${describe(value)}`)
    }
    const checked: Record<string, unknown> = {}
    let key = ""
    try {
      for (key of keys) {
        const each = fields[key](value[key])
        if (each !== undefined) {
          checked[key] = each
        }
      }
    } catch (error) {
      throw within(error, key)
    }
    return checked as { [K in keyof F]: Out<F[K]> }
  }
}

/** An array of items `item` checks, with as many as `count` allows. */
export const array =
  <T>(
    item: Check<T>,
    count: { length?: number; min?: number; max?: number } = {},
  ): Check<T[]> =>
  (value) => {
    if (!Array.isArray(value)) {
      return fail(`Expected an array, got ${describe(value)}`)
    }
    const { length, min = length ?? 0, max = length ?? Infinity } = count
    if (value.length < min || value.length > max) {
      return fail(
        min === max
          ? `Expected ${min} items, got ${value.length}`
          : value.length < min
            ? `Too small: expected at least ${min} items`
            : `Too big: expected at most ${max} items`,
      )
    }
    const checked: T[] = []
    let index = 0
    try {
      for (; index < value.length; index++) {
        checked.push(item(value[index]))
      }
    } catch (error) {
      throw within(error, index)
    }
    return checked
  }

/**
 * An object whose `key` says which of `variants` it is, e.g. a jump rule
 * by its kind.
 */
export const variant = <
  K extends string,
  V extends Record<string, Check<unknown>>,
>(
  key: K,
  variants: V,
): Check<Out<V[keyof V]>> => {
  const kinds = oneOf(Object.keys(variants))
  return (value) => {
    if (!isObject(value)) {
      return fail(`Expected an object, got ${describe(value)}`)
    }
    let kind: string
    try {
      kind = kinds(value[key])
    } catch (error) {
      throw within(error, key)
    }
    return variants[kind](value) as Out<V[keyof V]>
  }
}

/** Whatever the first of `checks` to pass it makes of a value. */
export const union =
  <C extends Check<unknown>[]>(...checks: C): Check<Out<C[number]>> =>
  (value) => {
    for (const check of checks) {
      try {
        return check(value) as Out<C[number]>
      } catch (error) {
        if (!(error instanceof Invalid)) {
          throw error
        }
      }
    }
    return fail("Invalid input")
  }

export const optional =
  <T>(check: Check<T>): Check<T | undefined> =>
  (value) =>
    value === undefined ? undefined : check(value)

export const nullable =
  <T>(check: Check<T>): Check<T | null> =>
  (value) =>
    value === null ? null : check(value)

/** Each of `fields`, made optional, to spread into another object's. */
export const optionalFields = <F extends Record<string, Check<unknown>>>(
  fields: F,
) =>
  Object.fromEntries(
    Object.entries(fields).map(([key, check]) => [key, optional(check)]),
  ) as { [K in keyof F]: Check<Out<F[K]> | undefined> }

/** `check`, with `fallback` for a value that's missing. */
export const withDefault =
  <T>(check: Check<T>, fallback: T): Check<T> =>
  (value) =>
    value === undefined ? fallback : check(value)

/** `check` of a value after `change` has made something of it. */
export const before =
  <T>(change: (value: unknown) => unknown, check: Check<T>): Check<T> =>
  (value) =>
    check(change(value))

/** What `change` makes of whatever `check` passes. */
export const after =
  <T, U>(check: Check<T>, change: (checked: T) => U): Check<U> =>
  (value) =>
    change(check(value))
