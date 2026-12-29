// The native end of the editor bridge, protocol 1 (#426): validates every
// message the webview editor sends, keeps the authoritative patch, revision,
// transport epoch and controls, prepares patches with the native engine, and
// builds the replies. The editor's end and the full message list are in
// app/src/plugin/nativeBridge.ts; the fake there must follow every rule here.
//
// Invariants:
// - Control side only. Every method runs on the thread that owns the editor
//   (iPlug2's main/UI thread: WebView2 events, OnIdle, IConnectionPoint
//   notify). Nothing here may be called from process(); the process thread
//   sees only what reaches it through EngineRunner's lock-free slots
//   (patches, controls, queued steps, panic, auditions), and hands back the
//   epoch and the stamped host MIDI input (#428).
// - Native state is authoritative. A patch edit is accepted only when its
//   baseRevision equals the current revision; each acceptance adds exactly
//   1, so the editor can predict bases. A stale or invalid edit gets an
//   error and, once per revision, a resync (`patch` push). Accepted edits
//   are never echoed.
// - A patch is validated in full (#429): its document through the browser's
//   own file checks, shared with state restore (StateChunk.h), and the
//   engine plays the patch derived from that document, so what native keeps
//   and saves is what plays. It runs here, on the main thread, linear in
//   the patch: ~2 ms for a drawn patch, ~1 s at the 11.6 MB maximum (the
//   measurements and the way out are in plugin/README.md, "Cost per edit").
// - An ack is built only once the request is in effect: for a patch, after
//   the engine prepared it and EngineRunner took it, which hands it to the
//   process thread to adopt at the start of its next block (#427); panic,
//   controls and queued steps take effect at that same block start. The
//   engine itself belongs to EngineRunner, never to this class.
// - Bounded: messages over kMaxMessageBytes or nested deeper than
//   kMaxJsonDepth are refused before parsing; numbers must be finite;
//   indices are range-checked. A malformed message changes nothing.
// - Replies are ASCII JSON (non-ASCII \u-escaped) with no newlines, so they
//   survive any UTF-8/UTF-16 step and can be joined by '\n' (the probe).
// - No exceptions escape: nlohmann is used in its non-throwing forms only.
#pragma once

#include "AuditionSound.h"
#include "CcBindings.h"
#include "EngineRunner.h"
#include "json.hpp"
#include "midiseq_engine.h"

#include <array>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <string>
#include <string_view>
#include <vector>

namespace puncher {

using Json = nlohmann::ordered_json;  // ordered: a patch round-trips key order

constexpr int kBridgeProtocol = 1;
// The largest editor message, UTF-8 bytes of its JSON (whole envelope).
// Mirrors BRIDGE_MAX_MESSAGE_BYTES in nativeBridge.ts. The largest patch the
// editor can draw (every list at its cap, bridgeProtocol.test.ts) is well
// under it, so a patch is never chunked; anything bigger is refused.
constexpr size_t kMaxMessageBytes = 16u * 1024u * 1024u;
// The engine message once base64-decoded; under the engine's own 32 MiB cap.
constexpr size_t kMaxEngineBytes = 12u * 1024u * 1024u;
// A dragged step's .mid once base64-decoded (DRAG_MAX_MIDI_BYTES in
// nativeBridge.ts); a step's file is a few kB.
constexpr size_t kMaxDragBytes = 1024u * 1024u;
// A dragged file's name in UTF-8 bytes, ".mid" included: well under MAX_PATH
// with the temp folder in front (FileDrag.cpp).
constexpr size_t kMaxDragNameBytes = 120;
// The instance's theme choice (#569) as JSON text, THEME_MAX_BYTES in
// nativeBridge.ts: {mode, dark, light} with theme ids, a few dozen bytes.
constexpr size_t kMaxThemeBytes = 1024;
// Arrays/objects nested deeper are refused before parsing: nlohmann's parser
// recurses, and 16 MiB of '[' would overflow the stack.
constexpr int kMaxJsonDepth = 64;
// What a patch carries (packages/core entities/types.ts).
constexpr size_t kVoiceCount = 4;
constexpr size_t kMaxSteps = 64;
constexpr double kMaxAccentAmount = 64.;  // MAX_ACCENT_AMOUNT in core

/** A step the editor dragged out (`dragMidi`), for PuncherDev to drag. */
struct DragFile
{
  std::string name;  // UTF-8, checked: ends ".mid", no path or reserved characters
  std::vector<uint8_t> bytes;
};

/** The editor-settable controls native keeps, so a reopened editor shows them. */
struct BridgeControls
{
  bool hold = false, sync = false, flip = false, transpose = false;
  int solo = -1;           // -1 none, else 0..3
  uint8_t mutedMask = 0;   // bit v = voice v muted
  int selectedVoice = 0;
  double accentAmount = 20.;  // the browser default
  bool sendModulationCCs = false;
};

/** Host parameter `id`'s plain value in `c` (HostParams.h ranges, #430);
 *  IDs below kLiveParamCount only. */
int ControlPlain(const BridgeControls& c, uint32_t id);
/** A patch setting's plain value in `patch` (#570, IDs kParamPace..): the
 *  table default for a null patch or a value outside the list. */
int PatchParamPlain(const Json& patch, uint32_t id);
/** Sets patch setting `id` of `patch` (an object) to `plain`, clamped. */
void SetPatchParamPlain(Json& patch, uint32_t id, int plain);
/** Sets host parameter `id` of `c` to `plain`, clamped to its range. */
void SetControlPlain(BridgeControls& c, uint32_t id, int plain);
/** The fields EngineRunner plays (SetLive). */
LiveControls ToLive(const BridgeControls& c);

/** What a transport snapshot shows besides the position (#428). */
struct TransportDisplay
{
  double tempo = 0.;             // the host's tempo (BPM); 0 unknown
  bool dots = false;             // voiceDots/playingDots are valid
  uint8_t voiceDots[4] = {};     // per voice; 0xFF none
  uint8_t playingDots[4] = {};   // per voice; 0xFF none
  bool auditioning = false;
  double sampleRate = 0.;        // #466: what an audition's sound is rendered at; 0 unknown
  // #458: what the editor needs to draw the host's position between snapshots
  double ageMs = 0.;             // how long ago the position (`beat`) was read, ms
  double stepBeat = 0.;          // the beat the engine's step began on (when dots)
  bool cycle = false;            // the host reports an active loop...
  double cycleStart = 0.;        // ...from here to there, in quarter notes
  double cycleEnd = 0.;
  // #457: the host's time signature, which plays in the patch's place;
  // numerator 0 when the host sends none (the patch's then play)
  uint32_t meterNumerator = 0;
  uint32_t meterDenominator = 0;
  double meterAnchor = 0.;       // a beat a bar starts on
  double meterBar = 1.;          // that bar's number, from 1
  // #473: the host's own transport plays. `playing` is the sequence's (the
  // host's or own play); the editor offers Play only while this is false
  bool hostPlaying = false;
};

/**
 * The editor's MIDIRecorder arm state and record target (#428), as the
 * editor last sent it (`recording`). Kept natively, across editor closes,
 * so a take survives one: while armed with no editor connected, PuncherDev
 * holds stamped host input in EngineRunner's input ring, and the next
 * editor re-arms from `ready.recording` before that input reaches it.
 */
struct RecordState
{
  bool armed = false;
  int target = 0;  // 0..63
};

/** Voice outputs (#464, VoiceLinks.h): what the editor shows of this
 *  instance's role and links (`outputs`, and `ready.outputs`). */
struct OutputsInfo
{
  int instance = 0;          // this instance's number ("Puncher 2")
  bool voiceOutput = false;  // false: a main
  int main = 0;              // a voice output's main, 0 none
  int voice = 0;             // a voice output's voice, 0..3
  int linkState = 1;         // a voice output's LinkState (0 linked, 1 main missing, 2 main stopped)
  uint8_t linkedVoices = 0;  // a main's: bit v = an output plays voice v
  std::vector<int> mains;    // every main's number, ascending (a voice output's choices)
  bool operator==(const OutputsInfo& o) const
  {
    return instance == o.instance && voiceOutput == o.voiceOutput && main == o.main && voice == o.voice &&
           linkState == o.linkState && linkedVoices == o.linkedVoices && mains == o.mains;
  }
  bool operator!=(const OutputsInfo& o) const { return !(*this == o); }
};

/** An accepted `voiceOutput` message (#464): the role and link asked for. */
struct OutputRequest
{
  bool voiceOutput = false;
  int main = 0;  // 0 none
  int voice = 0;
};
constexpr uint64_t kMaxOutputMain = 64;  // StateChunk.h kMaxInstanceNumber

/** Voices to MIDI ports (#516, VoicePorts.h): what `voicePorts` and
 *  `ready.voicePorts` carry. Names only: Puncher makes no port. */
struct VoicePortsInfo
{
  std::vector<std::string> available;  // the computer's output ports now
  std::array<std::string, kVoiceCount> voices;  // each voice's choice; empty for none
  bool operator==(const VoicePortsInfo& o) const { return available == o.available && voices == o.voices; }
  bool operator!=(const VoicePortsInfo& o) const { return !(*this == o); }
};
/** An accepted `voicePort` message. */
struct VoicePortRequest
{
  int voice = 0;
  std::string port;  // empty for none
};
// A port's name in UTF-8 bytes. WinMM's are 31 UTF-16 units at most, so this
// is only a bound on what an editor or a saved set can hand native.
constexpr size_t kMaxPortNameBytes = 128;

/** Counters for diagnostics and tests; they only grow. */
struct BridgeCounters
{
  uint64_t hellos = 0;
  uint64_t accepted = 0;
  uint64_t rejected = 0;
  uint64_t resyncs = 0;
  uint64_t restores = 0;
  uint64_t hostChanges = 0;  // host automation adopted into the controls (#430) or the patch (#570)
  uint64_t bindingChanges = 0;  // CC bindings learned, removed or restored (#570)
};

struct SavedState;       // StateChunk.h (#429)
struct PreparedRestore;  // StateChunk.h

class EditorBridge
{
public:
  EditorBridge();
  ~EditorBridge();
  EditorBridge(const EditorBridge&) = delete;
  EditorBridge& operator=(const EditorBridge&) = delete;

  /**
   * Parses `text` (one posted message, the whole envelope) within the size
   * and depth caps. On failure returns false and sets `errorCode` to
   * "limit" or "malformed"; `out` is untouched.
   */
  static bool ParseBounded(std::string_view text, Json& out, const char*& errorCode);

  /** Max nesting of arrays/objects in `text`, ignoring brackets in strings;
   *  stops counting (returns limit + 1) once over `limit`. */
  static int Depth(std::string_view text, int limit);

  /** Handles one message body (envelope's `body`). Appends replies to `out`. */
  void Receive(const Json& body, std::vector<std::string>& out);

  /** An error reply for a message that never reached Receive (size, parse). */
  std::string Error(const Json& requestId, const char* code, const std::string& message) const;

  /** The editor closed: its session ends; later messages from it are refused. */
  void Disconnect();
  bool Connected() const { return mConnected; }

  /** Where accepted patches, controls and queued steps go (PuncherDev's
   *  EngineRunner). Without one, patches are only validated (tests). */
  void AttachRunner(EngineRunner* runner) { mRunner = runner; }
  /** Where audition sound goes (#466, AuditionSound.h); without one,
   *  `auditionAudio` is unsupported. */
  void AttachAudition(AuditionSound* sound) { mAudition = sound; }
  /**
   * The shared buffer's samples the editor writes chunks into (#466):
   * kAuditionBufferFloats floats, kAuditionSlots slots of interleaved
   * stereo frames, or null while there is none (no webview, or a WebView2
   * runtime without shared buffers). Main thread; the page writes it only
   * between a chunk's message and its ack, so a read here never races it.
   */
  void SetAuditionSlots(const float* slots) { mAuditionSlots = slots; }

  /** The transport epoch, owned by the process thread (EngineRunner): +1 on
   *  every host start, stop, seek and loop wrap. */
  void SetEpoch(uint64_t epoch) { mEpoch = epoch; }
  uint64_t Epoch() const { return mEpoch; }

  /** Throttled snapshots, built on demand by PuncherDev::OnIdle. `step` is
   *  the engine's step, or -1 while it isn't sequencing. */
  std::string TransportMessage(bool playing, int step, double beat,
                               const TransportDisplay& display = {}) const;
  /**
   * Host MIDI input for the editor's MIDIInput/MIDIRecorder (#428), at most
   * kMaxInputBatch events, oldest first. A state message (it queues, never
   * skipped), so a take isn't lost while the webview is behind.
   */
  std::string InputMessage(const InputEvent* events, size_t count) const;
  static constexpr size_t kMaxInputBatch = 256;
  std::string DiagnosticsMessage(const std::vector<std::pair<const char*, double>>& values) const;
  /** Native's whole patch at its revision; empty when there is none yet.
   *  `automation` (#570): host automation changed it, not a restore. */
  std::string PatchMessage(bool automation = false) const;

  /** True once per panic request; PuncherDev hands it to the process thread. */
  bool TakePanic();
  /** The last accepted `voiceOutput` (#464), once; PuncherDev applies it. */
  bool TakeOutputRequest(OutputRequest& out);
  /** What `ready.outputs` and the `outputs` push carry (PuncherDev, OnIdle). */
  void SetOutputs(const OutputsInfo& outputs) { mOutputs = outputs; }
  const OutputsInfo& Outputs() const { return mOutputs; }
  std::string OutputsMessage() const;
  /** The last accepted `voicePort` (#516), once; PuncherDev applies it. */
  bool TakeVoicePortRequest(VoicePortRequest& out);
  /** True once per `refreshVoicePorts`; PuncherDev asks for a new list. */
  bool TakeVoicePortRefresh();
  /** What `ready.voicePorts` and the `voicePorts` push carry (PuncherDev). */
  void SetVoicePorts(const VoicePortsInfo& ports) { mVoicePorts = ports; }
  const VoicePortsInfo& VoicePorts() const { return mVoicePorts; }
  /** The instance's theme choice (#569): the editor's last `theme`, or the
   *  restored one, as JSON text (empty: none). Opaque here: the editor
   *  makes it whole. Saved by Save(), adopted by Restore(). */
  const std::string& Theme() const { return mTheme; }
  std::string VoicePortsMessage() const;
  /** The last accepted `dragMidi`, once; PuncherDev starts the system drag
   *  after the replies are sent (plugin/FileDrag.h). */
  bool TakeDrag(DragFile& out);
  /** Whether `name` may be a dragged file's name (DragFile::name). */
  static bool IsDragName(const std::string& name);

  /**
   * Host parameters (#430) the editor changed since the last call: bit i =
   * parameter i (HostParams.h), set only when an editor message changed the
   * value. PuncherDev turns each into a host gesture (begin, perform, end),
   * so the DAW records automation. Host changes never set a bit, so the
   * host's own automation is never sent back to it.
   */
  uint32_t TakeEditedParams();
  /** Patch settings (#570) whose values changed with no edit to record (a
   *  fresh instance's first patch): PuncherDev tells the host the values,
   *  with no gesture. */
  uint32_t TakeSyncedParams();
  /**
   * The host changed `fields` (EngineRunner::TakeHostChanges); `played` is
   * what the process thread plays. Adopts the fields that differ from the
   * controls here and, when any did and an editor is connected, appends a
   * `controls` message (the editor adopts it without sending it back).
   * Never touches the runner (it already plays them) or the host. True when
   * the controls changed (the saved state is then republished).
   */
  bool AdoptHostControls(const LiveControls& played, uint32_t fields, std::vector<std::string>& out);
  /** The editor's `controls` message: the controls as native holds them. */
  std::string ControlsMessage() const;
  /**
   * The host (or a bound CC) set patch settings (#570, IDs kParamPace..):
   * `fields` has their bits, `plain` the values by ID. Edits native's patch
   * as an edit of the editor would (the browser's file checks, the engine's
   * patch to the runner, the revision +1) and appends a `patch` push marked
   * `automation` for a connected editor, which keeps its undo history. No
   * host gesture. Nothing without a patch yet (a fresh instance: the editor
   * makes the first). True when the patch changed.
   */
  bool AdoptHostSettings(uint32_t fields, const int (&plain)[kHostParamCount], std::vector<std::string>& out);
  /** Host parameter `id`'s plain value as native holds it: the controls'
   *  or, for a patch setting, the patch's. */
  int ParamPlain(uint32_t id) const;

  /**
   * The editor's pointer (#570, `pointer`): true when it went down or up
   * since the last call, with `down` as it is now. A hello or a disconnect
   * counts as up, so no gesture outlives its editor (HostGestures.h).
   */
  bool TakePointer(bool& down);
  /** Where CC bindings live (#570, PuncherDev's; the process thread reads
   *  them). Without one, `bindCC`/`unbindCC` are unsupported. */
  void AttachCcBindings(CcBindings* bindings) { mCc = bindings; }
  /**
   * OnIdle: a CC the process thread learned is bound; appends `ccBindings`
   * for a connected editor. True when the bindings changed (republish).
   */
  bool ServiceCcBindings(std::vector<std::string>& out);
  std::string CcBindingsMessage() const;

  /** What SerializeState saves (#429): document, controls, seed and the
   *  engine's last stopped runtime (ServiceRuntime). Never touches the
   *  engine. Control side. */
  SavedState Save() const;
  /**
   * OnIdle (#429): keeps the saved runtime (RUNT) at the engine's last
   * stopped state. Takes an export from the engine EngineRunner lends while
   * the host is stopped, and asks for one whenever the runner's runtime
   * changed since. While the host plays nothing new is exported, so a save
   * then carries the last stopped state (or none before the first export).
   * True when what Save returns changed.
   */
  bool ServiceRuntime();
  /** +1 each time the saved runtime changes (PuncherDev republishes). */
  uint64_t RuntimeChanges() const { return mRuntimeChanges; }
  /**
   * Adopts a prepared restore in one step (#429): the document and the
   * controls here, and a new engine at the restored seed with its patch and
   * runtime handed to EngineRunner (SubmitRestore), which the process thread
   * adopts at its next block, releasing every held note. The revision moves
   * on and a connected editor gets the patch. A restore without a document
   * keeps the patch and engine and sets the controls. Takes the handles it
   * uses. False changes nothing.
   */
  bool Restore(PreparedRestore& restore, std::vector<std::string>& out);

  uint64_t Revision() const { return mRevision; }
  bool HasEngine() const { return mRunner && mRunner->HasEngine(); }
  const BridgeControls& Controls() const { return mControls; }
  const RecordState& Recording() const { return mRecording; }
  const BridgeCounters& Counters() const { return mCounters; }
  const Json& Patch() const { return mPatch; }

private:
  void Hello(const Json& body, std::vector<std::string>& out);
  void HandlePatch(const Json& body, const Json& requestId, std::vector<std::string>& out);
  /** `auditionAudio` (#466): one chunk from a shared-buffer slot into AuditionSound. */
  void HandleAuditionAudio(const Json& body, const Json& requestId, std::vector<std::string>& out);
  /** Hands the controls' `fields` to the runner (EngineRunner::SetLive). */
  void SendLive(uint32_t fields);
  /** An editor change of `fields`: to the runner, and the parameters among
   *  them marked for a host gesture. */
  void EditorChanged(uint32_t fields);
  void Reject(const Json& requestId, const char* code, const std::string& message,
              std::vector<std::string>& out);
  void ResyncOnce(std::vector<std::string>& out);
  void RefusedOnBase(std::vector<std::string>& out);  // a resync even if one went at this revision
  std::string Ack(const Json& requestId) const;
  Json ControlsJson() const;
  Json OutputsJson() const;
  Json VoicePortsJson() const;
  Json CcBindingsJson() const;
  static std::string Dump(const Json& value);

  std::string mSession;  // empty: no editor connected
  bool mConnected = false;
  uint64_t mSessions = 0;
  uint64_t mLastRequestId = 0;
  uint64_t mRevision = 0;
  uint64_t mEpoch = 0;
  int64_t mResyncedAt = -1;  // the revision a resync was last sent at
  bool mPanicPending = false;
  bool mOutputRequestPending = false;
  OutputRequest mOutputRequest;
  OutputsInfo mOutputs;
  bool mVoicePortPending = false;
  VoicePortRequest mVoicePortRequest;
  bool mVoicePortRefresh = false;
  VoicePortsInfo mVoicePorts;
  std::string mTheme;  // #569, Theme()
  bool mDragPending = false;
  DragFile mDrag;  // TakeDrag
  uint32_t mEditedParams = 0;  // TakeEditedParams
  uint32_t mSyncedParams = 0;  // TakeSyncedParams (#570)
  bool mPointerDown = false;     // the editor's pointer (#570)
  bool mPointerPending = false;  // TakePointer
  CcBindings* mCc = nullptr;     // #570
  RecordState mRecording;  // survives Disconnect and hello: a closed editor's take
  Json mPatch;  // null until the first accepted patch
  BridgeControls mControls;
  BridgeCounters mCounters;
  EngineRunner* mRunner = nullptr;  // owns the engine and its seed (#427)
  AuditionSound* mAudition = nullptr;    // #466
  const float* mAuditionSlots = nullptr;  // SetAuditionSlots
  std::vector<uint8_t> mRuntime;    // the last stopped runtime (RUNT); empty: none yet
  uint64_t mRuntimeGeneration = 0;  // the runner's RuntimeGeneration() mRuntime reflects
  uint64_t mRuntimeChanges = 0;
  bool mAbiMatches = false;
};

/**
 * Native → editor messages waiting while the webview is behind (too many
 * ExecuteScript calls unfinished). Bounded: past maxMessages or maxBytes it
 * drops everything queued and remembers it overflowed, and PuncherDev then
 * sends one full resync once it drains. Snapshots never queue (they are
 * skipped while behind), so only state messages land here. Control side.
 */
class BridgeOutbox
{
public:
  BridgeOutbox(size_t maxMessages = 256, size_t maxBytes = 64u * 1024u * 1024u)
  : mMaxMessages(maxMessages), mMaxBytes(maxBytes) {}

  void Push(std::string message)
  {
    if (mQueue.size() + 1 > mMaxMessages || mBytes + message.size() > mMaxBytes)
    {
      Clear();
      mOverflowed = true;
      mDropped++;
      return;
    }
    mBytes += message.size();
    mQueue.push_back(std::move(message));
  }

  bool Pop(std::string& message)
  {
    if (mQueue.empty()) return false;
    message = std::move(mQueue.front());
    mQueue.pop_front();
    mBytes -= message.size();
    return true;
  }

  void Clear()
  {
    mQueue.clear();
    mBytes = 0;
  }

  /** True once after an overflow, when the queue has drained. */
  bool TakeOverflow()
  {
    if (!mOverflowed || !mQueue.empty()) return false;
    mOverflowed = false;
    return true;
  }

  void Reset()
  {
    Clear();
    mOverflowed = false;
  }

  bool Empty() const { return mQueue.empty(); }
  size_t Size() const { return mQueue.size(); }
  uint64_t Dropped() const { return mDropped; }

private:
  std::deque<std::string> mQueue;
  size_t mBytes = 0;
  size_t mMaxMessages;
  size_t mMaxBytes;
  bool mOverflowed = false;
  uint64_t mDropped = 0;
};

}  // namespace puncher
