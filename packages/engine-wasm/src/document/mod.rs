// document: the browser's patch-file handling, ported for the VST3 plugin
// (#429), so a DAW project restores and plays with the editor closed or
// never opened. Control side only; nothing here runs on the process thread.
//
// What it reproduces, and where the TypeScript that defines it lives:
// - `parse_file` (file.rs): packages/core/src/file/file.ts parseFile, its
//   pre-check renames (renames.ts, joins.ts), PatchSchema's checks and
//   normalisations (entities/schema.ts, validate.ts) and the version
//   migrations, through FILE_VERSION. Same result, same error text.
// - `engine_patch` (rhythm.rs): packages/core/src/wasm/enginePatch.ts, the
//   Preset and Euclidean rhythms worked out for the Rust engine, which has
//   no presets or Euclidean code of its own.
//
// Invariants:
// - TypeScript is the definition; this is a port held to it by generated
//   fixtures, never by hand-copied expectations. src/file/file.test.ts
//   writes every file its tests open (and what parseFile made of it) to
//   native-files-v1.json; src/wasm/nativeDocuments.test.ts writes enginePatch
//   for every parity patch and generates tables.rs (paces, presets, choice
//   lists). tests.rs replays both. A migration added in TypeScript reaches
//   the corpus through its own test, and `cargo test` fails until this port
//   follows; FILE_VERSION here is checked against file.ts by that same TS
//   test (nativeDocuments.test.ts), so bumping one without the other fails.
// - Untrusted input: a DAW chunk can hold anything. Every path returns an
//   error instead of panicking (no unwrap or indexing; clippy's lints), and
//   the input is bounded (MAX_FILE_BYTES) before it is parsed. serde_json
//   refuses nesting past 128, so depth can't overflow the stack.
// - `prepare` hands the derived patch to `instance::prepare_patch` as an
//   MSQB runtimePatch message: the same decoder and validators as a patch
//   the editor sends, so native admits nothing the browser's engine doesn't.
// - Imported browser instrument metadata is not part of a patch (#425): the
//   schema keeps only the fields it knows, as parseFile does.
mod choices;
mod euclid;
mod file;
mod json;
mod renames;
mod rhythm;
mod schema;
mod validate;
// Generated from TypeScript (see its header): never reformatted or edited.
#[rustfmt::skip]
#[allow(dead_code, reason = "generated tables; the port reads what it needs")]
mod tables;
#[cfg(test)]
mod tests;

use crate::{
    binary,
    instance::{self, PrepareError, PreparedPatch},
};
use serde_json::Value;

/// The patch file version this port reads up to and writes: FILE_VERSION in
/// packages/core/src/file/file.ts (nativeDocuments.test.ts checks the two).
pub const FILE_VERSION: u32 = 13;
/// The longest file text `prepare` reads: the editor bridge's largest message
/// (kMaxMessageBytes, 16 MiB), which the largest drawable patch fits in.
pub const MAX_FILE_BYTES: usize = 16 * 1024 * 1024;

/// Why a file was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FileErrorKind {
    /// Not JSON (or not UTF-8).
    NotJson,
    /// JSON, but not a midiseq file this version can read: wrong format, a
    /// field out of range, a setting that no longer exists.
    Invalid,
    /// Saved by a newer version (its version is past FILE_VERSION).
    Newer,
    /// Longer than MAX_FILE_BYTES, or over a bound the engine reserves for.
    Limit,
}

/// A refused file: its kind, and parseFile's message for it (where a field
/// is wrong, e.g. "patch.tempo: Too big: expected at most 400").
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FileError {
    pub kind: FileErrorKind,
    pub message: String,
}
impl FileError {
    pub(crate) fn new(kind: FileErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }
}

/// A file read and brought up to FILE_VERSION.
#[derive(Clone, Debug, PartialEq)]
pub struct ParsedFile {
    /// The version the file was saved at (1..=FILE_VERSION).
    pub saved_version: u32,
    /// The patch, checked and migrated: parseFile's `patch`.
    pub patch: Value,
}

/// parseFile: reads a midiseq file of any version up to FILE_VERSION.
pub fn parse_file(text: &str) -> Result<ParsedFile, FileError> {
    file::parse_file(text)
}

/// enginePatch: `patch` (one `parse_file` returned) with the `rhythms` and
/// `presets` the Rust engine plays its rhythm modulations from; the patch
/// as it is when no voice's rhythm is modulated.
pub fn engine_patch(patch: &Value) -> Value {
    rhythm::engine_patch(patch)
}

/// A file prepared for an engine: its migrated patch as canonical JSON (the
/// document native keeps and the editor adopts) and the engine's patch.
pub struct Document {
    pub saved_version: u32,
    /// The migrated patch, compact JSON (object keys sorted).
    pub patch_json: String,
    pub patch: PreparedPatch,
}

/// Reads, migrates, derives and prepares a midiseq file (see the module
/// header). Allocates; control side.
pub fn prepare(bytes: &[u8]) -> Result<Document, FileError> {
    if bytes.len() > MAX_FILE_BYTES {
        return Err(FileError::new(
            FileErrorKind::Limit,
            "The file is over 16 MiB",
        ));
    }
    let text = std::str::from_utf8(bytes)
        .map_err(|_| FileError::new(FileErrorKind::NotJson, "That file isn't JSON."))?;
    let parsed = parse_file(text)?;
    let patch_json = serde_json::to_string(&parsed.patch)
        .map_err(|e| FileError::new(FileErrorKind::Invalid, e.to_string()))?;
    let message = runtime_patch_message(&engine_patch(&parsed.patch))?;
    let patch = instance::prepare_patch(&message).map_err(engine_error)?;
    Ok(Document {
        saved_version: parsed.saved_version,
        patch_json,
        patch,
    })
}

fn engine_error(e: PrepareError) -> FileError {
    let kind = if e.is_limit() {
        FileErrorKind::Limit
    } else {
        FileErrorKind::Invalid
    };
    FileError::new(kind, format!("The engine refused the patch: {}", e.message))
}

/// `patch` as the editor sends it to native: an MSQB commands message whose
/// one record is `runtimePatch` (enginePatchMessage.ts).
fn runtime_patch_message(patch: &Value) -> Result<Vec<u8>, FileError> {
    let value = binary::value::to_value(patch).map_err(|e| {
        FileError::new(
            FileErrorKind::Invalid,
            format!("Patch encoding: {}", e.message),
        )
    })?;
    binary::command_message(
        binary::tag::RUNTIME_PATCH,
        binary::value::Value::object([("patch", value)]),
    )
    .map_err(|e| {
        FileError::new(
            FileErrorKind::Limit,
            format!("Patch encoding: {}", e.message),
        )
    })
}
