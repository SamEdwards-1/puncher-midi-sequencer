// The saved-state chunk (#429); the format and invariants are in StateChunk.h.
//
// Sections: === Bytes === · === Encode === · === Decode === · === Prepare ===
#include "StateChunk.h"

#include <cmath>
#include <cstring>

namespace puncher {

namespace {

// === Bytes ==================================================================

constexpr uint8_t kMagic[4] = {'P', 'N', 'C', 'H'};
constexpr uint32_t kStubVersion = 1;  // #422's chunk: header only, no payload

constexpr uint32_t Tag(char a, char b, char c, char d)
{
  return static_cast<uint32_t>(static_cast<uint8_t>(a)) |
         static_cast<uint32_t>(static_cast<uint8_t>(b)) << 8 |
         static_cast<uint32_t>(static_cast<uint8_t>(c)) << 16 |
         static_cast<uint32_t>(static_cast<uint8_t>(d)) << 24;
}
constexpr uint32_t kHead = Tag('H', 'E', 'A', 'D');
constexpr uint32_t kDoc = Tag('D', 'O', 'C', ' ');
constexpr uint32_t kCtrl = Tag('C', 'T', 'R', 'L');
constexpr uint32_t kParm = Tag('P', 'A', 'R', 'M');
constexpr uint32_t kRunt = Tag('R', 'U', 'N', 'T');
constexpr uint32_t kVout = Tag('V', 'O', 'U', 'T');  // #464
constexpr size_t kVoutBytes = 8;
constexpr uint32_t kVprt = Tag('V', 'P', 'R', 'T');  // #516
constexpr uint32_t kThem = Tag('T', 'H', 'E', 'M');  // #569
constexpr uint32_t kWsiz = Tag('W', 'S', 'I', 'Z');  // #454
constexpr uint32_t kCcbd = Tag('C', 'C', 'B', 'D');  // #570
constexpr size_t kHeadBytes = 12;
constexpr size_t kCtrlBytes = 16;
constexpr size_t kMaxParameters = 4096;  // far past #430's few dozen

void PutU32(std::vector<uint8_t>& out, uint32_t v)
{
  for (int i = 0; i < 4; i++) out.push_back(static_cast<uint8_t>(v >> (8 * i)));
}

void PutF64(std::vector<uint8_t>& out, double v)
{
  uint64_t bits = 0;
  std::memcpy(&bits, &v, sizeof bits);
  for (int i = 0; i < 8; i++) out.push_back(static_cast<uint8_t>(bits >> (8 * i)));
}

uint32_t GetU32(const uint8_t* p)
{
  return static_cast<uint32_t>(p[0]) | static_cast<uint32_t>(p[1]) << 8 |
         static_cast<uint32_t>(p[2]) << 16 | static_cast<uint32_t>(p[3]) << 24;
}

double GetF64(const uint8_t* p)
{
  uint64_t bits = 0;
  for (int i = 0; i < 8; i++) bits |= static_cast<uint64_t>(p[i]) << (8 * i);
  double v = 0.;
  std::memcpy(&v, &bits, sizeof v);
  return v;
}

void PutSection(std::vector<uint8_t>& out, uint32_t tag, const uint8_t* data, size_t size)
{
  PutU32(out, tag);
  PutU32(out, static_cast<uint32_t>(size));
  out.insert(out.end(), data, data + size);
}

}  // namespace

uint32_t Crc32(const uint8_t* data, size_t size)
{
  uint32_t table[256];
  for (uint32_t i = 0; i < 256; i++)
  {
    uint32_t c = i;
    for (int k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320u ^ (c >> 1) : c >> 1;
    table[i] = c;
  }
  uint32_t crc = 0xFFFFFFFFu;
  for (size_t i = 0; i < size; i++) crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >> 8);
  return crc ^ 0xFFFFFFFFu;
}

// === Encode =================================================================

std::vector<uint8_t> EncodeStateChunk(const SavedState& state)
{
  std::vector<uint8_t> payload;
  payload.reserve(state.document.size() + state.runtime.size() + 128);

  std::vector<uint8_t> head;
  PutU32(head, state.document.empty() ? 0 : state.patchVersion);
  PutU32(head, state.seed);
  PutU32(head, 0);
  PutSection(payload, kHead, head.data(), head.size());

  if (!state.document.empty())
    PutSection(payload, kDoc, reinterpret_cast<const uint8_t*>(state.document.data()),
               state.document.size());

  const BridgeControls& c = state.controls;
  std::vector<uint8_t> ctrl = {
    static_cast<uint8_t>(c.hold), static_cast<uint8_t>(c.sync),
    static_cast<uint8_t>(c.flip), static_cast<uint8_t>(c.transpose),
    static_cast<uint8_t>(static_cast<int8_t>(c.solo)), c.mutedMask,
    static_cast<uint8_t>(c.selectedVoice), static_cast<uint8_t>(c.sendModulationCCs),
  };
  PutF64(ctrl, c.accentAmount);
  PutSection(payload, kCtrl, ctrl.data(), ctrl.size());

  std::vector<uint8_t> parm;
  PutU32(parm, static_cast<uint32_t>(state.parameters.size()));
  for (const auto& [id, value] : state.parameters)
  {
    PutU32(parm, id);
    PutF64(parm, value);
  }
  PutSection(payload, kParm, parm.data(), parm.size());

  if (!state.runtime.empty())
    PutSection(payload, kRunt, state.runtime.data(), state.runtime.size());

  if (state.voiceOutput)
  {
    std::vector<uint8_t> vout = {1, state.outputVoice, 0, 0};
    PutU32(vout, state.outputMain);
    PutSection(payload, kVout, vout.data(), vout.size());
  }

  bool anyPort = false;
  for (const std::string& name : state.voicePorts) anyPort = anyPort || !name.empty();
  if (anyPort)
  {
    std::vector<uint8_t> vprt;
    for (const std::string& name : state.voicePorts)
    {
      vprt.push_back(static_cast<uint8_t>(name.size()));
      vprt.push_back(static_cast<uint8_t>(name.size() >> 8));
      vprt.insert(vprt.end(), name.begin(), name.end());
    }
    PutSection(payload, kVprt, vprt.data(), vprt.size());
  }

  if (!state.theme.empty())
    PutSection(payload, kThem, reinterpret_cast<const uint8_t*>(state.theme.data()),
               state.theme.size());

  if (state.editorWidth != 0 && state.editorHeight != 0)
  {
    const uint8_t wsiz[4] = {
      static_cast<uint8_t>(state.editorWidth), static_cast<uint8_t>(state.editorWidth >> 8),
      static_cast<uint8_t>(state.editorHeight), static_cast<uint8_t>(state.editorHeight >> 8),
    };
    PutSection(payload, kWsiz, wsiz, sizeof wsiz);
  }

  if (!state.ccBindings.empty())
  {
    std::vector<uint8_t> ccbd;
    PutU32(ccbd, static_cast<uint32_t>(state.ccBindings.size()));
    for (const CcBinding& b : state.ccBindings)
    {
      PutU32(ccbd, b.param);
      ccbd.insert(ccbd.end(), {b.channel, b.cc, 0, 0});
    }
    PutSection(payload, kCcbd, ccbd.data(), ccbd.size());
  }

  std::vector<uint8_t> out(kMagic, kMagic + 4);
  PutU32(out, kStateChunkVersion);
  PutU32(out, static_cast<uint32_t>(payload.size()));
  PutU32(out, Crc32(payload.data(), payload.size()));
  out.insert(out.end(), payload.begin(), payload.end());
  return out;
}

// === Decode =================================================================

namespace {

bool ReadControls(const uint8_t* p, BridgeControls& c, std::string& error)
{
  for (int i : {0, 1, 2, 3, 7})
    if (p[i] > 1) { error = "a control switch is not 0 or 1"; return false; }
  const int solo = static_cast<int8_t>(p[4]);
  const double accent = GetF64(p + 8);
  if (solo < -1 || solo >= static_cast<int>(kVoiceCount) || p[5] >= (1u << kVoiceCount) ||
      p[6] >= kVoiceCount || !std::isfinite(accent) || accent < 0. || accent > kMaxAccentAmount)
  {
    error = "a control is out of range";
    return false;
  }
  c.hold = p[0] == 1;
  c.sync = p[1] == 1;
  c.flip = p[2] == 1;
  c.transpose = p[3] == 1;
  c.solo = solo;
  c.mutedMask = p[5];
  c.selectedVoice = p[6];
  c.sendModulationCCs = p[7] == 1;
  c.accentAmount = accent;
  return true;
}

}  // namespace

bool DecodeStateChunk(const uint8_t* data, size_t size, SavedState& out, size_t& consumed,
                      std::string& error, uint32_t newestVersion)
{
  out = SavedState{};
  if (!data || size < 12)
  {
    error = "the state is truncated (no chunk header)";
    return false;
  }
  if (std::memcmp(data, kMagic, 4) != 0)
  {
    error = "not a Puncher state chunk";
    return false;
  }
  const uint32_t version = GetU32(data + 4);
  const uint32_t payloadSize = GetU32(data + 8);
  if (version > newestVersion)
  {
    error = "saved by a newer Puncher (state version " + std::to_string(version) + ")";
    return false;
  }
  if (version == 0 || (version == kStubVersion && payloadSize != 0))
  {
    error = "an unknown state version " + std::to_string(version);
    return false;
  }
  if (version == kStubVersion)
  {
    consumed = 12;  // the #422 stub: nothing was saved
    return true;
  }
  if (payloadSize > kMaxPayloadBytes)
  {
    error = "the state is over the size bound";
    return false;
  }
  if (size < kChunkHeaderBytes || size - kChunkHeaderBytes < payloadSize)
  {
    error = "the state is truncated";
    return false;
  }
  const uint8_t* payload = data + kChunkHeaderBytes;
  if (Crc32(payload, payloadSize) != GetU32(data + 12))
  {
    error = "the state is corrupt (checksum mismatch)";
    return false;
  }

  bool seen[8] = {};
  bool seenTheme = false;  // #569, read apart from the table below
  bool seenSize = false;   // #454, likewise
  size_t at = 0;
  while (at < payloadSize)
  {
    if (payloadSize - at < 8)
    {
      error = "a state section header is cut short";
      return false;
    }
    const uint32_t tag = GetU32(payload + at);
    const size_t length = GetU32(payload + at + 4);
    at += 8;
    if (length > payloadSize - at)
    {
      error = "a state section runs past the chunk";
      return false;
    }
    const uint8_t* p = payload + at;
    at += length;
    if (tag == kThem)
    {
      if (seenTheme || length == 0 || length > kMaxThemeBytes)
      {
        error = seenTheme ? "a state section appears twice" : "the theme section is empty or over its bound";
        return false;
      }
      seenTheme = true;
      out.theme.assign(reinterpret_cast<const char*>(p), length);
      continue;
    }
    if (tag == kWsiz)
    {
      const uint16_t w = length == 4 ? static_cast<uint16_t>(p[0] | p[1] << 8) : 0;
      const uint16_t h = length == 4 ? static_cast<uint16_t>(p[2] | p[3] << 8) : 0;
      if (seenSize || w == 0 || h == 0 || w > kMaxEditorSide || h > kMaxEditorSide)
      {
        error = seenSize ? "a state section appears twice" : "the editor size section is malformed";
        return false;
      }
      seenSize = true;
      out.editorWidth = w;
      out.editorHeight = h;
      continue;
    }
    const uint32_t known[8] = {kHead, kDoc, kCtrl, kParm, kRunt, kVout, kVprt, kCcbd};
    int index = -1;
    for (int i = 0; i < 8; i++)
      if (tag == known[i]) index = i;
    if (index < 0) continue;  // a later minor addition: skipped
    if (seen[index])
    {
      error = "a state section appears twice";
      return false;
    }
    seen[index] = true;
    if (tag == kHead)
    {
      if (length != kHeadBytes) { error = "the state header section has the wrong size"; return false; }
      out.patchVersion = GetU32(p);
      out.seed = GetU32(p + 4);
    }
    else if (tag == kDoc)
    {
      if (length == 0 || length > kMaxDocumentBytes)
      {
        error = "the saved patch is empty or over 16 MiB";
        return false;
      }
      out.document.assign(reinterpret_cast<const char*>(p), length);
    }
    else if (tag == kCtrl)
    {
      if (length != kCtrlBytes) { error = "the controls section has the wrong size"; return false; }
      if (!ReadControls(p, out.controls, error)) return false;
    }
    else if (tag == kParm)
    {
      const uint32_t count = length >= 4 ? GetU32(p) : 0;
      if (length < 4 || count > kMaxParameters || length != 4 + size_t{count} * 12)
      {
        error = "the parameters section is malformed";
        return false;
      }
      for (uint32_t i = 0; i < count; i++)
      {
        const double value = GetF64(p + 8 + 12 * i);
        if (!std::isfinite(value)) { error = "a parameter value is not finite"; return false; }
        out.parameters.emplace_back(GetU32(p + 4 + 12 * i), value);
      }
    }
    else if (tag == kVout)
    {
      const uint32_t main = length == kVoutBytes ? GetU32(p + 4) : 0;
      if (length != kVoutBytes || p[0] > 1 || p[1] > 3 || main > kMaxInstanceNumber)
      {
        error = "the voice output section is malformed";
        return false;
      }
      out.voiceOutput = p[0] == 1;
      out.outputVoice = p[1];
      out.outputMain = main;
    }
    else if (tag == kVprt)
    {
      size_t read = 0;
      for (std::string& name : out.voicePorts)
      {
        const size_t bytes = length - read >= 2 ? p[read] | size_t{p[read + 1]} << 8 : kMaxPortNameBytes + 1;
        if (bytes > kMaxPortNameBytes || length - read - 2 < bytes)
        {
          error = "the voice ports section is malformed";
          return false;
        }
        name.assign(reinterpret_cast<const char*>(p + read + 2), bytes);
        read += 2 + bytes;
      }
      if (read != length)
      {
        error = "the voice ports section is malformed";
        return false;
      }
    }
    else if (tag == kCcbd)
    {
      const uint32_t count = length >= 4 ? GetU32(p) : 0;
      if (length < 4 || count > kMaxCcBindings || length != 4 + size_t{count} * 8)
      {
        error = "the CC bindings section is malformed";
        return false;
      }
      for (uint32_t i = 0; i < count; i++)
      {
        const uint8_t* b = p + 4 + 8 * i;
        if (b[4] > 15 || b[5] > 127)
        {
          error = "a CC binding is out of range";
          return false;
        }
        const uint32_t param = GetU32(b);
        if (param < kHostParamCount) out.ccBindings.push_back({param, b[4], b[5]});  // else a newer build's
      }
    }
    else  // kRunt
    {
      if (length == 0 || length > kMaxRuntimeBytes)
      {
        error = "the runtime section is empty or over its bound";
        return false;
      }
      out.runtime.assign(p, p + length);
    }
  }
  if (!seen[0] || !seen[2] || !seen[3])
  {
    error = "a required state section is missing";
    return false;
  }
  if (out.document.empty() != (out.patchVersion == 0))
  {
    error = "the state header's patch version doesn't match its patch";
    return false;
  }
  if (out.patchVersion > MIDISEQ_FILE_VERSION)
  {
    error = "the patch was saved by a newer version (file version " +
            std::to_string(out.patchVersion) + ")";
    return false;
  }
  consumed = kChunkHeaderBytes + payloadSize;
  return true;
}

// === Prepare ================================================================

std::string DocumentText(const Json& patch)
{
  Json file = Json::object();
  file["format"] = "midiseq";
  file["version"] = MIDISEQ_FILE_VERSION;
  file["patch"] = patch;
  // UTF-8 out (not \u-escaped: a third of the size for non-ASCII names);
  // `replace` is nlohmann's non-throwing handler for invalid UTF-8
  return file.dump(-1, ' ', false, Json::error_handler_t::replace);
}

bool PrepareDocument(const std::string& document, MidiseqPatch*& patch, Json& canonical,
                     uint32_t& savedVersion, std::string& error)
{
  patch = nullptr;
  MidiseqDocument* prepared = nullptr;
  MidiseqError detail{};
  const MidiseqResult result = midiseq_document_prepare(
    reinterpret_cast<const uint8_t*>(document.data()), document.size(), &prepared, &detail);
  if (result != MIDISEQ_OK)
  {
    error = detail.message_len ? std::string(detail.message, detail.message_len)
                               : "result " + std::to_string(result);
    if (result == MIDISEQ_ERR_VERSION) error = "saved by a newer version: " + error;
    return false;
  }
  const uint8_t* json = nullptr;
  size_t length = 0;
  midiseq_document_patch_json(prepared, &json, &length);
  // Rust wrote it: well-formed, and no deeper than the document it came from
  canonical = Json::parse(reinterpret_cast<const char*>(json),
                          reinterpret_cast<const char*>(json) + length, nullptr, false);
  savedVersion = midiseq_document_saved_version(prepared);
  const bool taken = midiseq_document_take_patch(prepared, &patch) == MIDISEQ_OK;
  midiseq_document_destroy(prepared);
  if (!taken || canonical.is_discarded())
  {
    midiseq_patch_destroy(patch);
    patch = nullptr;
    error = "the prepared patch could not be read back";
    return false;
  }
  return true;
}

PreparedRestore::~PreparedRestore()
{
  midiseq_patch_destroy(patch);
  midiseq_snapshot_destroy(snapshot);
}

bool PrepareRestore(const SavedState& state, PreparedRestore& out, std::string& error)
{
  out.seed = state.seed;
  out.controls = state.controls;
  // CTRL accepts an accent of 0 (#429); the Accent parameter's floor is 1,
  // the browser's. Lifted, so the host, the editor and the engine agree.
  const int accentFloor = kHostParams[kParamAccent].minValue;
  if (out.controls.accentAmount < accentFloor) out.controls.accentAmount = accentFloor;
  // Host parameters (#430): PARM wins over CTRL for the controls a parameter
  // mirrors, so what the host last automated comes back. An id this build
  // doesn't know (saved by a newer Puncher) is ignored; one the chunk lacks
  // (saved before that parameter existed) keeps its CTRL value, or the
  // default. Values are clamped to the parameter's range.
  // The patch settings (#570, IDs from kLiveParamCount) are the document's.
  for (const auto& [id, value] : state.parameters)
    if (id < kLiveParamCount)
      SetControlPlain(out.controls, id,
                      static_cast<int>(std::lround(value < -1e6 ? -1e6 : value > 1e6 ? 1e6 : value)));
  if (!state.document.empty())
  {
    Json canonical;
    if (!PrepareDocument(state.document, out.patch, canonical, out.savedVersion, error))
      return false;
    out.hasDocument = true;
    out.document = std::move(canonical);
    if (out.savedVersion == MIDISEQ_FILE_VERSION)
    {
      // A current document is kept as the editor sent it (key order and
      // all), so a save and reopen hands the editor back the same JSON.
      // It just passed the full file checks, so its depth is bounded too.
      Json original;
      const char* code = nullptr;
      if (EditorBridge::ParseBounded(state.document, original, code) && original.is_object() &&
          original.contains("patch"))
        out.document = std::move(original["patch"]);
    }
  }
  if (!state.runtime.empty())
  {
    MidiseqError detail{};
    if (midiseq_snapshot_prepare(state.runtime.data(), state.runtime.size(), &out.snapshot,
                                 &detail) != MIDISEQ_OK)
    {
      midiseq_patch_destroy(out.patch);
      out.patch = nullptr;
      error = "the saved runtime is invalid: " + std::string(detail.message, detail.message_len);
      return false;
    }
    out.runtime = state.runtime;
  }
  out.voiceOutput = state.voiceOutput;
  out.outputMain = state.outputMain;
  out.outputVoice = state.outputVoice;
  out.voicePorts = state.voicePorts;
  out.theme = state.theme;
  out.editorWidth = state.editorWidth;
  out.editorHeight = state.editorHeight;
  out.ccBindings = state.ccBindings;
  return true;
}

}  // namespace puncher
