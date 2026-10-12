import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { cleanup, render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { PlusIcon } from "./mdi"

afterEach(cleanup)

// vitest runs from app/, as presetsTable.test does
const SRC = join(process.cwd(), "src")

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory()
      ? sources(path)
      : /\.tsx?$/.test(name)
        ? [path]
        : []
  })

it("hides an icon from screen readers unless it is named (1.1.1)", () => {
  const { container } = render(
    <>
      <PlusIcon />
      <PlusIcon aria-label="Add" />
    </>,
  )
  const [plain, named] = container.querySelectorAll("svg")
  expect(plain).toHaveAttribute("aria-hidden", "true")
  expect(named).not.toHaveAttribute("aria-hidden")
})

it("takes every mdi-react icon through ui/mdi, so none is read as an image", () => {
  const direct = sources(SRC).filter(
    (path) =>
      !path.endsWith(join("ui", "mdi.tsx")) &&
      /from "mdi-react\//.test(readFileSync(path, "utf-8")),
  )
  expect(direct).toEqual([])
})
