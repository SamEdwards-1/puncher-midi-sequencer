import { describe, expect, it } from "vitest"
import { Engine } from "../engine/Engine"
import { createDefaultPatch } from "../entities/defaults"
import { PRESET_CHOICES } from "../entities/rhythmModulation"
import { enginePatch } from "../wasm/enginePatch"
import {
  BinaryTransferWindow,
  decodeBinaryMessage,
  decodeBinaryRecord,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "./protocol"
import { type BinaryMessage, BinaryProtocolError } from "./types"
import { Reader, readValue, ValueBudget, Writer, writeValue } from "./values"

const identity = { sequence: 1, revision: 2, run: 3, job: 4, engine: 5 }
const message = (
  records: BinaryMessage["records"],
  kind: BinaryMessage["kind"] = "commands",
) => ({ ...identity, kind, records }) as BinaryMessage

describe("binary variable data and consumer boundaries", () => {
  it("round_trips_numeric_sentinels_literal_strings_negative_zero_undefined_and_lone_surrogates", () => {
    const value = {
      number: NaN,
      infinity: Infinity,
      negative: -Infinity,
      zero: -0,
      nil: null,
      absent: undefined,
      strings: ["#NaN", "#Infinity", "\ud800", "🎹", "\u0000"],
      bytes: new Uint8Array([0, 255]),
      array: [undefined, NaN, -0],
    }
    const writer = new Writer()
    writeValue(writer, value, new ValueBudget())
    expect(
      readValue(new Reader(new Uint8Array(writer.finish())), new ValueBudget()),
    ).toEqual(value)
  })

  it.each([
    ["array_length_beyond_remaining_bytes", [5, 255, 255, 255, 255]],
    ["map_entry_count_beyond_remaining_bytes", [6, 1, 0, 0, 0]],
    ["string_length_beyond_remaining_bytes", [4, 255, 255, 255, 255]],
    ["unknown_value_tag", [255]],
    ["duplicate_map_keys", [6, 2, 0, 0, 0, 1, 0, 0, 1, 0, 0]],
    ["map_key_length_beyond_remaining_bytes", [6, 1, 0, 0, 0, 255, 255, 0]],
  ])("rejects_%s", (_name, raw) => {
    expect(() =>
      readValue(new Reader(Uint8Array.from(raw)), new ValueBudget()),
    ).toThrow(BinaryProtocolError)
  })

  it("rejects_values_nested_beyond_the_depth_limit", () => {
    let nested: unknown = null
    for (let i = 0; i < 66; i++) nested = [nested]
    expect(() => writeValue(new Writer(), nested, new ValueBudget())).toThrow(
      /limit/i,
    )
  })

  it("rejects_cyclic_values_instead_of_recursing_forever", () => {
    const cycle: unknown[] = []
    cycle.push(cycle)
    expect(() => writeValue(new Writer(), cycle, new ValueBudget())).toThrow(
      /limit/i,
    )
  })

  it("rejects_proto_map_key", () => {
    expect(() =>
      writeValue(
        new Writer(),
        JSON.parse('{"__proto__":null}'),
        new ValueBudget(),
      ),
    ).toThrow()
  })

  const requestRecords = () => {
    const patch = createDefaultPatch(),
      snapshot = new Engine(patch).snapshot()
    return message([
      { kind: "preview", mode: "round", from: snapshot, budget: 4096 },
      {
        kind: "preview",
        mode: "step",
        patch,
        step: 63,
        budget: 1,
        accentAmount: 0,
      },
      { kind: "preview", mode: "events", patch, step: 0, budget: 4096 },
      {
        kind: "export",
        patch,
        options: {
          voices: [0, 3],
          ccs: [{ cc: 127, channel: 16 }],
          layout: "combined",
          passes: 1,
          modulationCCs: false,
        },
        step: 63,
        from: snapshot,
        budget: 4096,
      },
      { kind: "snapshot" },
      { kind: "dispose" },
      {
        kind: "window",
        now: 0.25,
        anchorTime: 0,
        anchorBeat: 2 ** 40,
        tempo: 120,
        lookaheadMs: 100,
        budget: 4096,
      },
      { kind: "controls" },
      { kind: "controls", actions: {} },
      {
        kind: "envelopePoints",
        baseRevision: 2,
        step: 63,
        envelopeId: -1e100,
        points: [
          { time: 0, value: 0 },
          { time: 0, value: 127 },
        ],
      },
    ])
  }

  const replyRecords = () => {
    const snapshot = new Engine(createDefaultPatch()).snapshot()
    return message(
      [
        { kind: "round", beat: 0.25, step: null, from: snapshot },
        { kind: "snapshot", snapshot },
        {
          kind: "previewNote",
          note: {
            voice: 3,
            note: 60.25,
            velocity: 127,
            dot: 15,
            start: 0.125,
            end: 1,
          },
        },
        { kind: "previewDot", dot: { voice: 3, dot: 15, start: 0.125 } },
        {
          kind: "collision",
          collision: {
            note: 60.25,
            start: 0,
            end: 1,
            dots: [
              { voice: 0, dot: 0 },
              { voice: 3, dot: 15 },
            ],
          },
        },
        {
          kind: "previewStatus",
          done: false,
          voiceDots: [0, 1, 2, 3],
          ms: 0.125,
        },
        { kind: "bytes", bytes: new Uint8Array([0, 127, 128, 255]) },
        { kind: "ready", backend: "wasm", ms: 0 },
      ],
      "results",
    )
  }

  it("round_trips_request_records_including_partial_controls_and_far_anchor_beats", () => {
    const requests = requestRecords()
    expect(decodeBinaryMessage(encodeBinaryMessage(requests))).toEqual(requests)
  })

  it("round_trips_result_records_including_cross_worker_snapshots", () => {
    const replies = replyRecords()
    expect(decodeBinaryMessage(encodeBinaryMessage(replies))).toEqual(replies)
  })

  it("decoded_bytes_record_does_not_alias_the_source_message", () => {
    const replies = replyRecords()
    const decoded = decodeBinaryMessage(encodeBinaryMessage(replies))
    if (decoded.kind !== "results") throw new Error("Expected results")
    const bytes = decoded.records.find((record) => record.kind === "bytes")
    if (bytes?.kind !== "bytes") throw new Error("Expected bytes")
    bytes.bytes[0] = 255
    expect((replies.records[6] as { bytes: Uint8Array }).bytes[0]).toBe(0)
  })

  it("preserves expanded rhythm patch data without JSON sentinels or object-key collisions", () => {
    const patch = createDefaultPatch()
    patch.modulations.push({
      target: { kind: "voice", voice: 0, setting: "euclidHits" },
      cc: 1,
      from: 0,
      to: 16,
    })
    const expanded = enginePatch(patch)
    expect(expanded).not.toBe(patch)
    const request = message([{ kind: "patch", patch: expanded }])
    expect(decodeBinaryMessage(encodeBinaryMessage(request))).toEqual(request)
  })

  it("validates the entire packet before streaming any record, including malformed final records", () => {
    const packet = encodeBinaryMessage(
      message([{ kind: "pause" }, { kind: "queue", step: 0 }]),
    )
    const view = inspectBinaryMessage(packet)
    const visited: number[] = []
    view.forEachRecord((record) => {
      visited.push(record.tag)
      expect(decodeBinaryRecord(record)).toBeDefined()
    })
    expect(visited).toEqual([6, 4])
    // Corrupt the final record's payload: inspection rejects the whole packet
    // before any consumer callback could see the valid first record.
    new Uint8Array(packet)[80] = 254
    expect(() => inspectBinaryMessage(packet)).toThrow(BinaryProtocolError)
  })

  it("forEachRecord_streams_borrowed_records_without_rewalking_payloads", () => {
    // #377: the view validated at inspection; the caller owns the source and
    // must not mutate it (PROTOCOL.md). So a payload corrupted afterwards is
    // still streamed by forEachRecord and surfaces only in decodeBinaryRecord.
    const packet = encodeBinaryMessage(
      message([{ kind: "pause" }, { kind: "queue", step: 0 }]),
    )
    const view = inspectBinaryMessage(packet)
    new Uint8Array(packet)[80] = 254
    const visited: number[] = []
    view.forEachRecord((record) => visited.push(record.tag))
    expect(visited).toEqual([6, 4])
    let corrupt: Parameters<typeof decodeBinaryRecord>[0] | undefined
    view.forEachRecord((record, index) => {
      if (index === 1) corrupt = record
    })
    if (corrupt === undefined) throw new Error("Expected a second record")
    const borrowed = corrupt
    expect(() => decodeBinaryRecord(borrowed)).toThrow(BinaryProtocolError)
  })

  it.each([
    ["rejects_nonzero_padding", [{ kind: "queue", step: null }], 73, 1],
    [
      "rejects_control_mask_bits_outside_the_defined_set",
      [{ kind: "controls", actions: { hold: true } }],
      73,
      255,
    ],
    [
      "rejects_unknown_queue_flag_bits",
      [{ kind: "queue", step: null }],
      72,
      64,
    ],
  ] as const)("%s", (_name, records, offset, value) => {
    const packet = encodeBinaryMessage(message([...records]))
    new Uint8Array(packet)[offset] = value
    expect(() => decodeBinaryMessage(packet)).toThrow(BinaryProtocolError)
  })

  it("rejects_patch_record_whose_map_tag_was_corrupted_to_null", () => {
    const packet = encodeBinaryMessage(
      message([{ kind: "patch", patch: createDefaultPatch() }]),
    )
    // Map tag -> null; no valid patch can be reconstructed.
    new Uint8Array(packet)[72] = 0
    expect(() => decodeBinaryMessage(packet)).toThrow(BinaryProtocolError)
  })

  it("rejects_envelope_points_whose_times_decrease", () => {
    expect(() =>
      encodeBinaryMessage(
        message([
          {
            kind: "envelopePoints",
            baseRevision: 1,
            step: 0,
            envelopeId: 0,
            points: [
              { time: 1, value: 0 },
              { time: 0, value: 0 },
            ],
          },
        ]),
      ),
    ).toThrow()
  })

  it("decodes_a_message_held_in_an_offset_subview", () => {
    const packet = encodeBinaryMessage(message([]))
    const larger = new Uint8Array(packet.byteLength + 7)
    larger.set(new Uint8Array(packet), 3)
    expect(
      decodeBinaryMessage(larger.subarray(3, 3 + packet.byteLength)),
    ).toEqual(message([]))
  })

  it("rejects_shared_array_buffer_storage", () => {
    expect(() =>
      decodeBinaryMessage(new Uint8Array(new SharedArrayBuffer(64))),
    ).toThrow()
  })

  it("rejects_resizable_array_buffer_storage", () => {
    expect(() =>
      decodeBinaryMessage(
        Reflect.construct(ArrayBuffer, [64, { maxByteLength: 128 }]),
      ),
    ).toThrow()
  })

  const transferWindow = () => {
    const window = new BinaryTransferWindow()
    const packet = encodeBinaryMessage(message([]))
    return { window, packet, header: inspectBinaryMessage(packet).header }
  }

  it("transfer_window_keeps_counting_bytes_after_the_buffer_is_detached", () => {
    const { window, packet, header } = transferWindow()
    expect(window.acquire(header)).toBe(true)
    structuredClone(packet, { transfer: [packet] })
    expect(window.byteLength).toBe(64)
  })

  it("transfer_window_rejects_a_repeated_sequence_and_refuses_credit_past_the_bound", () => {
    const { window, header } = transferWindow()
    expect(window.acquire(header)).toBe(true)
    expect(() => window.acquire(header)).toThrow(/sequence/i)
    expect(window.acquire({ ...header, sequence: 2 })).toBe(true)
    expect(window.acquire({ ...header, sequence: 3 })).toBe(false)
  })

  it("transfer_window_ignores_stale_and_duplicate_acknowledgements", () => {
    const { window, header } = transferWindow()
    window.acquire(header)
    window.acquire({ ...header, sequence: 2 })
    expect(window.release({ ...header, run: 99 })).toBe(false)
    expect(window.inFlight).toBe(2)
    expect(window.release(header)).toBe(true)
    expect(window.release(header)).toBe(false)
    expect(window.acquire({ ...header, sequence: 3 })).toBe(true)
  })

  it("transfer_window_reset_clears_credits_and_bytes", () => {
    const { window, header } = transferWindow()
    window.acquire(header)
    window.reset()
    expect(window.inFlight).toBe(0)
    expect(window.byteLength).toBe(0)
  })
})

describe("binary rejection codes", () => {
  it("reports unsupported versions before parsing malformed record counts", () => {
    const packet = encodeBinaryMessage(message([]))
    const bytes = new DataView(packet)
    bytes.setUint16(4, 2, true)
    bytes.setUint32(12, 0xffffffff, true)
    try {
      decodeBinaryMessage(packet)
      throw new Error("Expected rejection")
    } catch (error) {
      expect(error).toBeInstanceOf(BinaryProtocolError)
      expect((error as BinaryProtocolError).code).toBe("version")
    }
  })

  it("rejects_snapshot_with_truncated_jump_counts_on_encode", () => {
    const snapshot = new Engine(createDefaultPatch()).snapshot()
    snapshot.runtime.jumpCounts.pop()
    expect(() =>
      encodeBinaryMessage(message([{ kind: "restore", snapshot }])),
    ).toThrow(BinaryProtocolError)
  })

  it("rejects_detached_export_byte_arrays_on_encode", () => {
    const bytes = new Uint8Array([1, 2, 3])
    structuredClone(bytes.buffer, { transfer: [bytes.buffer] })
    expect(() =>
      encodeBinaryMessage(message([{ kind: "bytes", bytes }], "results")),
    ).toThrow(BinaryProtocolError)
  })

  it("rejects_unknown_event_enum_values", () => {
    const packet = encodeBinaryMessage(
      message(
        [
          {
            kind: "event",
            event: {
              type: "cc",
              beat: 0,
              cc: 0,
              value: 0,
              channel: 1,
              output: "all",
              source: "step",
            },
          },
        ],
        "results",
      ),
    )
    new Uint8Array(packet)[90] = 255
    expect(() => decodeBinaryMessage(packet)).toThrow(BinaryProtocolError)
  })

  it("forEachRecord_rejects_before_any_callback_when_the_buffer_was_detached", () => {
    const empty = encodeBinaryMessage(message([]))
    const view = inspectBinaryMessage(empty)
    structuredClone(empty, { transfer: [empty] })
    expect(() =>
      view.forEachRecord(() => {
        throw new Error("Consumer called")
      }),
    ).toThrow(BinaryProtocolError)
  })
})

describe("binary canonical patch validation", () => {
  it("rejects saved-file migrations on a live wire instead of returning unchecked original fields", () => {
    const patch = createDefaultPatch()
    patch.maxNotesPerStep = 500
    expect(() =>
      encodeBinaryMessage(message([{ kind: "patch", patch }])),
    ).toThrow(BinaryProtocolError)
  })
})

describe("borrowed binary record lifetime", () => {
  it("rejects detached borrowed record views with a protocol error", () => {
    const packet = encodeBinaryMessage(message([{ kind: "pause" }]))
    let borrowed: Parameters<typeof decodeBinaryRecord>[0] | undefined
    inspectBinaryMessage(packet).forEachRecord((record) => {
      borrowed = record
    })
    if (borrowed === undefined) throw new Error("Expected borrowed record")
    const retained = borrowed
    structuredClone(packet, { transfer: [packet] })
    expect(() => decodeBinaryRecord(retained)).toThrow(BinaryProtocolError)
  })
})

describe("encode capacity hint", () => {
  it("capacity_hint_never_changes_bytes_or_aliases_the_builder", () => {
    const patch = createDefaultPatch()
    patch.steps[0].envelopes = [
      {
        id: 1,
        cc: 74,
        channel: 1,
        shape: "ramps",
        points: Array.from({ length: 512 }, (_, i) => ({
          time: i / 32,
          value: i % 128,
        })),
      },
    ]
    const request = message([{ kind: "patch", patch }])
    const plain = encodeBinaryMessage(request)
    for (const capacityHint of [0, 1, plain.byteLength, 2 ** 40, Number.NaN]) {
      const hinted = encodeBinaryMessage(request, { capacityHint })
      expect(hinted.byteLength).toBe(plain.byteLength)
      expect(new Uint8Array(hinted)).toEqual(new Uint8Array(plain))
    }
    const again = encodeBinaryMessage(request, {
      capacityHint: plain.byteLength,
    })
    new Uint8Array(again).fill(0)
    expect(new Uint8Array(encodeBinaryMessage(request))).toEqual(
      new Uint8Array(plain),
    )
  })
})

describe("derived rhythm patch validation", () => {
  const derivedPatch = () => {
    const patch = createDefaultPatch()
    patch.modulations.push({
      target: { kind: "voice", voice: 0, setting: "euclidHits" },
      cc: 1,
      from: 0,
      to: 16,
    })
    patch.voices[1].pace = "16bar"
    patch.voices[1].patternLength = 16
    patch.modulations.push({
      target: { kind: "voice", voice: 1, setting: "preset" },
      cc: 2,
      from: null,
      to: PRESET_CHOICES[1],
    })
    return enginePatch(patch) as ReturnType<typeof enginePatch> & {
      rhythms: ({ pattern: unknown[]; patternLength: number } | null)[][]
      presets: ({
        cc: number
        dots: (unknown[] | null)[]
        loops: number[]
      } | null)[]
    }
  }
  const uncheckedPacket = (patch: unknown) => {
    const writer = new Writer()
    writer.raw(new Uint8Array(encodeBinaryMessage(message([]))))
    writer.u16(6)
    writer.u16(0)
    writer.u32(0)
    const begin = writer.offset
    writer.u16(2)
    writer.u16(0)
    writer.u32(0)
    writeValue(writer, { patch }, new ValueBudget())
    writer.lengthAt(begin + 4, writer.offset - begin - 8)
    writer.align()
    writer.lengthAt(8, writer.offset)
    writer.lengthAt(12, 2)
    return writer.finish()
  }

  it("rejects malformed Rust-consumed rhythm fields before any earlier command runs", () => {
    const patch = derivedPatch()
    const pattern = patch.voices[0].pattern
    const invalid = [
      { rhythms: [] },
      { rhythms: Array.from({ length: 4 }, () => [null]) },
      {
        rhythms: Array.from({ length: 4 }, () =>
          Array.from({ length: 64 }, () => ({ pattern, patternLength: 0 })),
        ),
      },
      {
        rhythms: Array.from({ length: 4 }, () =>
          Array.from({ length: 64 }, () => ({
            pattern: [],
            patternLength: 16,
          })),
        ),
      },
      {
        rhythms: Array.from({ length: 4 }, () =>
          Array.from({ length: 64 }, () => ({
            pattern: pattern.map(({ velocityOffset: _offset, ...dot }) => dot),
            patternLength: 16,
          })),
        ),
      },
      { presets: [] },
      {
        presets: [
          { cc: 128, dots: [pattern], loops: Array(64).fill(1) },
          null,
          null,
          null,
        ],
      },
      {
        presets: [
          { cc: 1, dots: [], loops: Array(64).fill(1) },
          null,
          null,
          null,
        ],
      },
      {
        presets: [
          { cc: 1, dots: [[]], loops: Array(64).fill(1) },
          null,
          null,
          null,
        ],
      },
      { presets: [{ cc: 1, dots: [pattern], loops: [1] }, null, null, null] },
      {
        presets: [
          { cc: 1, dots: [pattern], loops: Array(64).fill(Infinity) },
          null,
          null,
          null,
        ],
      },
      {
        presets: [
          { cc: 1, dots: [pattern], loops: Array(64).fill(0) },
          null,
          null,
          null,
        ],
      },
    ]
    for (const fields of invalid) {
      const corrupt = { ...patch, ...fields }
      expect(() =>
        encodeBinaryMessage(message([{ kind: "patch", patch: corrupt }])),
      ).toThrow(BinaryProtocolError)
      const packet = uncheckedPacket(corrupt)
      expect(() => decodeBinaryMessage(packet)).toThrow(BinaryProtocolError)
      let applied = 0
      expect(() =>
        inspectBinaryMessage(packet).forEachRecord(() => applied++),
      ).toThrow(BinaryProtocolError)
      expect(applied).toBe(0)
    }
  })

  it("keeps_metadata_literals_and_over_64_loop_presets_valid_on_the_wire", () => {
    const patch = derivedPatch()
    expect(patch.presets[1]?.loops.some((loop) => loop > 64)).toBe(true)
    const withMetadata = { ...patch, metadata: { literal: "#NaN" } }
    const valid = message([{ kind: "patch", patch: withMetadata }])
    expect(decodeBinaryMessage(encodeBinaryMessage(valid))).toEqual(valid)
  })
})
