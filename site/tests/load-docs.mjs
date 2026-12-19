import { readFile } from "node:fs/promises"
import ts from "typescript"

// Keep the tests compatible with the repository's Node 20 baseline.
export async function loadModule(url) {
  const source = await readFile(url, "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`)
}

export const { docs, docsFor, translatedLanguages } = await loadModule(new URL("../lib/docs.ts", import.meta.url))
