import { describe, expect, it } from "vitest"
import * as core from "../index"

// #388: the package root must publish the binary API the app uses and nothing
// that lets a consumer bypass validation or depend on codec internals.
describe("@midiseq/core binary export surface", () => {
  it("core_index_does_not_export_binary_internals", () => {
    const internals = [
      "BINARY_RECORDS",
      "BINARY_KEYS",
      "BINARY_ERRORS",
      "BinaryTransferWindow",
      "BinaryMessageView",
      "Reader",
      "Writer",
      "ValueBudget",
      "recordDefinition",
      "readRecord",
      "writeRecord",
      "readValue",
      "writeValue",
      "malformed",
      "bounded",
      "limit",
    ]
    const exported = new Set(Object.keys(core))
    expect(internals.filter((name) => exported.has(name))).toEqual([])
  })
  it("core_index_keeps_the_binary_api_the_app_imports", () => {
    const exported = new Set(Object.keys(core))
    const required = [
      "inspectBinaryMessage",
      "decodeBinaryMessage",
      "encodeBinaryMessage",
      "decodeBinaryRecord",
      "applyBinaryPatchCommand",
      "applyBinaryPatchChanges",
      "BinaryProtocolError",
      "BINARY_LIMITS",
      "BINARY_HEADER_BYTES",
      "BINARY_SCALAR_FIELDS",
    ]
    expect(required.filter((name) => !exported.has(name))).toEqual([])
  })
})
