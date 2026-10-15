export interface DiagnosticFormat {
  schema: 1
  abiVersion: 1 | 2
  encoding: "json" | "binary"
}
export const diagnosticFormat = (abi: 1 | 2): DiagnosticFormat => ({
  schema: 1,
  abiVersion: abi,
  encoding: abi === 1 ? "json" : "binary",
})
/** Format metadata is validated separately from timing gates. Legacy raw schema1 is immutable. */
export function validateDiagnostic(row: {
  abiVersion?: unknown
  diagnostic?: {
    diagnosticFormat?: unknown
    diagnosticSetupMs?: unknown
    diagnostic?: Record<string, unknown>
  }
}) {
  const own = row.diagnostic
  const format = own?.diagnosticFormat as Partial<DiagnosticFormat> | undefined
  if (
    (row.abiVersion !== 1 && row.abiVersion !== 2) ||
    !format ||
    format.schema !== 1 ||
    format.abiVersion !== row.abiVersion ||
    format.encoding !== (row.abiVersion === 1 ? "json" : "binary")
  )
    throw new Error("Unsupported or mismatched diagnostic format")
  if (
    typeof own?.diagnosticSetupMs !== "number" ||
    !Number.isFinite(own.diagnosticSetupMs) ||
    own.diagnosticSetupMs < 0
  )
    throw new Error("Missing diagnostic setup timing")
  const phases = own.diagnostic
  const keys =
    row.abiVersion === 1
      ? [
          "jsonEncodeMs",
          "utf8EncodeMs",
          "allocateMs",
          "copyToWasmMs",
          "invokeIncludesRustJSONMs",
          "utf8DecodeMs",
          "jsonDecodeMs",
          "deallocateMs",
        ]
      : [
          "binaryEncodeMs",
          "allocateMs",
          "copyToWasmMs",
          "invokeIncludesValidationComputeEncodingMs",
          "copyFromWasmMs",
          "binaryInspectAndObjectDecodeMs",
          "deallocateMs",
        ]
  for (const key of ["calls", "inputBytes", "outputBytes", ...keys]) {
    const value = phases?.[key]
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 ||
      (["calls", "inputBytes", "outputBytes"].includes(key) && value === 0)
    )
      throw new Error(`Missing diagnostic metric ${key}`)
  }
  if (
    row.abiVersion === 2 &&
    phases &&
    Object.keys(phases).some((key) => /json|utf8/i.test(key))
  )
    throw new Error("Binary diagnostics mislabeled as JSON")
}
