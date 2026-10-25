// The native end of the editor bridge (#426); EditorBridge.h has the
// contract, app/src/plugin/nativeBridge.ts the message list.
//
// Sections: === Parsing === · === Session and dispatch === · === Patches ===
// === Replies ===
#include "EditorBridge.h"
#include "StateChunk.h"

#include <cmath>
#include <cstring>
#include <random>

namespace puncher {

namespace {

constexpr uint64_t kMaxSafeInteger = 9007199254740991ull;  // 2^53 - 1, JS's limit
constexpr uint32_t kEventCapacity = 1024;  // engine reservation; #427 sizes it per block

const char* const kCapabilities[] = {
  "patch", "actions", "listening", "panic", "transportSnapshots", "diagnostics",
};

bool IsCount(const Json& v)  // a non-negative integer JS can hold exactly
{
  if (v.is_number_unsigned()) return v.get<uint64_t>() <= kMaxSafeInteger;
  if (v.is_number_integer()) return v.get<int64_t>() >= 0;
  return false;
}

uint64_t Count(const Json& v)
{
  return v.is_number_unsigned() ? v.get<uint64_t>() : static_cast<uint64_t>(v.get<int64_t>());
}

bool IsIndex(const Json& v, uint64_t below) { return IsCount(v) && Count(v) < below; }

bool IsFiniteNumber(const Json& v)
{
  return v.is_number() && std::isfinite(v.get<double>());
}

// Every number in `v` finite. Parsed text can't hold a non-finite number (an
// overflowing literal such as 1e999 fails ParseBounded), but Receive takes
// a Json value and must not rely on where it came from.
bool AllFinite(const Json& v)
{
  if (v.is_number_float()) return std::isfinite(v.get<double>());
  if (v.is_structured())
    for (const auto& child : v)
      if (!AllFinite(child)) return false;
  return true;
}

// Strict RFC 4648 base64 (padding required, no whitespace).
bool DecodeBase64(const std::string& in, std::vector<uint8_t>& out)
{
  if (in.size() % 4 != 0) return false;
  auto value = [](char c) -> int {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
  };
  out.clear();
  out.reserve(in.size() / 4 * 3);
  for (size_t i = 0; i < in.size(); i += 4)
  {
    int v[4];
    int pad = 0;
    for (int k = 0; k < 4; k++)
    {
      const char c = in[i + k];
      if (c == '=' && i + 4 == in.size() && k >= 2)
      {
        v[k] = 0;
        pad++;
      }
      else
      {
        if (pad) return false;  // data after padding
        v[k] = value(c);
        if (v[k] < 0) return false;
      }
    }
    const uint32_t n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    out.push_back(static_cast<uint8_t>(n >> 16));
    if (pad < 2) out.push_back(static_cast<uint8_t>(n >> 8));
    if (pad < 1) out.push_back(static_cast<uint8_t>(n));
  }
  return true;
}

// The patch document's outline, checked first and cheaply so the error
// names the outline; the full check (every field, as the browser opens a
// file) follows in HandlePatch through PrepareDocument (#429).
bool PatchShapeOk(const Json& patch, std::string& why)
{
  if (!patch.is_object()) { why = "patch is not an object"; return false; }
  const auto voices = patch.find("voices");
  if (voices == patch.end() || !voices->is_array() || voices->size() != kVoiceCount)
  { why = "patch.voices must be 4 voices"; return false; }
  for (const auto& v : *voices)
    if (!v.is_object()) { why = "patch.voices holds a non-object"; return false; }
  const auto steps = patch.find("steps");
  if (steps == patch.end() || !steps->is_array() || steps->empty() || steps->size() > kMaxSteps)
  { why = "patch.steps must be 1 to 64 steps"; return false; }
  for (const auto& s : *steps)
    if (!s.is_object()) { why = "patch.steps holds a non-object"; return false; }
  const auto name = patch.find("name");
  // required: the editor's withPatchName reads it, on every ready and resync
  if (name == patch.end() || !name->is_string()) { why = "patch.name is not a string"; return false; }
  const auto tempo = patch.find("tempo");
  if (tempo == patch.end() || !IsFiniteNumber(*tempo)) { why = "patch.tempo is not a number"; return false; }
  if (!AllFinite(patch)) { why = "patch holds a non-finite number"; return false; }
  return true;
}

std::string NewSessionToken(uint64_t sessions)
{
  // 128 random bits (std::random_device is the OS CSPRNG on MSVC) plus a
  // counter, so even a broken random source never repeats a session.
  std::random_device random;
  char buf[64];
  snprintf(buf, sizeof(buf), "%08x%08x%08x%08x-%llu", random(), random(), random(), random(),
           static_cast<unsigned long long>(sessions));
  return buf;
}

}  // namespace

// === Parsing ================================================================

int EditorBridge::Depth(std::string_view text, int limit)
{
  int depth = 0, deepest = 0;
  bool inString = false, escaped = false;
  for (const char c : text)
  {
    if (inString)
    {
      if (escaped) escaped = false;
      else if (c == '\\') escaped = true;
      else if (c == '"') inString = false;
      continue;
    }
    if (c == '"') inString = true;
    else if (c == '[' || c == '{')
    {
      if (++depth > deepest) deepest = depth;
      if (deepest > limit) return limit + 1;
    }
    else if (c == ']' || c == '}') depth--;
  }
  return deepest;
}

bool EditorBridge::ParseBounded(std::string_view text, Json& out, const char*& errorCode)
{
  if (text.size() > kMaxMessageBytes)
  {
    errorCode = "limit";
    return false;
  }
  if (Depth(text, kMaxJsonDepth) > kMaxJsonDepth)
  {
    errorCode = "limit";
    return false;
  }
  // non-throwing parse; invalid UTF-8 is a parse error here too
  Json parsed = Json::parse(text.begin(), text.end(), nullptr, false);
  if (parsed.is_discarded())
  {
    errorCode = "malformed";
    return false;
  }
  out = std::move(parsed);
  return true;
}

// === Session and dispatch ===================================================

EditorBridge::EditorBridge()
{
  mAbiMatches = midiseq_abi_version() == MIDISEQ_ABI_VERSION;
}

EditorBridge::~EditorBridge()
{
  midiseq_engine_destroy(mEngine);
}

void EditorBridge::Disconnect()
{
  mConnected = false;
  mSession.clear();
}

bool EditorBridge::TakePanic()
{
  const bool pending = mPanicPending;
  mPanicPending = false;
  return pending;
}

void EditorBridge::Hello(const Json& body, std::vector<std::string>& out)
{
  mCounters.hellos++;
  const auto protocol = body.find("protocol");
  const bool speaks = protocol != body.end() && IsCount(*protocol) &&
                      Count(*protocol) == static_cast<uint64_t>(kBridgeProtocol);
  // A new hello always ends the previous session: it is a new page (an
  // editor reopened or reloaded), and the old page's messages are stale.
  mSessions++;
  mLastRequestId = 0;
  mResyncedAt = -1;
  mConnected = speaks;
  mSession = speaks ? NewSessionToken(mSessions) : std::string();

  Json ready = Json::object();
  ready["type"] = "ready";
  ready["protocol"] = kBridgeProtocol;
  ready["session"] = mSession;
  Json caps = Json::array();
  if (speaks)
    for (const char* c : kCapabilities) caps.push_back(c);
  ready["capabilities"] = std::move(caps);
  ready["revision"] = mRevision;
  ready["epoch"] = mEpoch;
  ready["patch"] = mPatch;  // null for a fresh instance
  ready["controls"] = ControlsJson();
  out.push_back(Dump(ready));
}

void EditorBridge::Receive(const Json& body, std::vector<std::string>& out)
{
  const Json null;
  if (!body.is_object())
  {
    Reject(null, "malformed", "A message must be an object", out);
    return;
  }
  const auto typeIt = body.find("type");
  if (typeIt == body.end() || !typeIt->is_string())
  {
    Reject(null, "malformed", "A message needs a type", out);
    return;
  }
  const std::string& type = typeIt->get_ref<const std::string&>();
  if (type == "hello")
  {
    Hello(body, out);
    return;
  }

  const auto requestIt = body.find("requestId");
  const Json requestId = requestIt != body.end() && IsCount(*requestIt) ? *requestIt : null;
  const auto sessionIt = body.find("session");
  if (!mConnected || sessionIt == body.end() || !sessionIt->is_string() ||
      sessionIt->get_ref<const std::string&>() != mSession)
  {
    Reject(requestId, "session", "Not this editor's session", out);
    return;
  }
  if (requestId.is_null() || Count(requestId) == 0)
  {
    Reject(null, "malformed", "requestId must be a positive integer", out);
    return;
  }
  if (Count(requestId) <= mLastRequestId)
  {
    Reject(requestId, "order", "requestId is not above the last one", out);
    return;
  }
  mLastRequestId = Count(requestId);

  auto field = [&](const char* key) -> const Json* {
    const auto it = body.find(key);
    return it == body.end() ? nullptr : &*it;
  };

  if (type == "patch")
  {
    HandlePatch(body, requestId, out);
  }
  else if (type == "resync")
  {
    if (mPatch.is_null())
    {
      out.push_back(Ack(requestId));
    }
    else
    {
      mResyncedAt = static_cast<int64_t>(mRevision);
      mCounters.resyncs++;
      out.push_back(PatchMessage());
    }
    mCounters.accepted++;
  }
  else if (type == "actions")
  {
    const Json* actions = field("actions");
    static const char* const kNames[] = {"hold", "sync", "flip", "transpose"};
    uint8_t present = 0, values = 0;
    bool ok = actions && actions->is_object();
    if (ok)
    {
      for (const auto& [key, value] : actions->items())
      {
        int bit = -1;
        for (int i = 0; i < 4; i++)
          if (key == kNames[i]) bit = i;
        if (bit < 0 || !value.is_boolean()) { ok = false; break; }
        present |= static_cast<uint8_t>(1u << bit);
        if (value.get<bool>()) values |= static_cast<uint8_t>(1u << bit);
      }
    }
    if (!ok)
    {
      Reject(requestId, "malformed", "actions must map hold/sync/flip/transpose to booleans", out);
      return;
    }
    bool* flags[] = {&mControls.hold, &mControls.sync, &mControls.flip, &mControls.transpose};
    for (int i = 0; i < 4; i++)
      if (present & (1u << i)) *flags[i] = (values >> i) & 1u;
    ApplyControls(present, values, -1, false);
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "selectedVoice")
  {
    const Json* voice = field("voice");
    if (!voice || !IsIndex(*voice, kVoiceCount))
    {
      Reject(requestId, "malformed", "voice must be 0 to 3", out);
      return;
    }
    mControls.selectedVoice = static_cast<int>(Count(*voice));
    ApplyControls(0, 0, mControls.selectedVoice, false);
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "listening")
  {
    const Json* solo = field("solo");
    const Json* muted = field("muted");
    uint8_t mask = 0;
    bool ok = solo && (solo->is_null() || IsIndex(*solo, kVoiceCount)) && muted &&
              muted->is_array() && muted->size() <= kVoiceCount;
    if (ok)
    {
      for (const auto& v : *muted)
      {
        if (!IsIndex(v, kVoiceCount) || (mask & (1u << Count(v)))) { ok = false; break; }
        mask |= static_cast<uint8_t>(1u << Count(v));
      }
    }
    if (!ok)
    {
      Reject(requestId, "malformed", "solo must be null or 0 to 3; muted distinct voices", out);
      return;
    }
    mControls.solo = solo->is_null() ? -1 : static_cast<int>(Count(*solo));
    mControls.mutedMask = mask;
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "accentAmount")
  {
    const Json* amount = field("amount");
    if (!amount || !IsFiniteNumber(*amount) || amount->get<double>() < 0. ||
        amount->get<double>() > kMaxAccentAmount)
    {
      Reject(requestId, "malformed", "amount must be a number from 0 to 64", out);
      return;
    }
    mControls.accentAmount = amount->get<double>();
    ApplyControls(0, 0, -1, true);
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "sendModulationCCs")
  {
    const Json* send = field("send");
    if (!send || !send->is_boolean())
    {
      Reject(requestId, "malformed", "send must be a boolean", out);
      return;
    }
    mControls.sendModulationCCs = send->get<bool>();
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "panic")
  {
    // in effect from the process thread's next block (PuncherDev)
    mPanicPending = true;
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "transport")
  {
    const Json* command = field("command");
    const Json* from = field("from");
    const bool ok = command && command->is_string() &&
                    (*command == "play" || *command == "pause" || *command == "stop") && from &&
                    (from->is_null() || IsIndex(*from, kMaxSteps));
    if (!ok) Reject(requestId, "malformed", "command must be play/pause/stop; from null or 0 to 63", out);
    else Reject(requestId, "unsupported", "The transport follows the host (#427)", out);
  }
  else if (type == "queueStep")
  {
    const Json* step = field("step");
    const Json* epoch = field("epoch");
    if (!step || !IsIndex(*step, kMaxSteps) || !epoch || !IsCount(*epoch))
      Reject(requestId, "malformed", "step must be 0 to 63 and epoch a count", out);
    else if (Count(*epoch) != mEpoch)
      Reject(requestId, "stale", "Queued in an earlier transport epoch", out);
    else
      Reject(requestId, "unsupported", "Queued steps come with host transport (#427)", out);
  }
  else if (type == "previewStep")
  {
    const Json* step = field("step");
    if (!step || !IsIndex(*step, kMaxSteps))
      Reject(requestId, "malformed", "step must be 0 to 63", out);
    else
      Reject(requestId, "unsupported", "Audition comes with host MIDI routing (#428)", out);
  }
  else if (type == "stopPreview")
  {
    Reject(requestId, "unsupported", "Audition comes with host MIDI routing (#428)", out);
  }
  else
  {
    Reject(requestId, "malformed", "Unknown message type", out);
  }
}

bool EditorBridge::ApplyControls(uint8_t present, uint8_t values, int selectedVoice, bool setAccent)
{
  if (!mEngine) return true;  // applied on create
  MidiseqControls c{};
  c.struct_size = sizeof(MidiseqControls);
  // the ABI's action bits are hold 1, sync 2, flip 4, transpose 8: the same
  // order as kNames above
  c.present = present;
  c.values = values;
  c.selected_voice = selectedVoice < 0 ? MIDISEQ_NONE : static_cast<uint8_t>(selectedVoice);
  c.has_accent = setAccent ? 1 : 0;
  c.accent_amount = mControls.accentAmount;
  return midiseq_engine_set_controls(mEngine, &c) == MIDISEQ_OK;
}

// === Patches ================================================================

void EditorBridge::HandlePatch(const Json& body, const Json& requestId, std::vector<std::string>& out)
{
  const auto base = body.find("baseRevision");
  const auto patch = body.find("patch");
  const auto engine = body.find("engine");
  if (base == body.end() || !IsCount(*base) || patch == body.end() || engine == body.end() ||
      !engine->is_string())
  {
    Reject(requestId, "malformed", "patch needs baseRevision, patch and engine", out);
    return;
  }
  if (Count(*base) != mRevision)
  {
    Reject(requestId, "stale", "Built on revision " + std::to_string(Count(*base)) +
                                 "; native is at " + std::to_string(mRevision), out);
    ResyncOnce(out);
    return;
  }
  std::string why;
  if (!PatchShapeOk(*patch, why))
  {
    Reject(requestId, "malformed", why, out);
    RefusedOnBase(out);
    return;
  }
  std::vector<uint8_t> bytes;
  const std::string& text = engine->get_ref<const std::string&>();
  if (text.size() / 4 * 3 > kMaxEngineBytes)
  {
    Reject(requestId, "limit", "The engine message is over 12 MiB", out);
    RefusedOnBase(out);
    return;
  }
  if (!DecodeBase64(text, bytes))
  {
    Reject(requestId, "malformed", "engine is not base64", out);
    RefusedOnBase(out);
    return;
  }
  if (!mAbiMatches)
  {
    Reject(requestId, "invalid", "The linked engine speaks another ABI version", out);
    RefusedOnBase(out);
    return;
  }
  MidiseqPatch* prepared = nullptr;
  MidiseqError error{};
  const MidiseqResult prepare = midiseq_patch_prepare(bytes.data(), bytes.size(), &prepared, &error);
  if (prepare != MIDISEQ_OK)
  {
    const std::string detail = error.message_len ? std::string(error.message, error.message_len)
                                                 : "result " + std::to_string(prepare);
    Reject(requestId, prepare == MIDISEQ_ERR_LIMIT ? "limit" : "invalid",
           "The engine refused the patch: " + detail, out);
    RefusedOnBase(out);
    return;
  }
  // Full validation, shared with state restore (#429): the document goes
  // through the browser's own file checks (PrepareDocument), and what plays
  // is the engine patch derived from it, not the editor's message. So the
  // document native keeps, saves and hands back is exactly what plays, and
  // a project restores to the same notes with no editor. The editor's
  // message is still checked above (protocol 1 carries it).
  midiseq_patch_destroy(prepared);
  prepared = nullptr;
  {
    Json canonical;
    uint32_t savedVersion = 0;
    std::string reason;
    if (!PrepareDocument(DocumentText(*patch), prepared, canonical, savedVersion, reason))
    {
      Reject(requestId, "invalid", "The patch is not a valid patch: " + reason, out);
      RefusedOnBase(out);
      return;
    }
  }
  if (!mEngine)
  {
    MidiseqEngineConfig config{};
    config.struct_size = sizeof(MidiseqEngineConfig);
    config.abi_version = MIDISEQ_ABI_VERSION;
    config.seed = mSeed;
    config.event_capacity = kEventCapacity;
    config.accent_amount = mControls.accentAmount;
    if (midiseq_engine_create(&config, &prepared, &mEngine) != MIDISEQ_OK)
    {
      midiseq_patch_destroy(prepared);
      Reject(requestId, "invalid", "The engine could not be created", out);
      RefusedOnBase(out);
      return;
    }
    const uint8_t values = (mControls.hold ? 1 : 0) | (mControls.sync ? 2 : 0) |
                           (mControls.flip ? 4 : 0) | (mControls.transpose ? 8 : 0);
    ApplyControls(0x0F, values, mControls.selectedVoice, true);
  }
  else
  {
    // [process]-marked, but the process thread does not hold this engine in
    // #426 (EditorBridge.h); the previous patch comes back for destruction
    if (midiseq_engine_swap_patch(mEngine, &prepared) != MIDISEQ_OK)
    {
      midiseq_patch_destroy(prepared);
      Reject(requestId, "invalid", "The engine could not adopt the patch", out);
      RefusedOnBase(out);
      return;
    }
    midiseq_patch_destroy(prepared);
  }
  mPatch = *patch;
  mRevision++;
  mCounters.accepted++;
  out.push_back(Ack(requestId));
}

void EditorBridge::RefusedOnBase(std::vector<std::string>& out)
{
  // An edit built on the current revision was refused (not stale). The
  // editor built it on what it last adopted, possibly a resync already sent
  // at this revision, and now predicts one past it: it needs another
  // resync, or every later edit is stale with none coming. No storm: the
  // editor builds only one edit on each revision it adopts.
  mResyncedAt = -1;
  ResyncOnce(out);
}

void EditorBridge::ResyncOnce(std::vector<std::string>& out)
{
  // The editor predicted a base past this revision; one resync puts it back.
  // The edits it sent before seeing that resync are stale too, and get only
  // their error: re-sending the same patch for each would be a storm.
  if (mResyncedAt == static_cast<int64_t>(mRevision) || mPatch.is_null()) return;
  mResyncedAt = static_cast<int64_t>(mRevision);
  mCounters.resyncs++;
  out.push_back(PatchMessage());
}

// === Replies ================================================================

std::string EditorBridge::Dump(const Json& value)
{
  // ensure_ascii: every non-ASCII character \u-escaped (EditorBridge.h)
  return value.dump(-1, ' ', true, Json::error_handler_t::replace);
}

void EditorBridge::Reject(const Json& requestId, const char* code, const std::string& message,
                          std::vector<std::string>& out)
{
  mCounters.rejected++;
  out.push_back(Error(requestId, code, message));
}

std::string EditorBridge::Error(const Json& requestId, const char* code, const std::string& message) const
{
  Json e = Json::object();
  e["type"] = "error";
  e["requestId"] = requestId;
  e["code"] = code;
  e["message"] = message;
  e["revision"] = mRevision;
  return Dump(e);
}

std::string EditorBridge::Ack(const Json& requestId) const
{
  Json a = Json::object();
  a["type"] = "ack";
  a["requestId"] = requestId;
  a["revision"] = mRevision;
  a["epoch"] = mEpoch;
  return Dump(a);
}

Json EditorBridge::ControlsJson() const
{
  Json c = Json::object();
  c["actions"] = {{"hold", mControls.hold},
                  {"sync", mControls.sync},
                  {"flip", mControls.flip},
                  {"transpose", mControls.transpose}};
  c["solo"] = mControls.solo < 0 ? Json() : Json(mControls.solo);
  Json muted = Json::array();
  for (int v = 0; v < static_cast<int>(kVoiceCount); v++)
    if (mControls.mutedMask & (1u << v)) muted.push_back(v);
  c["muted"] = std::move(muted);
  return c;
}

std::string EditorBridge::PatchMessage() const
{
  if (mPatch.is_null()) return std::string();
  Json p = Json::object();
  p["type"] = "patch";
  p["revision"] = mRevision;
  p["patch"] = mPatch;
  return Dump(p);
}

std::string EditorBridge::TransportMessage(bool playing, double beat) const
{
  Json t = Json::object();
  t["type"] = "transport";
  t["epoch"] = mEpoch;
  t["playing"] = playing;
  t["paused"] = false;
  t["step"] = nullptr;  // the engine's step arrives with host transport (#427)
  t["beat"] = std::isfinite(beat) ? beat : 0.;
  return Dump(t);
}

std::string EditorBridge::DiagnosticsMessage(
  const std::vector<std::pair<const char*, double>>& values) const
{
  Json d = Json::object();
  d["type"] = "diagnostics";
  Json v = Json::object();
  for (const auto& [key, value] : values) v[key] = std::isfinite(value) ? value : 0.;
  d["values"] = std::move(v);
  return Dump(d);
}

// === Saved state (#429) =====================================================

SavedState EditorBridge::Save() const
{
  SavedState state;
  state.seed = mSeed;
  state.controls = mControls;
  if (!mPatch.is_null())
  {
    state.document = DocumentText(mPatch);
    state.patchVersion = MIDISEQ_FILE_VERSION;
  }
  if (mEngine)
  {
    // The engine is on this side until #427's handoff; with it, the export
    // runs wherever the engine is held between blocks (StateChunk.h).
    MidiseqBytes* bytes = nullptr;
    if (midiseq_engine_snapshot_export(mEngine, &bytes, nullptr) == MIDISEQ_OK)
    {
      const uint8_t* data = nullptr;
      size_t size = 0;
      midiseq_bytes_data(bytes, &data, &size);
      if (size <= kMaxRuntimeBytes) state.runtime.assign(data, data + size);
    }
    midiseq_bytes_destroy(bytes);
  }
  return state;
}

bool EditorBridge::Restore(PreparedRestore& restore, std::vector<std::string>& out)
{
  if (!mAbiMatches) return false;
  if (restore.hasDocument)
  {
    // A fresh engine, not a swap: the restored seed is the one a reset
    // returns to, and nothing of the previous project's runtime survives.
    MidiseqEngineConfig config{};
    config.struct_size = sizeof(MidiseqEngineConfig);
    config.abi_version = MIDISEQ_ABI_VERSION;
    config.seed = restore.seed;
    config.event_capacity = kEventCapacity;
    config.accent_amount = restore.controls.accentAmount;
    MidiseqEngine* engine = nullptr;
    if (midiseq_engine_create(&config, &restore.patch, &engine) != MIDISEQ_OK) return false;
    if (restore.snapshot)
    {
      // A new engine holds no note, so the swap can't be refused; the
      // handle comes back holding the engine's initial state, dropped here.
      midiseq_engine_swap_snapshot(engine, &restore.snapshot);
      midiseq_snapshot_destroy(restore.snapshot);
      restore.snapshot = nullptr;
    }
    midiseq_engine_destroy(mEngine);
    mEngine = engine;
    mSeed = restore.seed;
    mPatch = std::move(restore.document);
    mRevision++;  // the editor's next edit builds on the restored patch
    mResyncedAt = -1;
  }
  mControls = restore.controls;
  const uint8_t values = (mControls.hold ? 1 : 0) | (mControls.sync ? 2 : 0) |
                         (mControls.flip ? 4 : 0) | (mControls.transpose ? 8 : 0);
  ApplyControls(0x0F, values, mControls.selectedVoice, true);
  mCounters.restores++;
  // An open editor adopts it (and clears its undo history): createPluginStore
  if (mConnected && restore.hasDocument) out.push_back(PatchMessage());
  return true;
}

}  // namespace puncher
