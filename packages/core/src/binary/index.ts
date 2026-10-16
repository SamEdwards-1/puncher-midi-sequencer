// Explicit public surface of the binary protocol (#388). Everything else in
// this folder (Reader/Writer, record definitions, BINARY_KEYS, the transfer
// window) is package-internal; tests import it from its own module. Keep this
// an allowlist: `export *` here would publish internals the app must not reach.
export { applyBinaryPatchChanges, applyBinaryPatchCommand } from "./patch"
export {
  type BinaryCodecOptions,
  type BinaryHeader,
  type BinaryMessageView,
  type BinaryReceiver,
  type BinaryRecordView,
  type BinarySource,
  decodeBinaryMessage,
  decodeBinaryRecord,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "./protocol"
export {
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  BINARY_SCALAR_FIELDS,
  BINARY_VERSION,
  type BinaryCommand,
  type BinaryErrorCode,
  type BinaryErrorRecord,
  type BinaryIdentity,
  type BinaryMessage,
  type BinaryPatchChange,
  BinaryProtocolError,
  type BinaryResult,
  type BinaryRootFields,
  type BinaryScalarField,
} from "./types"
