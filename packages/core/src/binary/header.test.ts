import { describe, expect, it } from "vitest"
import {
  encodeBinaryMessage,
  HEADER_OFFSET,
  peekBinaryHeader,
  RECORD_ALIGN_BYTES,
  RECORD_PREFIX_BYTES,
  recordSpan,
} from "./protocol"
import {
  BINARY_HEADER_BYTES,
  type BinaryMessage,
  BinaryProtocolError,
} from "./types"

// #380: the header offsets are named once in protocol.ts. These tests pin the
// helpers to the wire layout that PROTOCOL.md documents, so a core header
// change fails here instead of silently breaking the app's identity peeks.
const message = (): BinaryMessage => ({
  kind: "results",
  sequence: 7,
  revision: 3,
  run: 2,
  job: null,
  engine: 5,
  records: [
    { kind: "status", position: 4, isStarted: true, nextStepBeat: 1.5 },
  ],
})

describe("binary header helpers", () => {
  it("peek_rejects_header_shorter_than_64_bytes", () => {
    expect(() => peekBinaryHeader(new ArrayBuffer(63))).toThrow(
      BinaryProtocolError,
    )
    expect(() =>
      peekBinaryHeader(new DataView(new ArrayBuffer(64), 1)),
    ).toThrow(/header/)
    // A transferred buffer must fail as a protocol error, not a TypeError
    // from the DataView constructor, so the client's catch handles it.
    const detached = new ArrayBuffer(64)
    structuredClone(detached, { transfer: [detached] })
    expect(() => peekBinaryHeader(detached)).toThrow(BinaryProtocolError)
    expect(() => peekBinaryHeader(detached)).toThrow(/detached/)
  })
  it("peek_reads_the_same_identity_the_encoder_wrote", () => {
    const buffer = encodeBinaryMessage(message())
    expect(peekBinaryHeader(buffer)).toEqual({
      kind: "results",
      byteLength: buffer.byteLength,
      count: 1,
      sequence: 7,
      revision: 3,
      run: 2,
      job: null,
      engine: 5,
    })
    const broken = new DataView(buffer.slice(0))
    broken.setUint16(HEADER_OFFSET.kind, 9, true)
    expect(peekBinaryHeader(broken).kind).toBeUndefined()
  })
  it("record_span_pads_the_payload_end_to_eight_bytes", () => {
    const buffer = encodeBinaryMessage(message())
    const view = new DataView(buffer)
    const span = recordSpan(view, BINARY_HEADER_BYTES)
    expect(span.tag).toBe(40)
    expect(span.length).toBe(10)
    expect(span.payload).toBe(BINARY_HEADER_BYTES + RECORD_PREFIX_BYTES)
    expect(span.end).toBe(span.payload + 10)
    expect(span.next % RECORD_ALIGN_BYTES).toBe(0)
    expect(span.next).toBe(buffer.byteLength)
  })
  it("record_span_rejects_a_prefix_or_padding_past_the_buffer", () => {
    const buffer = encodeBinaryMessage(message())
    expect(() =>
      recordSpan(new DataView(buffer), buffer.byteLength - 4),
    ).toThrow(/prefix/)
    const grown = new DataView(buffer.slice(0))
    // 17 payload bytes pad to 24, two past this 88-byte message.
    grown.setUint32(BINARY_HEADER_BYTES + 4, 17, true)
    expect(() => recordSpan(grown, BINARY_HEADER_BYTES)).toThrow(/bounds/)
  })
})
