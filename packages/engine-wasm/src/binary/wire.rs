// Named wire constants of the MSQB v1 protocol (#380): record tags, error
// codes, reserved-IO statuses, scalar field indexes and the header offsets.
// Every number here is frozen for protocol version 1 and mirrors a name on
// the TypeScript side (`packages/core/src/binary`: `HEADER_OFFSET`,
// `BINARY_ERRORS`, `BINARY_SCALAR_FIELDS`, the `definitions` tag table in
// records.ts). Changing a value is a protocol version bump on both sides,
// not a refactor. The reference layout is PROTOCOL.md; BINARY_ABI.md owns
// the receiver rules.
//
// The tables are complete on purpose: a tag the WASM receiver never emits
// (preview results, worker-only codes) is still named so the Rust and TS
// tables can be diffed line for line.
#![allow(
    dead_code,
    reason = "complete v1 wire table, mirrored from the TS side"
)]

/// Byte offsets inside the 64-byte header, little-endian; TS `HEADER_OFFSET`.
pub mod header {
    pub const MAGIC: usize = 0; // u32 "MSQB"
    pub const VERSION: usize = 4; // u16
    pub const KIND: usize = 6; // u16 group: 1 commands, 2 results, 3 error
    pub const BYTE_LENGTH: usize = 8; // u32 whole message, header included
    pub const COUNT: usize = 12; // u32 record count
    pub const SEQUENCE: usize = 16; // f64 safe integers from here on
    pub const REVISION: usize = 24;
    pub const RUN: usize = 32;
    pub const JOB: usize = 40; // -1 encodes null
    pub const ENGINE: usize = 48; // -1 encodes null
    pub const RESERVED: usize = 56; // two u32 zeros
    pub const BYTES: usize = 64;
    /// Each record starts `u16 tag, u16 flags (0), u32 payload length`, and
    /// the next prefix is padded to start 8-aligned from the packet start.
    pub const RECORD_PREFIX: usize = 8;
    pub const RECORD_ALIGN: usize = 8;
    pub const MAGIC_VALUE: u32 = 0x4251_534d;
    pub const VERSION_VALUE: u16 = 1;
}

/// Message groups (header `kind`).
pub mod group {
    pub const COMMANDS: u16 = 1;
    pub const RESULTS: u16 = 2;
    pub const ERROR: u16 = 3;
}

/// Record tags, by the `kind` each has in TS `records.ts`. Commands are
/// 1..=23, results 32..=50, the error record 63; 24..=31, 38..=39 and
/// 51..=62 are unassigned and `group_tag` rejects them.
pub mod tag {
    // group 1: commands
    pub const CREATE: u16 = 1;
    pub const PATCH: u16 = 2;
    pub const CONTROLS: u16 = 3;
    pub const QUEUE: u16 = 4;
    pub const START: u16 = 5;
    pub const PAUSE: u16 = 6;
    pub const RESUME: u16 = 7;
    pub const STOP: u16 = 8;
    pub const RENDER: u16 = 9;
    pub const WINDOW: u16 = 10;
    pub const SNAPSHOT: u16 = 11;
    pub const RESTORE: u16 = 12;
    pub const DISPOSE: u16 = 13;
    pub const PREVIEW: u16 = 14;
    pub const EXPORT: u16 = 15;
    pub const CONTINUE: u16 = 16;
    pub const CANCEL: u16 = 17;
    pub const ENVELOPE_POINTS: u16 = 18;
    pub const RUNTIME_CREATE: u16 = 19;
    pub const RUNTIME_PATCH: u16 = 20;
    pub const SCALAR_PATCH: u16 = 21;
    pub const SAVED_SCALAR_PATCH: u16 = 22;
    pub const PATCH_DELTA: u16 = 23;
    // group 2: results
    pub const NOTE_ON: u16 = 32;
    pub const NOTE_OFF: u16 = 33;
    pub const PROGRAM: u16 = 34;
    pub const CC: u16 = 35;
    pub const STEP: u16 = 36;
    pub const DOT: u16 = 37;
    pub const STATUS: u16 = 40;
    pub const RENDERED: u16 = 41;
    pub const SNAPSHOT_RESULT: u16 = 42;
    pub const ROUND: u16 = 43;
    pub const PREVIEW_NOTE: u16 = 44;
    pub const PREVIEW_DOT: u16 = 45;
    pub const COLLISION: u16 = 46;
    pub const PREVIEW_STATUS: u16 = 47;
    pub const BYTES: u16 = 48;
    pub const READY: u16 = 49;
    pub const CREATED: u16 = 50;
    // group 3
    pub const ERROR: u16 = 63;
}

/// Type byte of a cold value (TS values.ts `writeValue` legend). Bytes (7)
/// are a result-only payload; Points is an internal Rust shape, never a tag.
pub mod value_tag {
    pub const NULL: u8 = 0;
    pub const FALSE: u8 = 1;
    pub const TRUE: u8 = 2;
    pub const NUMBER: u8 = 3; // f64
    pub const STRING: u8 = 4; // u32 code units, UTF-16 LE
    pub const ARRAY: u8 = 5; // u32 count
    pub const OBJECT: u8 = 6; // u32 count; per entry u16 key id (0 = inline string)
    pub const BYTES: u8 = 7; // u32 length
    pub const UNDEFINED: u8 = 8;
}

/// Error codes of the group-3 record; the index into TS `BINARY_ERRORS`.
/// `MALFORMED` is a protocol violation (the sender is broken), `LIMIT` is
/// back-pressure (a size cap was hit: MAX_RECORDS, MAX_BYTES, MAX_ITEMS,
/// the string, nesting or render budget caps). A length/count disagreement
/// is MALFORMED on both sides (#371).
pub mod code {
    pub const MALFORMED: u8 = 0;
    pub const VERSION: u8 = 1;
    pub const LIMIT: u8 = 2;
    pub const SEQUENCE: u8 = 3;
    pub const REVISION: u8 = 4;
    pub const STALE: u8 = 5;
    pub const ENGINE: u8 = 6;
    pub const CANCELLED: u8 = 7;
    pub const INTERNAL: u8 = 8;
}

/// Additive status of the reserved-IO entry points in wasm_abi.rs (`reserve_io`,
/// `invoke_reserved`, `release_io`); BINARY_ABI.md "Reserved boundary IO".
pub mod io_status {
    pub const COMPLETE: u32 = 0;
    pub const LENGTH: u32 = 1;
    pub const CAPACITY: u32 = 2;
    pub const BUSY: u32 = 3;
    pub const ALLOCATION: u32 = 4;
}

/// Field byte of the scalar records (tags 21/22); the index into TS
/// `BINARY_SCALAR_FIELDS`. Voice fields are `GATE..=PATTERN_LENGTH`, root
/// fields `TRANSPOSE_AMT | SIZE | SYNC_VOICES | MAX_NOTES_PER_STEP`.
pub mod scalar_field {
    pub const GATE: u8 = 0;
    pub const VELOCITY: u8 = 1;
    pub const TRANSPOSE_AMT: u8 = 2;
    pub const ENABLED: u8 = 3;
    pub const CHANNEL: u8 = 4;
    pub const PROGRAM: u8 = 5;
    pub const PATTERN_LENGTH: u8 = 6;
    pub const SIZE: u8 = 7;
    pub const SYNC_VOICES: u8 = 8;
    pub const MAX_NOTES_PER_STEP: u8 = 9;
    pub const COUNT: u8 = 10;
}

/// The byte that encodes "none" where a u8 carries an optional step or voice
/// (queue/start step, scalar voice); TS `NULL_U8`.
pub const NULL_U8: u8 = 255;
