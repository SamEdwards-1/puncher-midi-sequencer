// CTest for the saved-state chunk (#429), without a host: what a DAW
// project, a duplicated track or a device preset brings back, and every way
// a chunk can be wrong. The documents come from packages/core's generated
// fixtures; the frozen chunk in tests/fixtures/ is what this build saved,
// which every later build must still restore (the simulated upgrade).
// The same paths through the built bundle (getState/setState, editor never
// opened) run in plugin/tests/host/HostSmokeTest.
// Each test is named for the failure it prevents; exit 0 = all passed.
//
// Rewrite the frozen chunk only when the format changes on purpose (and
// then bump kStateChunkVersion, keeping the old file as a legacy case):
//   set PUNCHER_UPDATE_STATE_FIXTURE=1 and run StateChunkTest
// The frozen host parameter table (#430, tests/fixtures/parameters-v1.txt)
// is only ever extended, when a parameter is appended:
//   set PUNCHER_UPDATE_PARAMETER_FIXTURE=1 and run StateChunkTest
#include "StateChunk.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

using namespace puncher;

static int gFailures = 0;

static void Check(bool ok, const char* what)
{
  std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
  if (!ok) gFailures++;
}

// === Fixtures ===============================================================

static std::string ReadFile(const char* path)
{
  std::ifstream in(path, std::ios::binary);
  std::stringstream text;
  text << in.rdbuf();
  return text.str();
}

static Json Documents()
{
  return Json::parse(ReadFile(PUNCHER_DOCUMENTS_FIXTURE), nullptr, false);
}

/** A bridge case from native-engine-patches-v1.json: patch + engine message. */
static const Json& Case(const Json& documents, const char* name)
{
  static const Json none;
  for (const auto& c : documents["cases"])
    if (c.value("name", "") == name) return c;
  return none;
}

static const char kBase64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string Base64(const std::vector<uint8_t>& bytes)
{
  std::string out;
  for (size_t i = 0; i < bytes.size(); i += 3)
  {
    uint32_t n = bytes[i] << 16;
    if (i + 1 < bytes.size()) n |= bytes[i + 1] << 8;
    if (i + 2 < bytes.size()) n |= bytes[i + 2];
    for (size_t k = 0; k < 4; k++)
      out += k <= bytes.size() - i ? kBase64[(n >> (18 - 6 * k)) & 63] : '=';
  }
  return out;
}

static std::vector<uint8_t> Unbase64(const std::string& text)
{
  std::vector<uint8_t> out;
  uint32_t n = 0;
  int bits = 0;
  for (char c : text)
  {
    const char* at = std::strchr(kBase64, c);
    if (!at || !*at) continue;
    n = (n << 6) | static_cast<uint32_t>(at - kBase64);
    bits += 6;
    if (bits >= 8)
    {
      bits -= 8;
      out.push_back(static_cast<uint8_t>(n >> bits));
    }
  }
  return out;
}

static SavedState Sample(const Json& patch)
{
  SavedState s;
  s.patchVersion = MIDISEQ_FILE_VERSION;
  s.seed = 0xC0FFEEu;
  s.document = DocumentText(patch);
  s.controls.hold = true;
  s.controls.transpose = true;
  s.controls.solo = 2;
  s.controls.mutedMask = 0b1001;
  s.controls.selectedVoice = 3;
  s.controls.accentAmount = 33.5;
  s.controls.sendModulationCCs = true;
  s.parameters = {{7, 0.25}, {9, -1.}};
  s.runtime = {1, 2, 3};  // opaque here; PrepareRestore checks it
  return s;
}

static bool Same(const SavedState& a, const SavedState& b)
{
  const auto& x = a.controls;
  const auto& y = b.controls;
  return a.patchVersion == b.patchVersion && a.seed == b.seed && a.document == b.document &&
         a.parameters == b.parameters && a.runtime == b.runtime && x.hold == y.hold &&
         x.sync == y.sync && x.flip == y.flip && x.transpose == y.transpose && x.solo == y.solo &&
         x.mutedMask == y.mutedMask && x.selectedVoice == y.selectedVoice &&
         x.accentAmount == y.accentAmount && x.sendModulationCCs == y.sendModulationCCs;
}

static bool Decodes(const std::vector<uint8_t>& bytes, SavedState& out, std::string& error,
                    uint32_t newest = kStateChunkVersion)
{
  size_t consumed = 0;
  return DecodeStateChunk(bytes.data(), bytes.size(), out, consumed, error, newest);
}

// A chunk whose payload is rewritten by `edit`, with a fixed-up checksum:
// what a crafted chunk (not random corruption) looks like.
template <typename Edit>
static std::vector<uint8_t> Crafted(std::vector<uint8_t> bytes, Edit edit)
{
  std::vector<uint8_t> payload(bytes.begin() + kChunkHeaderBytes, bytes.end());
  edit(payload);
  bytes.resize(kChunkHeaderBytes);
  const uint32_t size = static_cast<uint32_t>(payload.size());
  const uint32_t crc = Crc32(payload.data(), payload.size());
  for (int i = 0; i < 4; i++)
  {
    bytes[8 + i] = static_cast<uint8_t>(size >> (8 * i));
    bytes[12 + i] = static_cast<uint8_t>(crc >> (8 * i));
  }
  bytes.insert(bytes.end(), payload.begin(), payload.end());
  return bytes;
}

static void PutU32At(std::vector<uint8_t>& b, size_t at, uint32_t v)
{
  for (int i = 0; i < 4; i++) b[at + i] = static_cast<uint8_t>(v >> (8 * i));
}

// === Format =================================================================

static void a_saved_state_comes_back_with_every_section_intact(const Json& documents)
{
  const SavedState saved = Sample(Case(documents, "demo")["patch"]);
  const std::vector<uint8_t> bytes = EncodeStateChunk(saved);
  SavedState back;
  std::string error;
  Check(Decodes(bytes, back, error) && Same(saved, back),
        "round trip: document, seed, controls, parameters and runtime");

  // iPlug2 appends its bypass word after the chunk: `consumed` must stop at ours
  std::vector<uint8_t> followed = bytes;
  followed.insert(followed.end(), {0xAA, 0xBB, 0xCC, 0xDD});
  size_t consumed = 0;
  Check(DecodeStateChunk(followed.data(), followed.size(), back, consumed, error) &&
          consumed == bytes.size(),
        "bytes after the chunk are left for iPlug2");

  SavedState empty;
  Check(Decodes(EncodeStateChunk(empty), back, error) && back.document.empty() &&
          back.patchVersion == 0 && back.runtime.empty(),
        "a fresh instance's state (nothing edited) round-trips as nothing");
}

// #464: a voice output reopens linked to the same main's voice; an older
// build's chunk (no VOUT) and a main's reopen as a main
// #499: a set saved with "Send auditions as MIDI" on holds an AUDN section. It
// still loads, and the next save drops it
static void a_saved_audition_midi_section_loads_and_is_dropped_on_the_next_save(const Json& documents)
{
  const SavedState saved = Sample(Case(documents, "demo")["patch"]);
  const std::vector<uint8_t> plain = EncodeStateChunk(saved);
  const std::vector<uint8_t> withAudn = Crafted(plain, [](std::vector<uint8_t>& payload) {
    const uint8_t section[12] = {'A', 'U', 'D', 'N', 4, 0, 0, 0, 1, 0, 0, 0};
    payload.insert(payload.end(), section, section + 12);
  });
  SavedState back;
  std::string error;
  Check(Decodes(withAudn, back, error) && Same(saved, back), "a chunk with an AUDN section loads beside the rest");
  const char audn[] = {'A', 'U', 'D', 'N'};
  const std::vector<uint8_t> next = EncodeStateChunk(back);
  Check(std::search(next.begin(), next.end(), audn, audn + 4) == next.end(), "the next save has no AUDN section");
}

static void voice_ports_survive_a_save_by_name_and_a_malformed_section_is_refused(const Json& documents)
{
  SavedState saved = Sample(Case(documents, "demo")["patch"]);
  saved.voicePorts = {"Port A", "", u8"Caf\u00e9 3", "Port A"};
  SavedState back;
  std::string error;
  Check(Decodes(EncodeStateChunk(saved), back, error) && back.voicePorts == saved.voicePorts && Same(saved, back),
        "each voice's port comes back by name, beside the rest");
  SavedState none = Sample(Case(documents, "demo")["patch"]);
  const std::vector<uint8_t> plain = EncodeStateChunk(none);
  const uint8_t tag[4] = {'V', 'P', 'R', 'T'};
  Check(std::search(plain.begin(), plain.end(), tag, tag + 4) == plain.end() && Decodes(plain, back, error) &&
          back.voicePorts[0].empty(),
        "no port chosen writes no section, so a chunk stays as it was");
  SavedState tooLong = saved;
  tooLong.voicePorts[1] = std::string(kMaxPortNameBytes + 1, 'x');
  Check(!Decodes(EncodeStateChunk(tooLong), back, error), "a port name past the bound is refused");
}

static void a_voice_outputs_link_survives_a_save_and_a_malformed_one_is_refused(const Json& documents)
{
  SavedState saved = Sample(Case(documents, "demo")["patch"]);
  saved.voiceOutput = true;
  saved.outputMain = 3;
  saved.outputVoice = 2;
  SavedState back;
  std::string error;
  Check(Decodes(EncodeStateChunk(saved), back, error) && back.voiceOutput && back.outputMain == 3 &&
          back.outputVoice == 2 && Same(saved, back),
        "a voice output's role, main and voice round-trip beside the rest");
  SavedState main = Sample(Case(documents, "demo")["patch"]);
  Check(Decodes(EncodeStateChunk(main), back, error) && !back.voiceOutput && back.outputMain == 0,
        "a main's chunk carries no voice output section and reopens as a main");
  SavedState badVoice = saved;
  badVoice.outputVoice = 4;
  Check(!Decodes(EncodeStateChunk(badVoice), back, error), "a voice output's voice out of range is refused");
  SavedState badMain = saved;
  badMain.outputMain = kMaxInstanceNumber + 1;
  Check(!Decodes(EncodeStateChunk(badMain), back, error), "a main number past the last instance is refused");
}

static void a_chunk_from_the_422_stub_restores_as_nothing_saved()
{
  const std::vector<uint8_t> stub = {'P', 'N', 'C', 'H', 1, 0, 0, 0, 0, 0, 0, 0};
  SavedState back;
  std::string error;
  Check(Decodes(stub, back, error) && back.document.empty(),
        "a version-1 stub chunk (dev builds before #429) restores as nothing saved");
  std::vector<uint8_t> padded = stub;
  padded[8] = 4;
  padded.insert(padded.end(), {0, 0, 0, 0});
  Check(!Decodes(padded, back, error), "a version-1 chunk with a payload (never written) is refused");
}

static void a_corrupted_byte_anywhere_is_refused_by_the_checksum(const Json& documents)
{
  const std::vector<uint8_t> bytes = EncodeStateChunk(Sample(Case(documents, "demo")["patch"]));
  int accepted = 0;
  for (size_t at = kChunkHeaderBytes; at < bytes.size(); at += 97)
  {
    std::vector<uint8_t> corrupt = bytes;
    corrupt[at] ^= 0x10;
    SavedState back;
    std::string error;
    if (Decodes(corrupt, back, error)) accepted++;
  }
  Check(accepted == 0, "a flipped bit anywhere in the payload is refused (checksum)");
}

static void a_truncated_chunk_is_refused_at_every_length(const Json& documents)
{
  SavedState small = Sample(Case(documents, "demo")["patch"]);
  small.document = DocumentText(Json::object());  // short, so every length is tried
  const std::vector<uint8_t> bytes = EncodeStateChunk(small);
  int accepted = 0;
  for (size_t length = 0; length < bytes.size(); length++)
  {
    SavedState back;
    std::string error;
    size_t consumed = 0;
    if (DecodeStateChunk(bytes.data(), length, back, consumed, error)) accepted++;
  }
  Check(accepted == 0, "every truncation of a chunk is refused, none crashes");
}

static void an_oversized_or_future_chunk_is_refused_before_it_is_read(const Json& documents)
{
  std::vector<uint8_t> bytes = EncodeStateChunk(Sample(Case(documents, "demo")["patch"]));
  SavedState back;
  std::string error;
  std::vector<uint8_t> huge = bytes;
  PutU32At(huge, 8, static_cast<uint32_t>(kMaxPayloadBytes + 1));
  Check(!Decodes(huge, back, error) && error.find("size") != std::string::npos,
        "a payload size over the bound is refused, not allocated");
  std::vector<uint8_t> future = bytes;
  PutU32At(future, 4, kStateChunkVersion + 1);
  Check(!Decodes(future, back, error) && error.find("newer") != std::string::npos,
        "a chunk from a newer Puncher is refused, not misread");
  std::vector<uint8_t> foreign = bytes;
  foreign[0] = 'J';
  Check(!Decodes(foreign, back, error), "a foreign chunk (wrong magic) is refused");
}

static void a_crafted_chunk_with_a_valid_checksum_is_still_checked(const Json& documents)
{
  const std::vector<uint8_t> bytes = EncodeStateChunk(Sample(Case(documents, "demo")["patch"]));
  SavedState back;
  std::string error;
  // payload layout: HEAD (8+12) first
  auto duplicateHead = Crafted(bytes, [](std::vector<uint8_t>& p) {
    p.insert(p.end(), p.begin(), p.begin() + 20);
  });
  Check(!Decodes(duplicateHead, back, error), "a section that appears twice is refused");
  auto unknown = Crafted(bytes, [](std::vector<uint8_t>& p) {
    const uint8_t extra[] = {'N', 'E', 'X', 'T', 2, 0, 0, 0, 9, 9};
    p.insert(p.end(), extra, extra + sizeof extra);
  });
  Check(Decodes(unknown, back, error), "an unknown section (a later minor addition) is skipped");
  auto pastEnd = Crafted(bytes, [](std::vector<uint8_t>& p) { PutU32At(p, 4, 0xFFFFFFF0u); });
  Check(!Decodes(pastEnd, back, error), "a section running past the chunk is refused");
  auto noHead = Crafted(bytes, [](std::vector<uint8_t>& p) { p.erase(p.begin(), p.begin() + 20); });
  Check(!Decodes(noHead, back, error), "a chunk without its header section is refused");
  auto newerPatch = Crafted(bytes, [](std::vector<uint8_t>& p) {
    PutU32At(p, 8, MIDISEQ_FILE_VERSION + 1);
  });
  Check(!Decodes(newerPatch, back, error) && error.find("newer") != std::string::npos,
        "a patch from a newer file version is refused before it is parsed");

  SavedState badSolo = Sample(Case(documents, "demo")["patch"]);
  badSolo.controls.solo = 4;
  Check(!Decodes(EncodeStateChunk(badSolo), back, error), "a solo voice out of range is refused");
  SavedState nanAccent = Sample(Case(documents, "demo")["patch"]);
  nanAccent.controls.accentAmount = std::nan("");
  Check(!Decodes(EncodeStateChunk(nanAccent), back, error), "a non-finite accent is refused");
}

// Anything a project file can hold: random edits to a real payload, the
// checksum fixed so the section parser sees every one (a deterministic
// fuzz). None may crash or read past the chunk, and whatever decodes must be
// in range and come back the same through a re-encode.
static void a_randomly_crafted_chunk_never_decodes_past_its_bytes(const Json& documents)
{
  SavedState small = Sample(Case(documents, "demo")["patch"]);
  small.document = DocumentText(Json::object());  // short, so edits hit every section
  const std::vector<uint8_t> bytes = EncodeStateChunk(small);
  uint32_t rng = 0x2545F491u;
  auto next = [&rng] {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
  };
  int decoded = 0;
  int wrong = 0;
  for (int round = 0; round < 20000; round++)
  {
    const auto crafted = Crafted(bytes, [&](std::vector<uint8_t>& p) {
      for (uint32_t edits = 1 + next() % 4; edits > 0 && !p.empty(); edits--)
      {
        const size_t at = next() % p.size();
        switch (next() % 4)
        {
          case 0: p[at] = static_cast<uint8_t>(next()); break;
          case 1: p.erase(p.begin() + at, p.begin() + std::min(p.size(), at + 1 + next() % 16)); break;
          case 2:
          {
            const std::vector<uint8_t> copy(p.begin(), p.begin() + std::min(p.size(), size_t{1 + next() % 24}));
            p.insert(p.begin() + at, copy.begin(), copy.end());  // e.g. a duplicate section
            break;
          }
          default:  // a small length or count where a field was
            if (at + 4 <= p.size()) PutU32At(p, at, next() % 64);
        }
      }
    });
    SavedState back;
    std::string error;
    size_t consumed = 0;
    if (!DecodeStateChunk(crafted.data(), crafted.size(), back, consumed, error)) continue;
    decoded++;
    const auto& c = back.controls;
    const bool inBounds =
      consumed == crafted.size() &&
      back.document.size() + back.runtime.size() + back.parameters.size() * 12 <=
        crafted.size() - kChunkHeaderBytes &&
      c.solo >= -1 && c.solo < static_cast<int>(kVoiceCount) && c.selectedVoice < kVoiceCount &&
      c.mutedMask < (1u << kVoiceCount) && std::isfinite(c.accentAmount);
    SavedState again;
    if (!inBounds || !Decodes(EncodeStateChunk(back), again, error) || !Same(back, again)) wrong++;
  }
  std::printf("     (%d of 20000 crafted chunks decoded)\n", decoded);
  Check(wrong == 0, "a randomly crafted chunk decodes in bounds or is refused, never past its bytes");
}

// === Prepare ================================================================

static void a_corrupt_document_or_runtime_fails_the_restore_without_a_handle(const Json& documents)
{
  PreparedRestore out;
  std::string error;
  SavedState notJson = Sample(Case(documents, "demo")["patch"]);
  notJson.document = "{\"format\":\"midiseq\",";
  notJson.runtime.clear();
  Check(!PrepareRestore(notJson, out, error) && !out.patch,
        "a document that isn't JSON fails the restore");
  SavedState invalid = notJson;
  Json patch = Case(documents, "demo")["patch"];
  patch["tempo"] = 5000;
  invalid.document = DocumentText(patch);
  Check(!PrepareRestore(invalid, out, error) && error.find("patch.tempo") != std::string::npos,
        "an out-of-range field fails the restore, and says where");
  SavedState newer = notJson;
  Json file = Json::parse(DocumentText(Case(documents, "demo")["patch"]));
  file["version"] = MIDISEQ_FILE_VERSION + 1;
  newer.document = file.dump();
  Check(!PrepareRestore(newer, out, error) && error.find("newer") != std::string::npos,
        "a document from a newer file version is refused");
  SavedState runtime = Sample(Case(documents, "demo")["patch"]);  // runtime {1,2,3}
  PreparedRestore partial;
  Check(!PrepareRestore(runtime, partial, error) && !partial.patch && !partial.snapshot,
        "an invalid runtime fails the whole restore, all or nothing");
}

static void every_older_file_version_restores_through_the_browsers_migrations()
{
  const Json files = Json::parse(ReadFile(PUNCHER_FILES_FIXTURE), nullptr, false);
  int older = 0, failed = 0;
  for (const auto& c : files["cases"])
  {
    if (!c.value("ok", false) || c.value("savedVersion", 0u) >= MIDISEQ_FILE_VERSION) continue;
    SavedState s;
    s.patchVersion = c.value("savedVersion", 0u);
    s.document = c.value("text", "");
    PreparedRestore out;
    std::string error;
    const bool ok = PrepareRestore(s, out, error) && out.patch && out.hasDocument &&
                    out.savedVersion == s.patchVersion && out.document.is_object();
    older++;
    failed += ok ? 0 : 1;
  }
  Check(older >= 8 && failed == 0, "every older file in the browser's corpus restores (v1..v10)");
}

// === Bridge =================================================================

static Json Hello(EditorBridge& bridge)
{
  std::vector<std::string> out;
  bridge.Receive({{"type", "hello"}, {"protocol", 1}}, out);
  return out.empty() ? Json() : Json::parse(out[0], nullptr, false);
}

static void a_project_restores_and_plays_with_the_editor_never_opened(const Json& documents)
{
  const Json& demo = Case(documents, "euclid hits, length and rotate with a modulated pattern length and pace");
  // what an earlier session saved, through its bridge
  // the engine lives in an EngineRunner (#427); no process thread runs here
  EngineRunner editingRunner;
  EditorBridge editing;
  editing.AttachRunner(&editingRunner);
  Json ready = Hello(editing);
  std::vector<std::string> out;
  editing.Receive({{"type", "patch"}, {"session", ready["session"]}, {"requestId", 1},
                   {"baseRevision", 0}, {"patch", demo["patch"]}, {"engine", demo["message"]}},
                  out);
  editing.Receive({{"type", "actions"}, {"session", ready["session"]}, {"requestId", 2},
                   {"actions", {{"flip", true}}}},
                  out);
  const std::vector<uint8_t> bytes = EncodeStateChunk(editing.Save());

  // a new instance, never connected to an editor
  EngineRunner restoredRunner;
  EditorBridge restored;
  restored.AttachRunner(&restoredRunner);
  SavedState state;
  std::string error;
  PreparedRestore prepared;
  out.clear();
  const bool ok = Decodes(bytes, state, error) && PrepareRestore(state, prepared, error) &&
                  restored.Restore(prepared, out);
  Check(ok && restored.HasEngine() && !restored.Connected() && out.empty(),
        "a chunk restores into an engine with no editor and sends nothing");
  Check(restored.Patch() == demo["patch"] && restored.Revision() == 1,
        "the restored document is the one the editor sent, at a new revision");
  Check(restored.Controls().flip, "the saved controls come back");
  Check(!prepared.patch && !prepared.snapshot, "the bridge took the prepared handles");
  // the editor opens later: ready carries the restored patch
  Json later = Hello(restored);
  Check(later["patch"] == demo["patch"] && later["controls"]["actions"]["flip"] == true,
        "an editor opened after the restore adopts it from ready");

  // a duplicate instance saves exactly what it restored
  Check(EncodeStateChunk(restored.Save()) == bytes, "a restored instance saves the same chunk");
}

static void an_open_editor_adopts_a_restore_at_the_next_revision(const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  EditorBridge bridge;
  Hello(bridge);
  SavedState state = Sample(demo["patch"]);
  state.runtime.clear();
  PreparedRestore prepared;
  std::string error;
  std::vector<std::string> out;
  // the patch, then the restored controls (#430: they are host parameters,
  // so the editor must show them, not keep its own)
  Check(PrepareRestore(state, prepared, error) && bridge.Restore(prepared, out) && out.size() == 2 &&
          Json::parse(out[1], nullptr, false).value("type", "") == "controls" &&
          Json::parse(out[1], nullptr, false)["controls"]["solo"] == 2,
        "a restore while the editor is open sends it one patch, then the restored controls");
  const Json push = out.empty() ? Json() : Json::parse(out[0], nullptr, false);
  Check(push.value("type", "") == "patch" && push.value("revision", 0u) == 1u &&
          push["patch"] == demo["patch"],
        "the push carries the restored patch and revision (the editor clears its history)");
}

static void an_editor_patch_with_a_valid_engine_message_but_an_invalid_document_is_refused(
  const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  EngineRunner runner;
  EditorBridge bridge;
  bridge.AttachRunner(&runner);
  Json ready = Hello(bridge);
  Json patch = demo["patch"];
  patch["voices"][0]["gate"] = 7;  // the engine message beside it is still the demo's
  std::vector<std::string> out;
  bridge.Receive({{"type", "patch"}, {"session", ready["session"]}, {"requestId", 1},
                  {"baseRevision", 0}, {"patch", patch}, {"engine", demo["message"]}},
                 out);
  const Json reply = out.empty() ? Json() : Json::parse(out[0], nullptr, false);
  Check(reply.value("code", "") == "invalid" &&
          reply.value("message", "").find("patch.voices.0.gate") != std::string::npos &&
          bridge.Revision() == 0 && !bridge.HasEngine(),
        "a document the file checks refuse is refused, whatever the engine message");
}

static void a_chunk_saved_by_this_build_restores_in_a_build_with_its_version_bumped(
  const Json& documents)
{
  const char* path = PUNCHER_STATE_FIXTURE;
  SavedState saved = Sample(Case(documents, "preset range over unheld custom slots")["patch"]);
  saved.runtime.clear();
  // The frozen bytes hold patch file version 11, as the build that froze
  // them saved (#442). A later FILE_VERSION (12: modulations low to high,
  // 13: time signatures, #457) changes what this build saves, not what
  // that one did, so the sample
  // is pinned to 11 to match them; a rewrite freezes it at 11 too.
  constexpr uint32_t kFrozenFileVersion = 11;
  saved.patchVersion = kFrozenFileVersion;
  const std::string current = "\"version\":" + std::to_string(MIDISEQ_FILE_VERSION);
  const size_t at = saved.document.rfind(current);
  if (at != std::string::npos)
    saved.document.replace(at, current.size(), "\"version\":" + std::to_string(kFrozenFileVersion));
  char* update = nullptr;
  size_t updateLength = 0;
  _dupenv_s(&update, &updateLength, "PUNCHER_UPDATE_STATE_FIXTURE");
  const bool rewrite = update != nullptr;
  std::free(update);
  if (rewrite)
  {
    std::ofstream(path, std::ios::binary) << Base64(EncodeStateChunk(saved)) << "\n";
    std::printf("wrote %s\n", path);
  }
  const std::vector<uint8_t> frozen = Unbase64(ReadFile(path));
  SavedState back;
  std::string error;
  PreparedRestore prepared;
  Check(Decodes(frozen, back, error, kStateChunkVersion + 1) && Same(saved, back) &&
          PrepareRestore(back, prepared, error) && prepared.patch,
        "the frozen chunk from this build restores in a build one chunk version newer");
  // #430 on #442's frozen bytes: its PARM holds ids 7 (0.25) and 9 (-1),
  // written before they were Mute 4 and Accent. PARM wins over CTRL for
  // those (Mute 4 rounds off; Accent clamps to its floor); the ids it lacks
  // keep CTRL's Hold, Transpose and Solo.
  const BridgeControls& c = prepared.controls;
  Check(c.hold && c.transpose && !c.sync && !c.flip && c.solo == 2 && c.mutedMask == 0b0001 &&
          c.accentAmount == 1. && c.selectedVoice == 3,
        "the frozen chunk restores PARM over CTRL, and CTRL where PARM has no id");
}

// === Host parameters (#430) =================================================
// PARM holds every host parameter by ID. These are the saved-session side of
// the frozen parameter contract: values win over CTRL, an older chunk without
// a later parameter keeps CTRL's value, a newer chunk's unknown ID is
// skipped, and the ID table itself never changes under a saved session.

static std::string ParameterTable()
{
  static const char* const kKinds[] = {"toggle", "list", "integer"};
  std::string out;
  for (const HostParamInfo& p : kHostParams)
  {
    char line[160];
    snprintf(line, sizeof(line), "%u\t%s\t%s\t%d\t%d\t%d\t%s\n", p.id, p.name,
             kKinds[static_cast<int>(p.kind)], p.minValue, p.maxValue, p.defaultValue, p.label);
    out += line;
  }
  return out;
}

static void the_parameter_ids_names_and_ranges_never_change_under_a_saved_session()
{
  const char* path = PUNCHER_PARAMETER_FIXTURE;
  char* update = nullptr;
  size_t updateLength = 0;
  _dupenv_s(&update, &updateLength, "PUNCHER_UPDATE_PARAMETER_FIXTURE");
  const bool rewrite = update != nullptr;
  std::free(update);
  const std::string header =
    "# Puncher host parameters, frozen for release (#430; plugin/HostParams.h). Append only:\n"
    "# id\tname\tkind\tmin\tmax\tdefault\tunits\n";
  if (rewrite)
  {
    std::ofstream(path, std::ios::binary) << header << ParameterTable();
    std::printf("wrote %s\n", path);
  }
  std::string frozen = ReadFile(path);
  frozen.erase(std::remove(frozen.begin(), frozen.end(), '\r'), frozen.end());
  const std::string table = ParameterTable();
  // every frozen row unchanged and in place; rows appended after it are a
  // later build's additions (the fixture is then extended, never edited)
  const bool prefix = frozen.size() > header.size() && frozen.compare(0, header.size(), header) == 0 &&
                      table.compare(0, frozen.size() - header.size(), frozen, header.size()) == 0;
  Check(prefix, "the parameter table keeps every frozen ID, name, range and default (tests/fixtures/parameters-v1.txt)");
}

static SavedState WithParameters(const Json& patch, std::vector<std::pair<uint32_t, double>> parameters)
{
  SavedState s = Sample(patch);
  s.runtime.clear();
  s.parameters = std::move(parameters);
  return s;
}

static bool Restored(const SavedState& state, PreparedRestore& prepared)
{
  const std::vector<uint8_t> bytes = EncodeStateChunk(state);
  SavedState back;
  std::string error;
  return Decodes(bytes, back, error) && PrepareRestore(back, prepared, error);
}

static void saved_parameter_values_win_over_the_controls_section(const Json& documents)
{
  // CTRL (Sample): hold on, solo voice 3, mutes 1 and 4, accent 33.5
  PreparedRestore prepared;
  const bool ok = Restored(WithParameters(Case(documents, "demo")["patch"],
                                          {{kParamHold, 0.}, {kParamMute1 + 1, 1.}, {kParamSolo, 0.},
                                           {kParamAccent, 48.}}),
                           prepared);
  const BridgeControls& c = prepared.controls;
  Check(ok && !c.hold && c.transpose && c.mutedMask == 0b1011 && c.solo == -1 && c.accentAmount == 48.,
        "restore: PARM values win over CTRL; a control PARM doesn't name keeps CTRL's value");
}

static void a_session_saved_before_a_parameter_existed_keeps_its_control_value(const Json& documents)
{
  // An older build's chunk: parameters 0-8 only (no Accent yet). Accent
  // keeps CTRL's 33.5, the rest come from PARM.
  std::vector<std::pair<uint32_t, double>> older;
  for (uint32_t id = 0; id < kParamAccent; id++) older.emplace_back(id, id == kParamFlip ? 1. : 0.);
  PreparedRestore prepared;
  const bool ok = Restored(WithParameters(Case(documents, "demo")["patch"], older), prepared);
  Check(ok && prepared.controls.accentAmount == 33.5 && prepared.controls.flip && !prepared.controls.hold &&
          prepared.controls.mutedMask == 0,
        "restore: a parameter added after the session was saved keeps the saved control (simulated upgrade)");
}

static void a_parameter_id_from_a_newer_build_is_skipped_not_misread(const Json& documents)
{
  // A newer build's chunk: ids this build doesn't have (read as one of its
  // own, they would switch CTRL's Hold or Transpose off)
  PreparedRestore prepared;
  const bool ok = Restored(WithParameters(Case(documents, "demo")["patch"],
                                          {{kHostParamCount + kParamHold, 0.}, {4240 + kParamTranspose, 0.},
                                           {kParamSync, 1.}}),
                           prepared);
  Check(ok && prepared.controls.sync && prepared.controls.hold && prepared.controls.transpose &&
          prepared.controls.accentAmount == 33.5 && prepared.controls.mutedMask == 0b1001,
        "restore: unknown parameter IDs (a newer build's) are ignored; known ones apply");
  PreparedRestore clamped;
  Check(Restored(WithParameters(Case(documents, "demo")["patch"], {{kParamAccent, 1e300}, {kParamSolo, -9.}}),
                 clamped) &&
          clamped.controls.accentAmount == 64. && clamped.controls.solo == -1,
        "restore: out-of-range parameter values are clamped to the parameter's range");
  // CTRL's accent may be 0 (a chunk with no PARM accent); the parameter's
  // floor is 1, so the host's and the editor's view match the engine's
  SavedState zero = WithParameters(Case(documents, "demo")["patch"], {});
  zero.controls.accentAmount = 0.;
  PreparedRestore lifted;
  Check(Restored(zero, lifted) && lifted.controls.accentAmount == 1.,
        "restore: a saved accent of 0 comes back as the Accent parameter's floor (1)");
}

static void a_saved_session_reloads_every_parameter_where_the_editor_left_it(const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  EngineRunner runner;
  EditorBridge editing;
  editing.AttachRunner(&runner);
  Json ready = Hello(editing);
  std::vector<std::string> out;
  const Json session = ready["session"];
  editing.Receive({{"type", "actions"}, {"session", session}, {"requestId", 1}, {"actions", {{"sync", true}}}}, out);
  editing.Receive({{"type", "listening"}, {"session", session}, {"requestId", 2}, {"solo", 1}, {"muted", {0, 3}}}, out);
  editing.Receive({{"type", "accentAmount"}, {"session", session}, {"requestId", 3}, {"amount", 12}}, out);
  const uint32_t edited = editing.TakeEditedParams();
  const SavedState saved = editing.Save();
  EngineRunner restoredRunner;
  EditorBridge restored;
  restored.AttachRunner(&restoredRunner);
  PreparedRestore prepared;
  out.clear();
  const bool ok = Restored(saved, prepared) && restored.Restore(prepared, out);
  bool same = saved.parameters.size() == kHostParamCount;
  for (uint32_t id = 0; id < kHostParamCount; id++)
    same = same && ControlPlain(restored.Controls(), id) == ControlPlain(editing.Controls(), id);
  Check(ok && same && restored.TakeEditedParams() == 0 &&
          edited == ((1u << kParamSync) | (1u << kParamMute1) | (1u << (kParamMute1 + 3)) |
                     (1u << kParamSolo) | (1u << kParamAccent)),
        "a saved session reloads every parameter, and a restore is no editor gesture");
}

// #569: each instance keeps its own theme, as every Puncher in a host shares
// one WebView2 local storage
static void each_instances_theme_comes_back_with_it_and_a_chunk_without_one_loads(const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  const Json light = {{"mode", "light"}, {"dark", "dark"}, {"light", "light"}};
  EditorBridge editing;
  Json ready = Hello(editing);
  Check(ready.contains("theme") && ready["theme"].is_null(), "a new instance's ready says no theme is saved");
  std::vector<std::string> out;
  editing.Receive({{"type", "theme"}, {"session", ready["session"]}, {"requestId", 1}, {"theme", light}}, out);
  Check(out.size() == 1 && Json::parse(out[0], nullptr, false).value("type", "") == "ack",
        "the editor's theme is accepted");
  editing.Receive({{"type", "theme"}, {"session", ready["session"]}, {"requestId", 2}, {"theme", "light"}}, out);
  editing.Receive({{"type", "theme"},
                   {"session", ready["session"]},
                   {"requestId", 3},
                   {"theme", {{"mode", std::string(kMaxThemeBytes, 'x')}}}},
                  out);
  Check(out.size() == 3 && Json::parse(out[1], nullptr, false).value("code", "") == "malformed" &&
          Json::parse(out[2], nullptr, false).value("code", "") == "malformed" &&
          Json::parse(editing.Theme(), nullptr, false) == light,
        "a theme that isn't an object, or is over the bound, is refused and changes nothing");

  // the set saved and reopened: a new instance restores it, no editor open
  SavedState saved = editing.Save();
  saved.document = DocumentText(demo["patch"]);
  saved.patchVersion = MIDISEQ_FILE_VERSION;
  EditorBridge restored;
  PreparedRestore prepared;
  out.clear();
  Check(Restored(saved, prepared) && restored.Restore(prepared, out) && out.empty() &&
          Hello(restored)["theme"] == light,
        "the theme comes back with the instance, and the next editor opens on it");
  // the theme alone, not the whole chunk: `saved` is `editing`'s state with a
  // document put in by hand, so its PARM holds the patch settings' defaults
  // (#570: IDs 10-12 are read from the patch) where `restored` saves the demo's
  Check(restored.Save().theme == saved.theme && Json::parse(restored.Save().theme, nullptr, false) == light,
        "a duplicated instance saves the same theme");

  // a theme this build lacks still loads: the editor makes it whole
  SavedState gone = Sample(demo["patch"]);
  gone.theme = R"({"mode":"dark","dark":"a-studio-theme-since-removed"})";
  SavedState back;
  std::string error;
  Check(Decodes(EncodeStateChunk(gone), back, error) && back.theme == gone.theme && Same(gone, back),
        "a chunk naming a theme this build lacks loads, the theme as it was saved");

  // a chunk from before #569 (or never themed) has no section and loads
  const std::vector<uint8_t> plain = EncodeStateChunk(Sample(demo["patch"]));
  const uint8_t tag[4] = {'T', 'H', 'E', 'M'};
  Check(std::search(plain.begin(), plain.end(), tag, tag + 4) == plain.end() && Decodes(plain, back, error) &&
          back.theme.empty(),
        "no theme writes no section, and a chunk without one loads with none");
  SavedState tooLong = Sample(demo["patch"]);
  tooLong.theme = std::string(kMaxThemeBytes + 1, ' ');
  Check(!Decodes(EncodeStateChunk(tooLong), back, error), "a theme section past the bound is refused");

  // an open editor follows a restore that changes the theme; one without a
  // theme clears it, so the editor takes the default a new instance would
  EditorBridge open;
  Hello(open);
  gone.runtime.clear();  // Sample's stand-in runtime isn't one PrepareRestore takes
  SavedState unthemedState = Sample(demo["patch"]);
  unthemedState.runtime.clear();
  PreparedRestore themed;
  out.clear();
  Check(Restored(gone, themed) && open.Restore(themed, out) && out.size() == 3 &&
          Json::parse(out[2], nullptr, false).value("type", "") == "theme" &&
          Json::parse(out[2], nullptr, false)["theme"]["dark"] == "a-studio-theme-since-removed",
        "a restore while the editor is open pushes it the restored theme");
  PreparedRestore unthemed;
  out.clear();
  Check(Restored(unthemedState, unthemed) && open.Restore(unthemed, out) && out.size() == 3 &&
          Json::parse(out[2], nullptr, false)["theme"].is_null() && open.Theme().empty(),
        "a restore without a theme clears it, and tells the open editor");
}

// #454: the editor reopens at the size the host last gave it
static void the_editor_size_comes_back_and_a_malformed_one_is_refused(const Json& documents)
{
  SavedState saved = Sample(Case(documents, "demo")["patch"]);
  saved.editorWidth = 1500;
  saved.editorHeight = 900;
  SavedState back;
  std::string error;
  Check(Decodes(EncodeStateChunk(saved), back, error) && back.editorWidth == 1500 && back.editorHeight == 900 &&
          Same(saved, back),
        "the editor size comes back beside the rest");
  const std::vector<uint8_t> plain = EncodeStateChunk(Sample(Case(documents, "demo")["patch"]));
  const uint8_t tag[4] = {'W', 'S', 'I', 'Z'};
  Check(std::search(plain.begin(), plain.end(), tag, tag + 4) == plain.end() && Decodes(plain, back, error) &&
          back.editorWidth == 0 && back.editorHeight == 0,
        "the default size writes no section, and a chunk without one loads at the default");
  SavedState huge = saved;
  huge.editorWidth = kMaxEditorSide + 1;
  Check(!Decodes(EncodeStateChunk(huge), back, error), "an editor size past the bound is refused");
}

// === CC bindings and patch settings (#570) ==================================

static void cc_bindings_survive_a_save_and_a_build_without_them_skips_the_section(const Json& documents)
{
  SavedState saved = Sample(Case(documents, "demo")["patch"]);
  saved.ccBindings = {{kParamMute1 + 1, 0, 74}, {kParamPace, 15, 127}};
  SavedState back;
  std::string error;
  Check(Decodes(EncodeStateChunk(saved), back, error) && back.ccBindings == saved.ccBindings && Same(saved, back),
        "ccbd: the bindings come back beside the rest");
  // what an older build does: CCBD is a tag it doesn't know
  const std::vector<uint8_t> older = Crafted(EncodeStateChunk(saved), [](std::vector<uint8_t>& payload) {
    const uint8_t tag[4] = {'C', 'C', 'B', 'D'};
    auto at = std::search(payload.begin(), payload.end(), tag, tag + 4);
    if (at != payload.end()) at[3] = 'X';
  });
  Check(older != EncodeStateChunk(saved) && Decodes(older, back, error) && back.ccBindings.empty() && Same(saved, back),
        "ccbd: a reader that doesn't know the section skips it and opens everything else");
  SavedState none = Sample(Case(documents, "demo")["patch"]);
  const std::vector<uint8_t> plain = EncodeStateChunk(none);
  const uint8_t tag[4] = {'C', 'C', 'B', 'D'};
  Check(std::search(plain.begin(), plain.end(), tag, tag + 4) == plain.end(),
        "ccbd: nothing bound writes no section, so a chunk stays as it was");
  SavedState newer = saved;
  newer.ccBindings.push_back({kHostParamCount + 4, 1, 1});  // a newer build's parameter
  Check(Decodes(EncodeStateChunk(newer), back, error) && back.ccBindings == saved.ccBindings,
        "ccbd: a binding of a parameter this build doesn't have is skipped");
  SavedState wild = saved;
  wild.ccBindings[0].channel = 16;
  Check(!Decodes(EncodeStateChunk(wild), back, error), "ccbd: a channel past 16 refuses the chunk");
  wild = saved;
  wild.ccBindings[1].cc = 128;
  Check(!Decodes(EncodeStateChunk(wild), back, error), "ccbd: a CC past 127 refuses the chunk");
}

static void host_automation_of_a_patch_setting_edits_the_patch_and_is_never_sent_back(const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  EngineRunner runner;
  EditorBridge bridge;
  bridge.AttachRunner(&runner);
  int plain[kHostParamCount] = {};
  plain[kParamPace] = 0;  // 32nd T
  std::vector<std::string> out;
  Check(!bridge.AdoptHostSettings(1u << kParamPace, plain, out) && bridge.Patch().is_null(),
        "settings: with no patch yet (a fresh instance) host automation edits nothing");
  const Json ready = Hello(bridge);
  bridge.Receive({{"type", "patch"}, {"session", ready["session"]}, {"requestId", 1}, {"baseRevision", 0},
                  {"patch", demo["patch"]}, {"engine", demo["message"]}},
                 out);
  // the demo's settings differ from the defaults the host was shown
  Check(bridge.TakeEditedParams() == 0 && bridge.TakeSyncedParams() != 0,
        "settings: a fresh instance's first patch is no gesture; the host is only told the values");
  out.clear();
  plain[kParamNotes] = 2;
  plain[kParamSyncVoices] = 1;
  const bool adopted =
    bridge.AdoptHostSettings((1u << kParamPace) | (1u << kParamNotes) | (1u << kParamSyncVoices), plain, out);
  const Json push = out.size() == 1 ? Json::parse(out[0], nullptr, false) : Json();
  Check(adopted && bridge.Patch()["pace"] == "32ndT" && bridge.Patch()["maxNotesPerStep"] == 2 &&
          bridge.Patch()["syncVoices"] == true && bridge.Revision() == 2,
        "settings: the host's Pace, Notes per step and Sync voices edit the patch at a new revision");
  Check(push.value("type", "") == "patch" && push.value("automation", false) && push["patch"]["pace"] == "32ndT" &&
          bridge.TakeEditedParams() == 0,
        "settings: the open editor gets the patch marked automation, and the host no gesture");
  out.clear();
  Check(!bridge.AdoptHostSettings(1u << kParamPace, plain, out) && out.empty() && bridge.Revision() == 2,
        "settings: the host echoing a value native has changes nothing");
  // the editor moves Pace: a gesture for Pace alone
  Json edited = bridge.Patch();
  edited["pace"] = "16th";
  bridge.Receive({{"type", "patch"}, {"session", ready["session"]}, {"requestId", 2}, {"baseRevision", 2},
                  {"patch", edited}, {"engine", demo["message"]}},
                 out);
  Check(bridge.TakeEditedParams() == (1u << kParamPace) && bridge.ParamPlain(kParamPace) == 4,
        "settings: an editor patch that changes Pace is a Pace gesture, read from the patch");
  const SavedState saved = bridge.Save();
  Check(saved.parameters.size() == kHostParamCount && saved.parameters[kParamNotes].second == 2.,
        "settings: PARM saves the patch settings as the host sees them");
}

// === THEM, WSIZ and CCBD together (#569, #454, #570) =========================
// Three lanes each added an optional section to one decoder. Each must load
// wherever it sits in the payload and whichever of the others are missing: a
// section read as "unknown" would be skipped without an error, and the theme,
// the window size or the bindings would quietly not come back.

// The payload's sections as (tag, bytes with their 8-byte head), in order.
static std::vector<std::pair<std::string, std::vector<uint8_t>>> Sections(const std::vector<uint8_t>& payload)
{
  std::vector<std::pair<std::string, std::vector<uint8_t>>> sections;
  for (size_t at = 0; at + 8 <= payload.size();)
  {
    const size_t length = payload[at + 4] | payload[at + 5] << 8 | payload[at + 6] << 16 |
                          static_cast<size_t>(payload[at + 7]) << 24;
    if (at + 8 + length > payload.size()) break;
    sections.emplace_back(std::string(payload.begin() + at, payload.begin() + at + 4),
                          std::vector<uint8_t>(payload.begin() + at, payload.begin() + at + 8 + length));
    at += 8 + length;
  }
  return sections;
}

static void the_theme_size_and_cc_sections_load_together_in_any_order_and_with_any_missing(const Json& documents)
{
  const Json& demo = Case(documents, "demo");
  SavedState saved = Sample(demo["patch"]);
  saved.runtime.clear();  // Sample's stand-in runtime isn't one PrepareRestore takes
  saved.theme = R"({"mode":"light","dark":"dark","light":"light"})";
  saved.editorWidth = 900;
  saved.editorHeight = 640;
  saved.ccBindings = {{kParamMute1, 0, 20}, {kParamPace, 15, 74}};
  const auto whole = [&saved](const SavedState& s) {
    return s.theme == saved.theme && s.editorWidth == 900 && s.editorHeight == 640 &&
           s.ccBindings == saved.ccBindings;
  };
  const std::vector<uint8_t> chunk = EncodeStateChunk(saved);
  SavedState back;
  std::string error;
  Check(Decodes(chunk, back, error) && whole(back) && Same(saved, back),
        "sections: the theme, the editor size and the CC bindings come back from one chunk");

  // the three first, in the reverse of the order this build writes them
  const std::vector<uint8_t> reordered = Crafted(chunk, [](std::vector<uint8_t>& payload) {
    const auto sections = Sections(payload);
    std::vector<uint8_t> next;
    for (const char* tag : {"CCBD", "WSIZ", "THEM"})
      for (const auto& [name, bytes] : sections)
        if (name == tag) next.insert(next.end(), bytes.begin(), bytes.end());
    for (const auto& [name, bytes] : sections)
      if (name != "CCBD" && name != "WSIZ" && name != "THEM") next.insert(next.end(), bytes.begin(), bytes.end());
    payload = next;
  });
  back = SavedState();
  Check(reordered != chunk && Decodes(reordered, back, error) && whole(back) && Same(saved, back),
        "sections: they load the same written first and in another order");

  // each one missing: the other two still come back
  for (const std::string missing : {"THEM", "WSIZ", "CCBD"})
  {
    const std::vector<uint8_t> without = Crafted(chunk, [&missing](std::vector<uint8_t>& payload) {
      std::vector<uint8_t> next;
      for (const auto& [name, bytes] : Sections(payload))
        if (name != missing) next.insert(next.end(), bytes.begin(), bytes.end());
      payload = next;
    });
    back = SavedState();
    const bool loaded = Decodes(without, back, error) && Same(saved, back);
    const bool theme = back.theme == saved.theme;
    const bool size = back.editorWidth == 900 && back.editorHeight == 640;
    const bool bindings = back.ccBindings == saved.ccBindings;
    Check(loaded && theme == (missing != "THEM") && size == (missing != "WSIZ") && bindings == (missing != "CCBD") &&
            (missing != "THEM" || back.theme.empty()) && (missing != "WSIZ" || back.editorWidth == 0) &&
            (missing != "CCBD" || back.ccBindings.empty()),
          ("sections: a chunk without " + missing + " loads the other two and none of it").c_str());
  }

  // an open editor's instance restoring all three: the bindings and the
  // theme are both adopted and both pushed, beside the patch and controls
  EditorBridge open;
  CcBindings bindings;
  open.AttachCcBindings(&bindings);
  bindings.Bind(kParamSolo, 3, 7);  // replaced by the restore's
  Hello(open);
  PreparedRestore prepared;
  std::vector<std::string> out;
  const bool restored = Restored(saved, prepared) && open.Restore(prepared, out);
  std::vector<std::string> types;
  for (const std::string& message : out) types.push_back(Json::parse(message, nullptr, false).value("type", ""));
  const auto pushed = [&types](const char* type) { return std::count(types.begin(), types.end(), type) == 1; };
  Check(restored && pushed("patch") && pushed("controls") && pushed("ccBindings") && pushed("theme") &&
          bindings.List() == saved.ccBindings && open.Theme() == saved.theme,
        "sections: a restore with the editor open adopts the bindings and the theme and pushes each once");
  const SavedState again = open.Save();
  Check(again.theme == saved.theme && again.ccBindings == saved.ccBindings,
        "sections: the next save holds the restored theme and bindings");
}

int main()
{
  const Json documents = Documents();
  Check(documents.is_object() && Case(documents, "demo").is_object(),
        "fixture read (native-engine-patches-v1.json)");
  if (midiseq_abi_version() != MIDISEQ_ABI_VERSION)
  {
    std::printf("FAIL linked engine ABI %u, header %u\n", midiseq_abi_version(), MIDISEQ_ABI_VERSION);
    return 1;
  }
  a_saved_state_comes_back_with_every_section_intact(documents);
  a_voice_outputs_link_survives_a_save_and_a_malformed_one_is_refused(documents);
  voice_ports_survive_a_save_by_name_and_a_malformed_section_is_refused(documents);
  a_saved_audition_midi_section_loads_and_is_dropped_on_the_next_save(documents);
  a_chunk_from_the_422_stub_restores_as_nothing_saved();
  a_corrupted_byte_anywhere_is_refused_by_the_checksum(documents);
  a_truncated_chunk_is_refused_at_every_length(documents);
  an_oversized_or_future_chunk_is_refused_before_it_is_read(documents);
  a_crafted_chunk_with_a_valid_checksum_is_still_checked(documents);
  a_randomly_crafted_chunk_never_decodes_past_its_bytes(documents);
  a_corrupt_document_or_runtime_fails_the_restore_without_a_handle(documents);
  every_older_file_version_restores_through_the_browsers_migrations();
  a_project_restores_and_plays_with_the_editor_never_opened(documents);
  an_open_editor_adopts_a_restore_at_the_next_revision(documents);
  an_editor_patch_with_a_valid_engine_message_but_an_invalid_document_is_refused(documents);
  a_chunk_saved_by_this_build_restores_in_a_build_with_its_version_bumped(documents);
  the_parameter_ids_names_and_ranges_never_change_under_a_saved_session();
  saved_parameter_values_win_over_the_controls_section(documents);
  a_session_saved_before_a_parameter_existed_keeps_its_control_value(documents);
  a_parameter_id_from_a_newer_build_is_skipped_not_misread(documents);
  a_saved_session_reloads_every_parameter_where_the_editor_left_it(documents);
  each_instances_theme_comes_back_with_it_and_a_chunk_without_one_loads(documents);
  the_editor_size_comes_back_and_a_malformed_one_is_refused(documents);
  cc_bindings_survive_a_save_and_a_build_without_them_skips_the_section(documents);
  host_automation_of_a_patch_setting_edits_the_patch_and_is_never_sent_back(documents);
  the_theme_size_and_cc_sections_load_together_in_any_order_and_with_any_missing(documents);
  std::printf("%s: %d failure(s)\n", gFailures ? "FAILED" : "PASSED", gFailures);
  return gFailures ? 1 : 0;
}
