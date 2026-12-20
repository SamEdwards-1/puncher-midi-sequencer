// The plug-in's saved state (#429): what a DAW project, a duplicated track
// or a device preset holds of an instance, and how it comes back with no
// editor ever opened.
//
// Format, chunk version 2 (all integers little-endian), written by
// PuncherDev::SerializeState inside iPlug2's IByteChunk (iPlug2 appends its
// own int32 bypass word after it):
//   0   "PNCH"        magic: a foreign or corrupt chunk is refused, not misread
//   4   u32 version   2; 1 was the #422 stub (no payload, read as "nothing
//                     saved"); a newer one is refused as from a newer Puncher
//   8   u32 size      payload bytes that follow, at most kMaxPayloadBytes
//   12  u32 crc32     IEEE CRC-32 of the payload: corruption fails here
//   16  payload       sections: u32 tag, u32 length, `length` bytes
//     'HEAD' (required, 12 bytes): u32 patch file version (MIDISEQ_FILE_VERSION
//            when a document is present, else 0), u32 engine seed, u32 flags
//            (0; unknown flags are ignored)
//     'DOC ' (optional): the patch as a midiseq file, UTF-8 JSON exactly as
//            the browser saves one ({"format":"midiseq","version":N,"patch":
//            ...}), so it runs through the browser's own file checks and
//            migrations (midiseq_document_prepare). Absent: nothing edited yet.
//     'CTRL' (required, 16 bytes): u8 hold, sync, flip, transpose (0/1),
//            i8 solo (-1..3), u8 muted mask (bits 0..3), u8 selected voice
//            (0..3), u8 send modulation CCs (0/1), f64 accent (0..64)
//     'PARM' (required): u32 count, then count x (u32 id, f64 value) host
//            parameters (#430, HostParams.h): every parameter by ID, its
//            plain value. On restore PARM wins over CTRL for the controls a
//            parameter mirrors (IDs below kLiveParamCount; the patch
//            settings from #570 are the DOC's, and their PARM values are
//            only what the host saw); an unknown id (a newer build's) is ignored,
//            a missing one (an older build's chunk) keeps CTRL's value, so
//            adding a parameter needs no version bump. IDs are frozen.
//     'RUNT' (optional): the engine's stopped runtime, an MSQB restore
//            message (midiseq_engine_snapshot_export): RNG, actions,
//            navigation direction, selected voice. Never held notes or a
//            transport position. It is the runtime at the engine's last
//            stop (exported from the engine EngineRunner lends while the
//            host is stopped), so a save while playing carries the last
//            stopped state; absent before the first export.
//     'VOUT' (optional, 8 bytes, #464): u8 role (1 = a voice output; the
//            section is absent for a main), u8 voice (0..3), u16 0, u32 the
//            main's instance number (0 none, else 1..kMaxInstanceNumber).
//            An older build skips it and opens the instance as a main.
//     'AUDN' (retired, #499): written by builds with "Send auditions as MIDI"
//            on. Now skipped as an unknown tag, as auditions always send MIDI,
//            and never written. Don't reuse the tag: saved sets still hold it.
//     'VPRT' (optional, #516): each voice's MIDI port by name, four times u16
//            byte length (0 none, at most kMaxPortNameBytes) then UTF-8 bytes.
//            Absent when no voice has one. A name, never a device ID: IDs shift
//            as ports come and go. An older build skips it. The mapping belongs
//            to the instance, not to a pattern: pages (#485) keep one per voice.
//     'THEM' (optional, #569): the instance's editor theme choice, UTF-8 JSON
//            text exactly as the editor sent it (1..kMaxThemeBytes bytes; the
//            editor makes it whole, so a theme the build lacks falls back
//            there). Absent: none saved, and the editor starts on the theme
//            last chosen in any instance. Not part of the patch file. An
//            older build skips it.
//     'WSIZ' (optional, 4 bytes, #454): u16 width, u16 height, the editor
//            window's size as the host last set it (each 1..kMaxEditorSide;
//            PuncherDev clamps to config.h's limits). Absent: the default
//            size (PLUG_WIDTH x PLUG_HEIGHT). An older build skips it.
//     'CCBD' (optional, #570): CC bindings (CcBindings.h): u32 count (at most
//            kMaxCcBindings), then count x (u32 parameter id, u8 channel
//            0..15, u8 cc 0..127, u16 0). Absent when nothing is bound. An id
//            this build doesn't know (a newer build's parameter) is skipped;
//            a channel or CC out of range refuses the chunk. An older build
//            skips the section and opens the instance with no bindings.
//   Unknown tags are skipped (a later minor addition reads in this build);
//   a duplicate tag, a section running past the payload or a field out of
//   range refuses the whole chunk. Bump kStateChunkVersion for anything an
//   older build must not read.
//
// Invariants:
// - Decoding is pure and bounded: it never reads past `size`, allocates at
//   most the payload, and refuses rather than repairs. A refused chunk
//   changes nothing (PuncherDev keeps the state it had and reports why).
// - PrepareRestore does all the parsing, migration and engine preparation
//   on the calling (control) thread and touches no engine or bridge; the
//   bridge adopts the result in one step (EditorBridge::Restore).
// - Transient playback state is never saved: no held notes, no transport.
//   After a restore, a transport reset returns to the HEAD seed (the host
//   transport resets at every play from the top, so renders repeat).
#pragma once

#include "EditorBridge.h"

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

namespace puncher {

constexpr uint32_t kStateChunkVersion = 2;
// A document is at most the editor bridge's largest message; the runtime is
// a few KiB in practice (4 voices, 64 steps, the bounded CC dedupe store).
constexpr size_t kMaxDocumentBytes = MIDISEQ_MAX_FILE_BYTES;
constexpr size_t kMaxRuntimeBytes = 4u * 1024u * 1024u;
constexpr size_t kMaxPayloadBytes = kMaxDocumentBytes + kMaxRuntimeBytes + 64u * 1024u;
constexpr size_t kChunkHeaderBytes = 16;
// Host-report instance numbers a voice output can link to (#464, VoiceLinks.h).
constexpr uint32_t kMaxInstanceNumber = 64;
// An editor side a WSIZ section may hold (#454): past any display, so only a
// hand-made chunk is refused; config.h's PLUG_MAX_* clamps a real one.
constexpr uint16_t kMaxEditorSide = 16384;

/** What a chunk carries, decoded but not yet prepared. */
struct SavedState
{
  uint32_t patchVersion = 0;  // the DOC's file version; 0 without a DOC
  uint32_t seed = 1;          // the engine's creation seed (the browser's default)
  std::string document;       // midiseq file JSON; empty: nothing edited yet
  BridgeControls controls;
  std::vector<std::pair<uint32_t, double>> parameters;
  std::vector<uint8_t> runtime;  // MSQB restore message; empty: none
  // VOUT (#464): a voice output linked to main `outputMain`'s voice
  bool voiceOutput = false;
  uint32_t outputMain = 0;
  uint8_t outputVoice = 0;
  // VPRT (#516): each voice's port; empty for none
  std::array<std::string, kVoiceCount> voicePorts;
  // THEM (#569): the editor's theme choice as JSON text; empty for none
  std::string theme;
  // WSIZ (#454): the editor window's size; 0 x 0 for the default
  uint16_t editorWidth = 0;
  uint16_t editorHeight = 0;
  std::vector<CcBinding> ccBindings;  // CCBD (#570); empty for none
};
constexpr uint32_t kMaxCcBindings = 4096;  // a bound on what a chunk may claim

/** The chunk bytes for `state` (header and payload). */
std::vector<uint8_t> EncodeStateChunk(const SavedState& state);

/**
 * Reads a chunk from `data`. On success fills `out` and `consumed` (bytes
 * the chunk took, so a caller can read what follows) and returns true; on
 * failure returns false with `error` saying why. `newestVersion` is the
 * newest chunk version this build reads: kStateChunkVersion, or another in
 * the simulated-upgrade test.
 */
bool DecodeStateChunk(const uint8_t* data, size_t size, SavedState& out, size_t& consumed,
                      std::string& error, uint32_t newestVersion = kStateChunkVersion);

/** `patch` as a current midiseq file, the DOC section's text (UTF-8). */
std::string DocumentText(const Json& patch);

/**
 * Runs the browser's file checks and migrations on `document` and derives
 * the engine's patch (midiseq_document_prepare). On success `patch` owns a
 * prepared engine patch and `canonical` holds the migrated patch object.
 * Shared by state restore and every editor patch (EditorBridge).
 */
bool PrepareDocument(const std::string& document, MidiseqPatch*& patch, Json& canonical,
                     uint32_t& savedVersion, std::string& error);

/** A decoded chunk, prepared for the engine; owns its handles. */
struct PreparedRestore
{
  PreparedRestore() = default;
  PreparedRestore(const PreparedRestore&) = delete;
  PreparedRestore& operator=(const PreparedRestore&) = delete;
  ~PreparedRestore();

  bool hasDocument = false;
  uint32_t savedVersion = 0;  // the document's version before migration
  uint32_t seed = 1;
  Json document;  // the patch native keeps; null without a document
  BridgeControls controls;
  MidiseqPatch* patch = nullptr;        // null without a document
  MidiseqSnapshot* snapshot = nullptr;  // null without a runtime section
  std::vector<uint8_t> runtime;         // the RUNT bytes `snapshot` came from
  bool voiceOutput = false;             // VOUT (#464), as SavedState
  uint32_t outputMain = 0;
  uint8_t outputVoice = 0;
  std::array<std::string, kVoiceCount> voicePorts;  // VPRT (#516), as SavedState
  std::string theme;                                // THEM (#569), as SavedState
  uint16_t editorWidth = 0;                         // WSIZ (#454), as SavedState
  uint16_t editorHeight = 0;
  std::vector<CcBinding> ccBindings;                // CCBD (#570), known IDs only
};

/**
 * Prepares `state` for adoption: the document through PrepareDocument, the
 * runtime through midiseq_snapshot_prepare. All or nothing: on failure
 * returns false with `error`, and `out` holds no handle.
 */
bool PrepareRestore(const SavedState& state, PreparedRestore& out, std::string& error);

/** IEEE CRC-32 (the zlib/PNG polynomial), as the header stores it. */
uint32_t Crc32(const uint8_t* data, size_t size);

}  // namespace puncher
