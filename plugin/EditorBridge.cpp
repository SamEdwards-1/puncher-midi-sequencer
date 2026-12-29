// The native end of the editor bridge (#426); EditorBridge.h has the
// contract, app/src/plugin/nativeBridge.ts the message list.
//
// Sections: === Parsing === · === Session and dispatch === ·
// === Controls and host parameters (#430) === · === Patches === · === Replies ===
#include "EditorBridge.h"
#include "StateChunk.h"

#include <cctype>
#include <cmath>
#include <cstring>
#include <random>

namespace puncher {

namespace {

constexpr uint64_t kMaxSafeInteger = 9007199254740991ull;  // 2^53 - 1, JS's limit

const char* const kCapabilities[] = {
  "patch", "actions", "listening", "panic", "transportSnapshots", "diagnostics",
  // #428: previewStep/stopPreview through the host's MIDI out, and host
  // MIDI input forwarded as `input` messages (with `recording`, the arm
  // state kept for a take that outlives the editor)
  "audition", "input",
  // #430: the performance controls are host parameters; native pushes the
  // host's automation of them as `controls` messages
  "hostParameters",
  // a step dragged out as a .mid file (`dragMidi`): WebView2 can't drag a
  // file out of the page, so native does (FileDrag.cpp)
  "dragFiles",
  // #464: the instance is a main or a voice output (`voiceOutput`), and
  // native pushes the links as `outputs` (VoiceLinks.h)
  "voiceOutputs",
  // #466: an audition's sound, rendered by the editor and sent a chunk at a
  // time through the shared buffer's slots (`auditionAudio`), plays on the
  // stereo output, and its `previewStep` events still go out as MIDI (#499)
  "auditionAudio",
  // #473: Play and Stop (`transport`) run the sequence on native's own clock
  // while the host is stopped; the host starting takes over
  "ownPlay",
  // #516: each voice can also go to a MIDI port already on the computer
  // (`voicePort`, `refreshVoicePorts`), and native pushes `voicePorts`
  "voicePorts",
  // #569: the instance keeps its own theme (`theme`, `ready.theme`), saved
  // in its state (StateChunk.h 'THEM')
  "instanceTheme",
  // #570: the editor's pointer (`pointer`) spans a drag's host gesture, and
  // a host parameter can follow a CC from the host's track (`bindCC`,
  // `unbindCC`; native pushes `ccBindings`)
  "gestureSpans", "ccBindings",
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

// The saved theme choice (#569) as `ready.theme` and the `theme` push carry
// it: the object, or null for none (or for text that isn't one, which only a
// hand-made chunk could hold: the editor then starts as a new instance).
Json ThemeJson(const std::string& text)
{
  if (text.empty()) return Json();
  Json theme = Json::parse(text, nullptr, false);
  return theme.is_object() ? theme : Json();
}

/**
 * previewStep's `events` (nativeBridge.ts AuditionWireEvent) as engine
 * events: {beat 0..64, type noteOn|noteOff|cc, voice 0..3 (notes; a cc may
 * omit it), channel 1..16, number 0..127 (note or CC), value 0..127
 * (velocity 1..127 for a noteOn, or the CC value), source (cc only:
 * step|modulation|mod, default step)}. At most kMaxAuditionEvents (the caller
 * checks). False with `why` on the first bad event; nothing is kept then.
 */
bool ParseAuditionEvents(const Json* events, std::vector<MidiseqEvent>& out, std::string& why)
{
  if (!events || !events->is_array())
  {
    why = "events must be an array";
    return false;
  }
  out.clear();
  out.reserve(events->size());
  for (const Json& e : *events)
  {
    why = "each event needs beat 0..64, type noteOn/noteOff/cc, voice 0..3, channel 1..16, "
          "number and value 0..127";
    if (!e.is_object()) return false;
    const auto get = [&](const char* key) -> const Json* {
      const auto it = e.find(key);
      return it == e.end() ? nullptr : &*it;
    };
    const Json* beat = get("beat");
    const Json* type = get("type");
    const Json* voice = get("voice");
    const Json* channel = get("channel");
    const Json* number = get("number");
    const Json* value = get("value");
    if (!beat || !IsFiniteNumber(*beat) || beat->get<double>() < 0. ||
        beat->get<double>() > EngineRunner::kMaxAuditionBeats)
      return false;
    if (!type || !type->is_string()) return false;
    const std::string& kind = type->get_ref<const std::string&>();
    const bool cc = kind == "cc";
    if (!cc && kind != "noteOn" && kind != "noteOff") return false;
    if (cc ? (voice && !IsIndex(*voice, kVoiceCount)) : (!voice || !IsIndex(*voice, kVoiceCount)))
      return false;
    if (!channel || !IsCount(*channel) || Count(*channel) < 1 || Count(*channel) > 16) return false;
    if (!number || !IsIndex(*number, 128) || !value || !IsIndex(*value, 128)) return false;
    if (kind == "noteOn" && Count(*value) == 0) return false;
    MidiseqEvent m{};
    m.beat = beat->get<double>();
    m.channel = static_cast<uint8_t>(Count(*channel));
    m.voice = voice ? static_cast<uint8_t>(Count(*voice)) : static_cast<uint8_t>(MIDISEQ_NO_VOICE);
    if (cc)
    {
      const Json* source = get("source");
      if (source && !(source->is_string() &&
                      (*source == "step" || *source == "modulation" || *source == "mod")))
        return false;
      m.kind = MIDISEQ_EVENT_CC;
      m.number = static_cast<uint8_t>(Count(*number));
      m.value = static_cast<double>(Count(*value));
      m.detail = !source || *source == "step"         ? MIDISEQ_CC_SOURCE_STEP
                 : *source == "modulation"            ? MIDISEQ_CC_SOURCE_MODULATION
                                                      : MIDISEQ_CC_SOURCE_MOD_OUT;
    }
    else
    {
      m.kind = kind == "noteOn" ? MIDISEQ_EVENT_NOTE_ON : MIDISEQ_EVENT_NOTE_OFF;
      m.value = static_cast<double>(Count(*number));
      m.velocity = kind == "noteOn" ? static_cast<double>(Count(*value)) : 0.;
    }
    out.push_back(m);
  }
  why.clear();
  return true;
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

EditorBridge::~EditorBridge() = default;

void EditorBridge::Disconnect()
{
  mConnected = false;
  mSession.clear();
  // a closed page's drag isn't started after it (OnIdle takes drags)
  mDragPending = false;
  mDrag = {};
  // the editor closing ends an audition's sound (faded), and no chunk of
  // it can come any more (#466)
  if (mAudition) mAudition->Cut();
  // a gesture its pointer held ends with it (#570); so does a learn
  mPointerDown = false;
  mPointerPending = true;
  if (mCc) mCc->Learn(-1);
}

bool EditorBridge::TakePointer(bool& down)
{
  down = mPointerDown;
  const bool pending = mPointerPending;
  mPointerPending = false;
  return pending;
}

bool EditorBridge::TakeOutputRequest(OutputRequest& out)
{
  if (!mOutputRequestPending) return false;
  mOutputRequestPending = false;
  out = mOutputRequest;
  return true;
}

Json EditorBridge::OutputsJson() const
{
  const OutputsInfo& o = mOutputs;
  Json linked = Json::array();
  Json mains = Json::array();
  for (int v = 0; v < static_cast<int>(kVoiceCount); v++)
    if (o.linkedVoices & (1u << v)) linked.push_back(v);
  for (int number : o.mains) mains.push_back(number);
  static const char* const kStates[] = {"linked", "mainMissing", "mainStopped"};
  Json m = Json::object();
  m["instance"] = o.instance;
  m["role"] = o.voiceOutput ? "voiceOutput" : "main";
  m["main"] = o.main > 0 ? Json(o.main) : Json();
  m["voice"] = o.voice;
  m["link"] = o.voiceOutput ? Json(kStates[o.linkState >= 0 && o.linkState <= 2 ? o.linkState : 1]) : Json();
  m["linkedVoices"] = std::move(linked);
  m["mains"] = std::move(mains);
  return m;
}

std::string EditorBridge::OutputsMessage() const
{
  Json m = Json::object();
  m["type"] = "outputs";
  m["outputs"] = OutputsJson();
  return Dump(m);
}

bool EditorBridge::TakeVoicePortRequest(VoicePortRequest& out)
{
  if (!mVoicePortPending) return false;
  mVoicePortPending = false;
  out = std::move(mVoicePortRequest);
  mVoicePortRequest = {};
  return true;
}

bool EditorBridge::TakeVoicePortRefresh()
{
  const bool pending = mVoicePortRefresh;
  mVoicePortRefresh = false;
  return pending;
}

Json EditorBridge::VoicePortsJson() const
{
  Json available = Json::array();
  for (const std::string& name : mVoicePorts.available) available.push_back(name);
  Json voices = Json::array();
  for (const std::string& name : mVoicePorts.voices) voices.push_back(name.empty() ? Json() : Json(name));
  Json m = Json::object();
  m["available"] = std::move(available);
  m["voices"] = std::move(voices);
  return m;
}

std::string EditorBridge::VoicePortsMessage() const
{
  Json m = Json::object();
  m["type"] = "voicePorts";
  m["ports"] = VoicePortsJson();
  return Dump(m);
}

bool EditorBridge::TakePanic()
{
  const bool pending = mPanicPending;
  mPanicPending = false;
  return pending;
}

bool EditorBridge::TakeDrag(DragFile& out)
{
  if (!mDragPending) return false;
  mDragPending = false;
  out = std::move(mDrag);
  mDrag = {};
  return true;
}

bool EditorBridge::IsDragName(const std::string& name)
{
  // A bare file name the host shows as the clip's: no folder, nothing
  // Windows refuses in a name (<>:"/\|?* and controls), not "." or "..",
  // and it ends ".mid" so every host takes it as MIDI.
  if (name.size() <= 4 || name.size() > kMaxDragNameBytes) return false;
  if (name.compare(name.size() - 4, 4, ".mid") != 0) return false;
  if (name.front() == ' ' || name.front() == '.') return false;
  for (const char c : name)
  {
    const auto u = static_cast<unsigned char>(c);
    if (u < 0x20 || u == 0x7f || strchr("<>:\"/\\|?*", c)) return false;
  }
  // Device names Windows opens instead of a file whatever the extension
  // ("NUL.mid" writes nowhere): the stem before the first '.', trailing
  // spaces ignored, any case. isDragName in nativeBridge.ts agrees.
  std::string stem = name.substr(0, name.find('.'));
  while (!stem.empty() && stem.back() == ' ') stem.pop_back();
  for (auto& c : stem) c = static_cast<char>(tolower(static_cast<unsigned char>(c)));
  if (stem == "con" || stem == "prn" || stem == "aux" || stem == "nul") return false;
  if (stem.size() == 4 && (stem.compare(0, 3, "com") == 0 || stem.compare(0, 3, "lpt") == 0) &&
      isdigit(static_cast<unsigned char>(stem[3])))
    return false;
  return true;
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
  if (mAudition) mAudition->Cut();  // a new page: the old one's audition is over (#466)
  mPointerDown = false;  // and its pointer is up (#570)
  mPointerPending = true;
  if (mCc) mCc->Learn(-1);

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
  // #428: the editor re-arms its recorder from this before any held input
  ready["recording"] = {{"armed", mRecording.armed}, {"target", mRecording.target}};
  // #464: so a voice output's editor opens as one, with no main editor first
  ready["outputs"] = OutputsJson();
  ready["voicePorts"] = VoicePortsJson();  // #516
  ready["theme"] = ThemeJson(mTheme);    // #569: null when none is saved
  ready["ccBindings"] = CcBindingsJson();  // #570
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
    uint32_t changed = 0;  // bit i = action i = host parameter i (HostParams.h)
    for (int i = 0; i < 4; i++)
    {
      if (!(present & (1u << i)) || *flags[i] == (((values >> i) & 1u) != 0)) continue;
      *flags[i] = (values >> i) & 1u;
      changed |= 1u << i;
    }
    EditorChanged(changed);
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
    const int selected = static_cast<int>(Count(*voice));
    const bool changed = selected != mControls.selectedVoice;
    mControls.selectedVoice = selected;
    if (changed) EditorChanged(kFieldSelectedVoice);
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
    const int newSolo = solo->is_null() ? -1 : static_cast<int>(Count(*solo));
    // only what changed: a field the editor restated must not overwrite a
    // host automation value it hadn't seen yet (#430)
    uint32_t changed = static_cast<uint32_t>(mask ^ mControls.mutedMask) << kParamMute1;
    if (newSolo != mControls.solo) changed |= 1u << kParamSolo;
    mControls.solo = newSolo;
    mControls.mutedMask = mask;
    EditorChanged(changed);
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
    const bool changed = amount->get<double>() != mControls.accentAmount;
    mControls.accentAmount = amount->get<double>();
    if (changed) EditorChanged(1u << kParamAccent);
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
    if (mRunner) mRunner->SetSendModulationCCs(mControls.sendModulationCCs);
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "auditionAudio")
  {
    HandleAuditionAudio(body, requestId, out);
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
    // The plug-in can't start, stop or locate the DAW (#427, so no
    // "transportCommands"), but Play and Stop run the sequence on native's
    // own clock while the host is stopped (#473, "ownPlay";
    // EngineRunner::PlayOwn). The runner refuses a Play while the host
    // plays (counted; the snapshot shows it didn't start), and the host
    // starting takes over. There is no pause: a host can't hold one either.
    if (!ok) Reject(requestId, "malformed", "command must be play/pause/stop; from null or 0 to 63", out);
    else if (*command == "pause") Reject(requestId, "unsupported", "Own play has no pause: stop it", out);
    else if (!mRunner) Reject(requestId, "unsupported", "No engine to play", out);
    else if (*command == "play" && mRecording.armed)
      Reject(requestId, "unsupported", "Record is armed: the sequence doesn't play", out);
    else
    {
      if (*command == "play")
      {
        // the patch's tempo, played when the host reports none
        double tempo = 0.;
        if (mPatch.is_object())
        {
          const auto t = mPatch.find("tempo");
          if (t != mPatch.end() && IsFiniteNumber(*t)) tempo = t->get<double>();
        }
        mRunner->PlayOwn(from->is_null() ? -1 : static_cast<int>(Count(*from)), tempo);
      }
      else
        mRunner->StopOwn();
      mCounters.accepted++;
      out.push_back(Ack(requestId));
    }
  }
  else if (type == "queueStep")
  {
    const Json* step = field("step");
    const Json* epoch = field("epoch");
    if (!step || !IsIndex(*step, kMaxSteps) || !epoch || !IsCount(*epoch))
      Reject(requestId, "malformed", "step must be 0 to 63 and epoch a count", out);
    else if (Count(*epoch) != mEpoch)
      Reject(requestId, "stale", "Queued in an earlier transport epoch", out);
    else if (!mRunner)
      Reject(requestId, "unsupported", "No engine to queue the step on", out);
    else
    {
      // applied at the next block if the transport is still in this epoch;
      // a start, stop, seek or loop in between makes it stale (EngineRunner)
      mRunner->QueueStep(static_cast<uint8_t>(Count(*step)), mEpoch);
      mCounters.accepted++;
      out.push_back(Ack(requestId));
    }
  }
  else if (type == "previewStep")
  {
    // The events are the editor's own stepEvents(patch, step) (core), as
    // the browser's SequencerPlayer.previewStep plays them: the engine ABI
    // has no one-step render. Native bounds and plays them (EngineRunner).
    const Json* step = field("step");
    const Json* length = field("lengthBeats");
    const Json* events = field("events");
    // #466: the audition whose sound follows in `auditionAudio` chunks;
    // absent or null for a MIDI-only one
    const Json* audio = field("audio");
    std::vector<MidiseqEvent> parsed;
    std::string why;
    if (!step || !IsIndex(*step, kMaxSteps))
      Reject(requestId, "malformed", "step must be 0 to 63", out);
    else if (!length || !IsFiniteNumber(*length) || length->get<double>() <= 0. ||
             length->get<double>() > EngineRunner::kMaxAuditionBeats)
      Reject(requestId, "malformed", "lengthBeats must be over 0 and at most 64", out);
    else if (audio && !audio->is_null() && !(IsCount(*audio) && Count(*audio) > 0))
      Reject(requestId, "malformed", "audio must be null or a positive integer", out);
    else if (events && events->is_array() &&
             events->size() > static_cast<size_t>(EngineRunner::kMaxAuditionEvents))
      Reject(requestId, "limit", "An audition holds at most 512 events", out);
    else if (!ParseAuditionEvents(events, parsed, why))
      Reject(requestId, "malformed", why, out);
    else if (!mRunner)
      Reject(requestId, "unsupported", "No MIDI output to audition on", out);
    else
    {
      // played from the next block, only while the host transport is
      // stopped (and only if the host calls process then: L6)
      mRunner->SubmitAudition(parsed.data(), static_cast<int>(parsed.size()), length->get<double>());
      // another audition ends the sound of the last one (faded)
      if (mAudition) mAudition->Begin(audio && !audio->is_null() ? Count(*audio) : 0);
      mCounters.accepted++;
      out.push_back(Ack(requestId));
    }
  }
  else if (type == "recording")
  {
    // #428: the recorder's arm state and target (RecordState)
    const Json* armed = field("armed");
    const Json* target = field("target");
    if (!armed || !armed->is_boolean() || !target || !IsIndex(*target, kMaxSteps))
    {
      Reject(requestId, "malformed", "armed must be a boolean and target 0 to 63", out);
      return;
    }
    mRecording = {armed->get<bool>(), static_cast<int>(Count(*target))};
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "dragMidi")
  {
    const Json* name = field("name");
    const Json* midi = field("midi");
    std::vector<uint8_t> bytes;
    if (!name || !name->is_string() || !IsDragName(name->get_ref<const std::string&>()))
      Reject(requestId, "malformed", "name must be a file name ending .mid", out);
    else if (!midi || !midi->is_string())
      Reject(requestId, "malformed", "midi must be base64", out);
    else if (midi->get_ref<const std::string&>().size() / 4 * 3 > kMaxDragBytes + 2)
      Reject(requestId, "limit", "A dragged file is at most 1 MiB", out);
    else if (!DecodeBase64(midi->get_ref<const std::string&>(), bytes) || bytes.size() < 14 ||
             memcmp(bytes.data(), "MThd", 4) != 0)
      Reject(requestId, "malformed", "midi must be a base64 MIDI file", out);
    else
    {
      mDrag = {name->get<std::string>(), std::move(bytes)};
      mDragPending = true;
      mCounters.accepted++;
      out.push_back(Ack(requestId));
    }
  }
  else if (type == "voiceOutput")
  {
    // #464: this instance's role and link; PuncherDev applies it at once
    // (TakeOutputRequest), and the process thread from its next block
    const Json* role = field("role");
    const Json* main = field("main");
    const Json* voice = field("voice");
    const bool output = role && role->is_string() && *role == "voiceOutput";
    const bool isMain = role && role->is_string() && *role == "main";
    if ((!output && !isMain) || !main ||
        !(main->is_null() || (IsCount(*main) && Count(*main) >= 1 && Count(*main) <= kMaxOutputMain)) ||
        !voice || !IsIndex(*voice, kVoiceCount))
    {
      Reject(requestId, "malformed",
             "voiceOutput needs a role (main, voiceOutput), a main (null or 1 to 64) and a voice 0 to 3", out);
      return;
    }
    mOutputRequest = {output, main->is_null() ? 0 : static_cast<int>(Count(*main)),
                      static_cast<int>(Count(*voice))};
    mOutputRequestPending = true;
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "voicePort")
  {
    // #516: a voice's port by name, which need not be on the computer now (a
    // saved one that's missing); PuncherDev applies it (TakeVoicePortRequest),
    // and opening it happens on the port worker, not here
    const Json* voice = field("voice");
    const Json* port = field("port");
    if (!voice || !IsIndex(*voice, kVoiceCount) || !port ||
        !(port->is_null() || (port->is_string() && !port->get_ref<const std::string&>().empty() &&
                              port->get_ref<const std::string&>().size() <= kMaxPortNameBytes)))
    {
      Reject(requestId, "malformed", "voicePort needs a voice 0 to 3 and a port (null or a name)", out);
      return;
    }
    mVoicePortRequest = {static_cast<int>(Count(*voice)), port->is_null() ? std::string() : port->get<std::string>()};
    mVoicePortPending = true;
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "theme")
  {
    // #569: the instance's theme choice, kept as the editor sent it (it
    // makes a saved one whole, so a newer editor's fields round-trip)
    const Json* theme = field("theme");
    std::string text = theme && theme->is_object() ? Dump(*theme) : std::string();
    if (text.empty() || text.size() > kMaxThemeBytes)
    {
      Reject(requestId, "malformed", "theme needs an object of at most 1024 bytes", out);
      return;
    }
    mTheme = std::move(text);
    mCounters.accepted++;  // PuncherDev republishes the saved state
    out.push_back(Ack(requestId));
  }
  else if (type == "refreshVoicePorts")
  {
    mVoicePortRefresh = true;
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "stopPreview")
  {
    if (mRunner) mRunner->StopAudition();
    if (mAudition) mAudition->Cut();
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "pointer")
  {
    // #570: the editor's pointer is down (a press, a drag) or up. An edit
    // while it is down joins one host gesture until it goes up (HostGestures.h)
    const Json* down = field("down");
    if (!down || !down->is_boolean())
    {
      Reject(requestId, "malformed", "down must be a boolean", out);
      return;
    }
    if (down->get<bool>() != mPointerDown)
    {
      mPointerDown = down->get<bool>();
      mPointerPending = true;
    }
    mCounters.accepted++;
    out.push_back(Ack(requestId));
  }
  else if (type == "bindCC" || type == "unbindCC")
  {
    // #570: `bindCC {param, learn}` arms (learn true) or stops (false) the
    // learn of host parameter `param`; `unbindCC {param}` removes its CC.
    // The answer is the ack, then `ccBindings` as native now holds them.
    const Json* param = field("param");
    const Json* learn = field("learn");
    if (!param || !IsIndex(*param, kHostParamCount) ||
        (type == "bindCC" && (!learn || !learn->is_boolean())))
    {
      Reject(requestId, "malformed", "bindCC needs a parameter and learn; unbindCC a parameter", out);
      return;
    }
    if (!mCc)
    {
      Reject(requestId, "unsupported", "No CC bindings in this plug-in", out);
      return;
    }
    const auto id = static_cast<int32_t>(Count(*param));
    if (type == "unbindCC")
    {
      if (mCc->Unbind(static_cast<uint32_t>(id))) mCounters.bindingChanges++;
      if (mCc->Learning() == id) mCc->Learn(-1);
    }
    else if (learn->get<bool>())
      mCc->Learn(id);
    else if (mCc->Learning() == id)
      mCc->Learn(-1);
    mCounters.accepted++;
    out.push_back(Ack(requestId));
    out.push_back(CcBindingsMessage());
  }
  else
  {
    Reject(requestId, "malformed", "Unknown message type", out);
  }
}

// === Controls and host parameters (#430) ====================================

int ControlPlain(const BridgeControls& c, uint32_t id)
{
  return id < kLiveParamCount ? LivePlain(ToLive(c), id) : 0;
}

// #570: the patch settings, by the patch's own keys (core types.ts PatchJSON)
int PatchParamPlain(const Json& patch, uint32_t id)
{
  if (id < kLiveParamCount || id >= kHostParamCount) return 0;
  const HostParamInfo& info = kHostParams[id];
  const char* key = id == kParamPace ? "pace" : id == kParamNotes ? "maxNotesPerStep" : "syncVoices";
  const auto it = patch.is_object() ? patch.find(key) : patch.end();
  if (!patch.is_object() || it == patch.end()) return info.defaultValue;
  if (id == kParamPace)
  {
    if (it->is_string())
      for (int i = 0; i <= info.maxValue; i++)
        if (it->get_ref<const std::string&>() == kPaceStates[i].id) return i;
    return info.defaultValue;
  }
  if (id == kParamNotes)
    return it->is_number_integer() && it->get<int64_t>() >= info.minValue && it->get<int64_t>() <= info.maxValue
             ? static_cast<int>(it->get<int64_t>())
             : info.defaultValue;
  return it->is_boolean() ? (it->get<bool>() ? 1 : 0) : info.defaultValue;
}

void SetPatchParamPlain(Json& patch, uint32_t id, int plain)
{
  if (!patch.is_object() || id < kLiveParamCount || id >= kHostParamCount) return;
  const HostParamInfo& info = kHostParams[id];
  plain = plain < info.minValue ? info.minValue : plain > info.maxValue ? info.maxValue : plain;
  if (id == kParamPace) patch["pace"] = kPaceStates[plain].id;
  else if (id == kParamNotes) patch["maxNotesPerStep"] = plain;
  else patch["syncVoices"] = plain != 0;
}

int EditorBridge::ParamPlain(uint32_t id) const
{
  return id < kLiveParamCount ? ControlPlain(mControls, id) : PatchParamPlain(mPatch, id);
}

bool EditorBridge::AdoptHostSettings(uint32_t fields, const int (&plain)[kHostParamCount],
                                     std::vector<std::string>& out)
{
  if (mPatch.is_null() || !mAbiMatches) return false;
  Json next = mPatch;
  bool changed = false;
  for (uint32_t id = kLiveParamCount; id < kHostParamCount; id++)
  {
    if (!(fields & (1u << id)) || PatchParamPlain(next, id) == plain[id]) continue;
    SetPatchParamPlain(next, id, plain[id]);
    changed = true;
  }
  if (!changed) return false;
  // As HandlePatch: the browser's file checks, then the engine's patch
  // derived from the document to the runner. Main thread: a drawn patch
  // takes ~2 ms (README "Cost per edit"), once per OnIdle at most.
  MidiseqPatch* prepared = nullptr;
  Json canonical;
  uint32_t savedVersion = 0;
  std::string reason;
  if (!PrepareDocument(DocumentText(next), prepared, canonical, savedVersion, reason)) return false;
  if (mRunner && mRunner->SubmitPrepared(prepared) != MIDISEQ_OK)
  {
    midiseq_patch_destroy(prepared);
    return false;
  }
  midiseq_patch_destroy(prepared);  // null once the runner took it; no runner (tests): validated only
  mPatch = std::move(next);
  mRevision++;  // the editor's next edit builds on it (an edit in flight is stale, then resynced)
  mResyncedAt = -1;
  mCounters.hostChanges++;
  if (mConnected) out.push_back(PatchMessage(true));
  return true;
}

void SetControlPlain(BridgeControls& c, uint32_t id, int plain)
{
  if (id >= kLiveParamCount) return;
  const HostParamInfo& info = kHostParams[id];
  plain = plain < info.minValue ? info.minValue : plain > info.maxValue ? info.maxValue : plain;
  bool* flags[] = {&c.hold, &c.sync, &c.flip, &c.transpose};
  if (id <= kParamTranspose) *flags[id] = plain != 0;
  else if (id < kParamSolo)
  {
    const uint8_t bit = static_cast<uint8_t>(1u << (id - kParamMute1));
    c.mutedMask = static_cast<uint8_t>(plain ? c.mutedMask | bit : c.mutedMask & ~bit);
  }
  else if (id == kParamSolo) c.solo = plain - 1;
  else c.accentAmount = plain;
}

LiveControls ToLive(const BridgeControls& c)
{
  LiveControls live;
  // the ABI's action bits are hold 1, sync 2, flip 4, transpose 8: parameter
  // IDs 0-3 (HostParams.h) and the order of kNames above
  live.actions = static_cast<uint8_t>((c.hold ? MIDISEQ_ACTION_HOLD : 0) | (c.sync ? MIDISEQ_ACTION_SYNC : 0) |
                                      (c.flip ? MIDISEQ_ACTION_FLIP : 0) |
                                      (c.transpose ? MIDISEQ_ACTION_TRANSPOSE : 0));
  live.mutedMask = c.mutedMask;
  live.solo = static_cast<int8_t>(c.solo);
  live.selectedVoice = static_cast<uint8_t>(c.selectedVoice);
  live.accentAmount = c.accentAmount;
  return live;
}

void EditorBridge::SendLive(uint32_t fields)
{
  if (mRunner && fields) mRunner->SetLive(ToLive(mControls), fields);
}

void EditorBridge::EditorChanged(uint32_t fields)
{
  SendLive(fields);
  mEditedParams |= fields & kParamFields;
}

uint32_t EditorBridge::TakeEditedParams()
{
  const uint32_t edited = mEditedParams;
  mEditedParams = 0;
  return edited;
}

uint32_t EditorBridge::TakeSyncedParams()
{
  const uint32_t synced = mSyncedParams;
  mSyncedParams = 0;
  return synced;
}

bool EditorBridge::AdoptHostControls(const LiveControls& played, uint32_t fields,
                                     std::vector<std::string>& out)
{
  bool changed = false;
  for (uint32_t id = 0; id < kLiveParamCount; id++)
  {
    if (!(fields & (1u << id))) continue;
    const int plain = LivePlain(played, id);
    if (ControlPlain(mControls, id) == plain &&
        (id != kParamAccent || mControls.accentAmount == played.accentAmount))
      continue;
    SetControlPlain(mControls, id, plain);
    changed = true;
  }
  if (!changed) return false;
  mCounters.hostChanges++;
  if (mConnected) out.push_back(ControlsMessage());
  return true;
}

std::string EditorBridge::ControlsMessage() const
{
  Json m = Json::object();
  m["type"] = "controls";
  m["controls"] = ControlsJson();
  return Dump(m);
}

// === Patches ================================================================

// One chunk of an audition's sound (#466): {audition (the previewStep's
// `audio`), slot 0..kAuditionSlots-1, at (its first frame in the clip),
// frames 1..kAuditionSlotFrames, total (the clip's frames), sampleRate}.
// The samples are the slot's first `frames` interleaved stereo frames, read
// from the shared buffer before the ack: the editor reuses the slot only
// once this message is answered, ack or error.
void EditorBridge::HandleAuditionAudio(const Json& body, const Json& requestId, std::vector<std::string>& out)
{
  const auto get = [&](const char* key) -> const Json* {
    const auto it = body.find(key);
    return it == body.end() ? nullptr : &*it;
  };
  const Json* audition = get("audition");
  const Json* slot = get("slot");
  const Json* at = get("at");
  const Json* frames = get("frames");
  const Json* total = get("total");
  const Json* rate = get("sampleRate");
  if (!audition || !IsCount(*audition) || Count(*audition) == 0 || !slot ||
      !IsIndex(*slot, kAuditionSlots) || !at || !IsCount(*at) || !frames || !IsCount(*frames) ||
      Count(*frames) == 0 || Count(*frames) > kAuditionSlotFrames || !total || !IsCount(*total) ||
      Count(*total) == 0 || Count(*total) > 0xFFFFFFFFull || Count(*at) >= Count(*total) || !rate ||
      !IsFiniteNumber(*rate) || rate->get<double>() <= 0.)
  {
    Reject(requestId, "malformed",
           "auditionAudio needs an audition, a slot 0 to 3, at, frames 1 to 16384, total and a sampleRate", out);
    return;
  }
  if (!mAudition || !mAuditionSlots)
  {
    Reject(requestId, "unsupported", "No audition sound in this plug-in", out);
    return;
  }
  const float* pcm = mAuditionSlots + static_cast<size_t>(Count(*slot)) * kAuditionSlotFrames * 2;
  switch (mAudition->Chunk(Count(*audition), static_cast<uint32_t>(Count(*at)), pcm,
                           static_cast<uint32_t>(Count(*frames)), static_cast<uint32_t>(Count(*total)),
                           rate->get<double>()))
  {
    case AuditionSound::ChunkResult::kOk:
      mCounters.accepted++;
      out.push_back(Ack(requestId));
      break;
    case AuditionSound::ChunkResult::kStale:
      // cut, replaced or at another rate: the editor stops sending this one
      Reject(requestId, "stale", "Not the audition playing now", out);
      break;
    case AuditionSound::ChunkResult::kInvalid:
      Reject(requestId, "malformed", "The chunk is out of order or past the audition's end", out);
      break;
  }
}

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
  // The editor's engine message is still checked (protocol 1 carries it),
  // but what plays is the engine patch derived from the document below.
  MidiseqPatch* prepared = nullptr;
  MidiseqError error{};
  const MidiseqResult prepare = midiseq_patch_prepare(bytes.data(), bytes.size(), &prepared, &error);
  midiseq_patch_destroy(prepared);
  prepared = nullptr;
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
  // a project restores to the same notes with no editor.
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
  if (mRunner)
  {
    // handed to the process thread, adopted at its next block start (#427);
    // the first patch also creates the engine, which then takes the controls
    // as played (EngineRunner's mLive; LiveControls' defaults match
    // BridgeControls')
    if (mRunner->SubmitPrepared(prepared) != MIDISEQ_OK)
    {
      midiseq_patch_destroy(prepared);
      Reject(requestId, "invalid", "The engine could not be created", out);
      RefusedOnBase(out);
      return;
    }
  }
  else
  {
    midiseq_patch_destroy(prepared);
  }
  // #570: an edit of a patch setting that is a host parameter is a gesture.
  // A fresh instance's first patch is the editor's starting document, not an
  // edit: the host is only told the values (TakeSyncedParams), so opening
  // the editor never writes automation.
  for (uint32_t id = kLiveParamCount; id < kHostParamCount; id++)
    if (PatchParamPlain(mPatch, id) != PatchParamPlain(*patch, id))
      (mPatch.is_null() ? mSyncedParams : mEditedParams) |= 1u << id;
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
  c["accentAmount"] = mControls.accentAmount;  // #430: a host parameter too
  return c;
}

std::string EditorBridge::PatchMessage(bool automation) const
{
  if (mPatch.is_null()) return std::string();
  Json p = Json::object();
  p["type"] = "patch";
  p["revision"] = mRevision;
  p["patch"] = mPatch;
  if (automation) p["automation"] = true;  // #570: the editor keeps its undo history
  return Dump(p);
}

// === CC bindings (#570) =====================================================

Json EditorBridge::CcBindingsJson() const
{
  Json bindings = Json::array();
  if (mCc)
    for (const CcBinding& b : mCc->List())
      bindings.push_back({{"param", b.param}, {"channel", b.channel + 1}, {"cc", b.cc}});
  Json m = Json::object();
  m["bindings"] = std::move(bindings);
  const int32_t learning = mCc ? mCc->Learning() : -1;
  m["learning"] = learning >= 0 ? Json(learning) : Json();
  return m;
}

std::string EditorBridge::CcBindingsMessage() const
{
  Json m = Json::object();
  m["type"] = "ccBindings";
  m["ccBindings"] = CcBindingsJson();
  return Dump(m);
}

bool EditorBridge::ServiceCcBindings(std::vector<std::string>& out)
{
  CcBinding learned;
  if (!mCc || !mCc->TakeLearned(learned)) return false;
  mCounters.bindingChanges++;
  if (mConnected) out.push_back(CcBindingsMessage());
  return true;
}

std::string EditorBridge::TransportMessage(bool playing, int step, double beat,
                                           const TransportDisplay& display) const
{
  Json t = Json::object();
  t["type"] = "transport";
  t["epoch"] = mEpoch;
  t["playing"] = playing;
  t["paused"] = false;  // a host transport is playing or stopped, never paused
  t["host"] = display.hostPlaying;  // #473: playing may be own play
  t["step"] = step >= 0 && step < static_cast<int>(kMaxSteps) ? Json(step) : Json();
  t["beat"] = std::isfinite(beat) ? beat : 0.;
  // #428: the engine's dots as the browser's player shows them (voiceDots:
  // each voice's dot at the step; playingDots: the dot each voice reached),
  // null while not sequencing; the tempo the audition plays at
  if (display.dots)
  {
    Json voice = Json::array(), reached = Json::array();
    for (int v = 0; v < 4; v++)
    {
      voice.push_back(display.voiceDots[v] == 0xFF ? 0 : display.voiceDots[v]);
      reached.push_back(display.playingDots[v] == 0xFF ? Json() : Json(display.playingDots[v]));
    }
    t["voiceDots"] = std::move(voice);
    t["playingDots"] = std::move(reached);
  }
  else
  {
    t["voiceDots"] = Json();
    t["playingDots"] = Json();
  }
  t["tempo"] = std::isfinite(display.tempo) && display.tempo > 0. ? display.tempo : 0.;
  t["auditioning"] = display.auditioning;
  // #466: the rate the editor renders an audition's sound at
  if (std::isfinite(display.sampleRate) && display.sampleRate > 0.) t["sampleRate"] = display.sampleRate;
  // #458: the editor draws the host's position between snapshots from
  // beat + age (it ran `age` ms ago), the tempo, and, when the host loops,
  // the cycle it wraps at. stepBeat is where the step in `step` began.
  t["age"] = std::isfinite(display.ageMs) && display.ageMs > 0. ? display.ageMs : 0.;
  t["stepBeat"] = display.dots && std::isfinite(display.stepBeat) ? Json(display.stepBeat) : Json();
  if (display.cycle && std::isfinite(display.cycleStart) && std::isfinite(display.cycleEnd) &&
      display.cycleEnd > display.cycleStart)
    t["cycle"] = {{"start", display.cycleStart}, {"end", display.cycleEnd}};
  else
    t["cycle"] = Json();
  // #457: the host's signature, its bar on `anchor`, for the editor's clock
  // and signature display; null while the patch's own play
  if (display.meterNumerator > 0 && display.meterDenominator > 0 &&
      std::isfinite(display.meterAnchor) && std::isfinite(display.meterBar))
    t["meter"] = {{"numerator", display.meterNumerator},
                  {"denominator", display.meterDenominator},
                  {"anchor", display.meterAnchor},
                  {"bar", display.meterBar}};
  else
    t["meter"] = Json();
  return Dump(t);
}

std::string EditorBridge::InputMessage(const InputEvent* events, size_t count) const
{
  // {"type":"input","events":[{"data":[status,data1,data2],"step":n|null,
  //  "beatInStep":x,"beat":x,"epoch":n}]}: step null when the engine wasn't
  // sequencing at the message's sample (the recorder then records into its
  // target, as the browser's does while stopped)
  Json list = Json::array();
  for (size_t i = 0; i < count && i < kMaxInputBatch; i++)
  {
    const InputEvent& e = events[i];
    Json item = Json::object();
    item["data"] = {e.status, e.data1, e.data2};
    item["step"] = e.sequencing && e.step >= 0 ? Json(static_cast<int>(e.step)) : Json();
    item["beatInStep"] = std::isfinite(e.beatInStep) ? e.beatInStep : 0.;
    item["beat"] = std::isfinite(e.beat) ? e.beat : 0.;
    item["epoch"] = e.epoch;
    list.push_back(std::move(item));
  }
  Json m = Json::object();
  m["type"] = "input";
  m["events"] = std::move(list);
  return Dump(m);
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
  state.seed = mRunner ? mRunner->Seed() : EngineRunner::kSeed;
  state.controls = mControls;
  // #430: every host parameter by ID (PARM); on restore they win over CTRL
  for (uint32_t id = 0; id < kHostParamCount; id++)
    state.parameters.emplace_back(id, static_cast<double>(ParamPlain(id)));
  if (mCc) state.ccBindings = mCc->List();  // CCBD (#570)
  if (!mPatch.is_null())
  {
    state.document = DocumentText(mPatch);
    state.patchVersion = MIDISEQ_FILE_VERSION;
  }
  // The engine belongs to EngineRunner on the process thread (#427): the
  // runtime is the copy ServiceRuntime last took from a lent, stopped engine.
  state.runtime = mRuntime;
  state.theme = mTheme;  // #569
  return state;
}

bool EditorBridge::ServiceRuntime()
{
  if (!mRunner || !mRunner->HasEngine()) return false;
  std::vector<uint8_t> bytes;
  uint64_t generation = 0;
  if (mRunner->TakeRuntimeExport(bytes, generation))
  {
    mRuntimeGeneration = generation;
    if (bytes.size() > kMaxRuntimeBytes || bytes == mRuntime) return false;
    mRuntime = std::move(bytes);
    mRuntimeChanges++;
    return true;
  }
  if (mRunner->RuntimeGeneration() != mRuntimeGeneration) mRunner->RequestRuntimeExport();
  return false;
}

bool EditorBridge::Restore(PreparedRestore& restore, std::vector<std::string>& out)
{
  if (!mAbiMatches) return false;
  if (restore.hasDocument)
  {
    // The engine is EngineRunner's (#427): the restored patch, runtime and
    // seed go to it as one new engine, adopted by the process thread at its
    // next block start with every held note released. It works with the
    // editor never opened and before any patch, and a restart then returns
    // to the restored seed (#429/#441's rule, EngineRunner::SubmitRestore).
    if (mRunner &&
        mRunner->SubmitRestore(restore.patch, restore.snapshot, restore.seed) != MIDISEQ_OK)
      return false;
    midiseq_patch_destroy(restore.patch);  // no runner (tests): validated only
    restore.patch = nullptr;
    midiseq_snapshot_destroy(restore.snapshot);
    restore.snapshot = nullptr;
    mPatch = std::move(restore.document);
    // the restored engine's stopped runtime, saved again as it came until
    // the runner exports a newer one
    if (restore.runtime != mRuntime)
    {
      mRuntime = std::move(restore.runtime);
      mRuntimeChanges++;
    }
    mRevision++;  // the editor's next edit builds on the restored patch
    mResyncedAt = -1;
  }
  mControls = restore.controls;  // PARM already applied over CTRL (PrepareRestore)
  // every field: a restore overrides whatever the host or editor set before
  // (no host gesture: a restore isn't an edit; PuncherDev sets the host's
  // parameter values instead)
  SendLive(kAllLiveFields);
  if (mRunner) mRunner->SetSendModulationCCs(mControls.sendModulationCCs);
  if (mCc)
  {
    // #570: the set's bindings (none without a CCBD section), and no learn
    mCc->Replace(restore.ccBindings);
    mCc->Learn(-1);
    mCounters.bindingChanges++;
    if (mConnected) out.push_back(CcBindingsMessage());
  }
  mCounters.restores++;
  // Recording (RecordState, the input ring) is not saved state and carries
  // on. An open editor adopts the patch (and clears its undo history):
  // createPluginStore; then the restored controls (#430: host parameters).
  if (mConnected && restore.hasDocument) out.push_back(PatchMessage());
  if (mConnected) out.push_back(ControlsMessage());
  // #569: a chunk without a theme clears it, so an open editor takes the
  // default a new instance would (and sends it back as this instance's)
  if (restore.theme != mTheme)
  {
    mTheme = std::move(restore.theme);
    if (mConnected)
    {
      Json m = Json::object();
      m["type"] = "theme";
      m["theme"] = ThemeJson(mTheme);
      out.push_back(Dump(m));
    }
  }
  return true;
}

}  // namespace puncher
