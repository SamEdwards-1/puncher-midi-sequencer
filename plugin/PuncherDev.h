// "Puncher (dev)": the iPlug2 VST3 shell (#422) with the React editor
// embedded, the native editor bridge (#426) and the Rust engine sequencing
// from the host transport (#427, EngineRunner.h / HostTransport.h).
//
// MIDI-only sequencing, plus one stereo output (config.h) that is silent but
// for step auditions (#466, AuditionSound.h: sound the editor rendered with
// the browser app's synth): one event input and output bus and the saved
// state (StateChunk.h, #429). The #422 MIDI test generator
// (TestGenerator.h) is a dev switch for the host-qualification pass only: it
// plays when the host was started with PUNCHER_TEST_GENERATOR=1 and no patch
// has reached the engine yet. No synthesis code natively, by scope: the
// editor renders an audition's samples, native only copies and plays them.
//
// Editor: the bundle's Contents/Resources/web/index.html (app/dist-plugin,
// copied by the post-build step in CMakeLists.txt) loaded through
// LoadFile(), which maps that folder to https://iplug.example/. The #422
// static-HTML status page is now the diagnostic view, shown only when the
// bundle has no web/ folder or PUNCHER_STATUS_PAGE=1 is set.
//
// Release builds (PUNCHER_RELEASE_BUILD, defined by CMake with
// PUNCHER_RELEASE=ON, #432) compile out both dev tools: the test generator
// and the status page, with their strings, the inlined HTML and the
// PUNCHER_TEST_GENERATOR / PUNCHER_STATUS_PAGE switches. The package check
// fails a release bundle that still carries them; dev builds are unchanged.
//
// Threads:
// - Process thread (host callback): process() / ProcessBlock() /
//   ProcessMidiMsg(). Runs EngineRunner::Process (engine, transport, MIDI
//   out) and writes HostStats atomics; no allocation, locks, logging, file or
//   webview access. Everything it gets from the control side comes through
//   EngineRunner's lock-free slots or atomics (panic, reset).
//
// Voice outputs (#464, VoiceLinks.h): an instance is a main (the default:
// the editor's pattern, all voices out) or a voice output, which plays one
// voice of a main it links to by instance number, from its own EngineRunner
// (mVoiceRunner) fed with the main's document. The role is an atomic the
// process thread samples once per process call; a switch releases what the
// other side held. A main publishes its controls as played after every
// block (voicelinks::PublishMain); a voice output mirrors them before its own.
// Voice ports (#516, VoicePorts.h): a main's voices also go to MIDI ports
// already on the computer, by name, saved with the state. The process thread
// only pushes to a fixed ring (never in an offline render); no WinMM on it or
// in the editor's message handling.
// - Main (control/UI) thread: WebView2 messages, OnIdle() and notify(). It
//   owns EditorBridge (all bridge validation and state), which prepares
//   patches into EngineRunner; OnIdle runs EngineRunner::Service (frees what
//   the process thread retired), sends replies and throttled snapshots to
//   the webview, writes the host report file
//   (%LOCALAPPDATA%\Puncher\dev\host-report*.txt), so the evidence exists
//   even when the editor is never opened.
#pragma once

#include "IPlug_include_in_plug_hdr.h"
#include "AuditionSound.h"
#include "CcBindings.h"
#include "EditorBridge.h"
#include "EngineRunner.h"
#include "HostGestures.h"
#include "HostTransport.h"
#include "IdlePump.h"
#include "StateChunk.h"
#include "VoiceBuses.h"
#include "VoiceLinks.h"
#include "VoicePorts.h"
#ifndef PUNCHER_RELEASE_BUILD
#include "TestGenerator.h"
#endif

#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

struct ICoreWebView2;
struct ICoreWebView2Environment;
struct ICoreWebView2SharedBuffer;

using namespace iplug;

// The host parameters (#430): the frozen table in HostParams.h, mirrored by
// the editor's controls (EditorBridge). README "Host parameters".
const int kNumParams = static_cast<int>(puncher::kHostParamCount);
const int kNumPresets = 0;

/** Counters and the last ProcessContext, written on the process thread and
 *  read on the main thread. Every field is a lock-free atomic. */
struct HostStats
{
  std::atomic<uint64_t> processCalls{0};
  std::atomic<uint64_t> callsPlaying{0};
  std::atomic<uint64_t> callsStopped{0};
  std::atomic<uint64_t> callsNoContext{0};
  std::atomic<uint64_t> callsZeroFrames{0};
  std::atomic<uint32_t> contextStateLatest{0};
  std::atomic<uint32_t> contextStateSeen{0};  // OR of every state seen
  std::atomic<double> tempo{0.};
  std::atomic<double> ppqPosition{0.};
  // steady-clock microseconds when ppqPosition was stored (process thread),
  // so the main thread can tell the editor how old it is (#458)
  std::atomic<int64_t> ppqStampUs{0};
  std::atomic<double> barPosition{0.};
  std::atomic<double> cycleStart{0.};
  std::atomic<double> cycleEnd{0.};
  std::atomic<int64_t> projectTimeSamples{0};
  std::atomic<int32_t> timeSigNumerator{0};
  std::atomic<int32_t> timeSigDenominator{0};
  std::atomic<int32_t> lastBlockSize{0};
  std::atomic<int32_t> maxBlockSize{0};
  std::atomic<uint64_t> notesOn{0};
  std::atomic<uint64_t> notesOff{0};
  std::atomic<uint64_t> ccs{0};
  std::atomic<uint64_t> pitchBends{0};
  std::atomic<uint64_t> aftertouches{0};
  std::atomic<uint64_t> midiIn{0};
  std::atomic<uint64_t> skippedSteps{0};
  std::atomic<uint64_t> transportEpoch{0};  // EngineRunner's: +1 on start/stop/seek/loop
  std::atomic<bool> playing{false};
  std::atomic<bool> offline{false};          // the last block was kOffline (Export, Freeze)
};

class PuncherDev final : public Plugin
{
public:
  PuncherDev(const InstanceInfo& info);
  ~PuncherDev();

#if IPLUG_DSP
  void ProcessBlock(sample** inputs, sample** outputs, int nFrames) override;
  void ProcessMidiMsg(const IMidiMsg& msg) override;
  void OnReset() override;
  void OnActivate(bool active) override;
#endif
#ifdef VST3_API
  // Captures the raw ProcessContext (L6, L7) before iPlug2 converts it; the
  // ITimeInfo it builds drops the validity flags.
  Steinberg::tresult PLUGIN_API process(Steinberg::Vst::ProcessData& data) override;
  // The pinned iPlug2 reports success even when UnserializeState() rejects
  // the chunk (IPlugVST3State::SetState ignores a -1); tell the host instead.
  Steinberg::tresult PLUGIN_API setState(Steinberg::IBStream* pState) override;
  // #570: iPlug2's MIDI CC parameters (VST3_NUM_CC_CHANS, 16 x 130 from
  // kMIDICCParamStartIdx) marked hidden, so a host lists only the real ones
  Steinberg::tresult PLUGIN_API initialize(Steinberg::FUnknown* context) override;
  // Voice buses (VoiceBuses.h): which of the per-voice event outputs the
  // host has active; an inactive one is sent nothing.
  Steinberg::tresult PLUGIN_API activateBus(Steinberg::Vst::MediaType type, Steinberg::Vst::BusDirection dir,
                                            Steinberg::int32 index, Steinberg::TBool state) override;
#ifdef PUNCHER_DEV_BRIDGE_PROBE
  // Dev builds only: lets plugin/tests/host/HostSmokeTest drive the bridge
  // through the same entry the webview uses (HandleEditorText), and read
  // its state, with no webview. See the "Bridge probe" section.
  Steinberg::tresult PLUGIN_API notify(Steinberg::Vst::IMessage* message) override;
  // iPlug2's single-component class doesn't hand out the IConnectionPoint
  // it inherits (ComponentBase); the probe needs it.
  Steinberg::tresult PLUGIN_API queryInterface(const Steinberg::TUID iid, void** obj) override
  {
    QUERY_INTERFACE(iid, obj, Steinberg::Vst::IConnectionPoint::iid, Steinberg::Vst::IConnectionPoint)
    return Plugin::queryInterface(iid, obj);
  }
#endif
#endif

  void OnIdle() override;
  void OnUIOpen() override;
  void OnUIClose() override;
  void* OpenWindow(void* pParent) override;
  void CloseWindow() override;
  // #454: the host resized the editor; keeps the size for its next opening
  // (VST3 getSize) and the saved state
  void OnParentWindowResize(int width, int height) override;
  // WebView2 (main thread): every posted message, untrusted until checked
  void OnMessageFromWebView(const char* json) override;
  bool OnCanNavigateToURL(const char* url) override;
  /** The editor's WebView2 was created (#466; called by the fetch-time edit
   *  of iPlug2's IPlugWebView_win.cpp, scripts/vst3/fetch.mjs): makes the
   *  shared buffer auditions are written into. Main thread. */
  void OnWebViewCreated(ICoreWebView2Environment* environment, ICoreWebView2* webview);
  bool SerializeState(IByteChunk& chunk) const override;
  int UnserializeState(const IByteChunk& chunk, int startPos) override;

private:
  enum class EditorView
  {
    None,
    Bundle,
#ifndef PUNCHER_RELEASE_BUILD
    StatusPage,  // the #422 diagnostic page (dev builds)
#endif
  };

  /** One posted message (the whole envelope): bridge "PNCH" messages go to
   *  EditorBridge, iPlug2's key forwarding is checked and passed on, the
   *  rest are dropped. Replies are appended to `out`. Main thread. */
  void HandleEditorText(const char* text, size_t length, std::vector<std::string>& out);
  /** Sends to the webview now, or queues while it is behind. */
  void SendToEditor(std::string message);
  void FlushEditorOutbox();
  std::string EditorIndexPath() const;
  void SyncBridgeEpoch();
  void NewScriptGeneration();  // a new page: in-flight count starts over
  /** Drains EngineRunner's stamped host MIDI input into `input` messages
   *  (#428). With no editor connected: held in the ring while the editor's
   *  recorder is armed (EditorBridge::Recording), for the next editor to
   *  record; otherwise dropped (counted, inputUndelivered). */
  std::vector<std::string> TakeInputMessages();
  /** Host automation the process thread applied (#430) into the bridge's
   *  controls: `controls` messages for a connected editor in `out`, and the
   *  saved state republished. OnIdle; the probe's drain. */
  void ServiceHostParameters(std::vector<std::string>& out);
  /** The editor changed host parameters (EditorBridge::TakeEditedParams):
   *  a gesture each, spanning a drag while the editor's pointer is down
   *  (#570, HostGestures.h), so the DAW records automation. */
  void SendHostGestures(uint32_t edited);
  /** #570: the bridge's pointer, CC moves and CC learns, and the patch
   *  settings the host automated: gestures, patch edits, `ccBindings`.
   *  OnIdle (CC gestures end after a quiet spell) and after each message. */
  void ServiceGestures(uint64_t nowMs, std::vector<std::string>& out);
  /** Tells the host parameters `ids` hold new values with no edit (#570:
   *  a fresh instance's first patch): set, then kParamValuesChanged. */
  void SyncHostParams(uint32_t ids);
  /** Plays a HostGestures call list on iPlug2's Begin/Perform/End. */
  void PlayGestures(const puncher::HostGestures::Calls& calls, const int* plain);
  /** The transport snapshot the editor gets (OnIdle; the probe). */
  std::string TransportSnapshot() const;
  /** Audition sound (#466): posts the shared buffer to a new page. */
  void PostAuditionBuffer();
  /** Lets go of the shared buffer (the webview closing). */
  void ReleaseAuditionBuffer();
  /** The host's rate into AuditionSound, on the main thread. */
  void SyncAuditionRate();

  // === Voice outputs (#464) ===
  /** The role and link (control side): an editor `voiceOutput`, a restore. */
  void SetRole(bool voiceOutput, int main, int voice);
  bool IsVoiceOutput() const { return mRole.load(std::memory_order_acquire) == kRoleVoiceOutput; }
  /** What the editor shows of the role and links (OnIdle, the probe). */
  puncher::OutputsInfo OutputsNow() const;
  /** Pushes `outputs` to a connected editor when it changed. */
  void ServiceOutputs();
  /** A voice output's block (process thread): mirrors its main, then plays. */
  int ProcessVoiceOutput(int frames, puncher::MidiOut* out, int capacity);
  /** A main's mirror for its outputs, after each process call. */
  void PublishMainMirror(bool bypassed);

  // === Voice ports (#516) ===
  /** The list and choices native holds, pushed to a connected editor when
   *  they changed (OnIdle, and after an editor's `voicePort`). */
  void ServiceVoicePorts();
  puncher::VoicePortsInfo VoicePortsNow() const;
  /** What a block's main runner sent, for the ports. Process thread. */
  void PushPortEvents();
  /** The patch's voice channels to the runner, for its CCs' ports. */
  void SyncVoiceChannels();

  std::string StatusJson() const;
  std::string ReportText() const;
  void WriteReport(const std::string& text);

  HostStats mStats;
#ifndef PUNCHER_RELEASE_BUILD
  puncher::TestGenerator mGenerator;
#endif
  // Declared before mBridge, which holds pointers to them.
  puncher::EngineRunner mRunner;
  puncher::AuditionSound mAuditionSound;  // #466
  puncher::VoicePorts mVoicePorts;        // #516
  puncher::CcBindings mCcBindings;        // #570: read by the process thread
  puncher::HostGestures mGestures;        // #570: main thread
  // #570: the host's points for the patch settings (IDs kLiveParamCount..),
  // the last per block, by ID; process thread writes, OnIdle takes
  std::atomic<int32_t> mHostSettingPlain[puncher::kHostParamCount] = {};
  std::atomic<uint32_t> mHostSettingMask{0};
  uint64_t mVoicePortChanges = 0;
  uint64_t mPublishedVoicePortChanges = 0;
  uint64_t mEditorSizeChanges = 0;  // #454: each new editor size (main thread)
  uint64_t mPublishedEditorSizeChanges = 0;

  // process thread only
  bool mPlayingThisBlock = false;
  double mTempoThisBlock = 0.;
  puncher::HostTime mHostTime;      // this block's ProcessContext, from process()
  bool mOfflineThisBlock = false;
  bool mBlockRan = false;           // ProcessBlock ran in this process() (not bypassed)
  bool mPortsThisBlock = false;     // real time: the ports get this block's events (#516)
  // Voice buses (VoiceBuses.h): this block's events for the per-voice event
  // outputs, merged into the host's list at the end of process()
  puncher::VoiceBusBlock mBusBlock;
  puncher::VoiceBusStats mBusStats;
  puncher::EventCollector mBusCollector;
  bool mBusesThisBlock = false;     // a voice bus was active when this block began
  int64_t mLastProcessUs = 0;       // steady-clock us of the last process() (#466)
#ifndef PUNCHER_RELEASE_BUILD
  bool mGeneratorActive = true;     // until the engine takes over

  // PUNCHER_TEST_GENERATOR=1 at construction: the #422 generator plays until
  // the engine has a patch (the qualification pass's L3/L4/L6 probe)
  bool mGeneratorEnabled = false;
#endif

  // set on the main thread, applied by the process thread at its next block
  std::atomic<bool> mResetPending{true};
  std::atomic<bool> mPanicPending{false};
  std::atomic<double> mSampleRate{44100.};
  // OnReset/OnActivate: the next block cuts an audition's sound (#466)
  std::atomic<bool> mAuditionCutPending{false};

  // main thread only
  bool mEditorOpen = false;
  int mEditorOpenCount = 0;
  puncher::EditorBridge mBridge;
  puncher::BridgeOutbox mOutbox;
  // ExecuteScript calls not yet completed. Shared with their completion
  // handlers, which can run after this instance is gone; replaced (never
  // reset) for each new page, see NewScriptGeneration.
  std::shared_ptr<std::atomic<int>> mScriptsInFlight = std::make_shared<std::atomic<int>>(0);
  EditorView mEditorView = EditorView::None;
  int mWebViewsOpen = 0;     // OpenWindow minus CloseWindow; 0 when none leaked
  int mWebViewsOpened = 0;
  uint64_t mLastTransportMs = 0;
  uint64_t mLastDiagnosticsMs = 0;
  std::string mLastTransport;
  uint64_t mInputUndelivered = 0;  // host MIDI input drained with no editor connected
  // #466: the shared buffer the page writes audition chunks into (an
  // ICoreWebView2SharedBuffer, AddRef'd), and the webview to post it to
  ICoreWebView2SharedBuffer* mAuditionBuffer = nullptr;
  ICoreWebView2* mWebView = nullptr;
#ifdef PUNCHER_DEV_BRIDGE_PROBE
  std::vector<float> mProbeSlots;  // HostSmokeTest's stand-in for the shared buffer
#endif
  // the host may save or restore state off the main thread
  mutable std::atomic<int> mStateSaves{0};
  std::atomic<int> mStateRestores{0};
  std::atomic<int> mStateRestoreFailures{0};
  bool mLastRestoreFailed = false;  // set by UnserializeState, read by setState

  // === Saved state (#429), see "State chunk" in PuncherDev.cpp ===
  // EditorBridge lives on the main thread; the host may call getState and
  // setState on another. So the main thread publishes the chunk bytes after
  // every change and SerializeState copies them; a restore is prepared on
  // the calling thread and adopted by the bridge on the main thread (at
  // once when that is the caller). mSavedMutex guards the three below and is
  // never taken on the process thread. The engine's runtime (RUNT) reaches
  // the chunk only through EditorBridge::ServiceRuntime in OnIdle, from an
  // engine EngineRunner lends while stopped: SerializeState never touches
  // the process thread's engine.
  void PublishSavedState();
  void ApplyPendingRestore();
  // The main thread is the one OnIdle last ran on. Until it has run at all
  // (the constructor's thread may never pump: FL Studio, IdlePump.h) nothing
  // of the main thread's is running, so a restore is applied where it comes.
  bool OnMainThread() const
  {
    const uint32_t main = mMainThreadId.load(std::memory_order_relaxed);
    return main == 0 || main == CurrentThreadId();
  }
  static uint32_t CurrentThreadId();
  std::atomic<uint32_t> mMainThreadId{0};

  // === Editor window and idle (main thread) ===
  // The webview is kept at the host window's own size (FitWebView): iPlug2
  // sets it only from onSize, which FL Studio never sends on opening (the
  // editor was 65535x0, a blank window), and scales that by the window's DPI,
  // which FL's sizes already include (the page was drawn too big and cut off).
  void FitWebView();
  void PumpTick();
  void* mEditorParent = nullptr;  // the host's HWND while the editor is open
  int mFitWidth = 0;              // the client size the webview was last fitted to
  int mFitHeight = 0;
  int mWebViewFits = 0;
  puncher::IdlePump mIdlePump;    // IdlePump.h: idle where iPlug2's timer is dead
  bool mInPumpTick = false;
  uint64_t mIdleTicks = 0;        // OnIdle calls, from either timer
  uint64_t mTimerTicks = 0;       // those from iPlug2's own timer
  uint64_t mPumpTicks = 0;        // those from mIdlePump
  uint32_t mTimerThreadId = 0;    // where iPlug2's timer last ticked
  uint32_t mCreatedThreadId = CurrentThreadId();
  uint32_t mEditorThreadId = 0;   // where the host last opened the editor
  mutable std::mutex mSavedMutex;
  std::vector<uint8_t> mSavedChunk;                         // guarded
  std::unique_ptr<puncher::PreparedRestore> mPendingRestore;  // guarded
  std::string mLastStateError;                              // guarded
  // main thread: what the published chunk was built from
  uint64_t mPublishedRevision = 0;
  uint64_t mPublishedAccepted = 0;
  uint64_t mPublishedRestores = 0;
  uint64_t mPublishedRuntime = 0;  // EditorBridge::RuntimeChanges()
  uint64_t mPublishedHostChanges = 0;  // BridgeCounters::hostChanges (#430)
  uint64_t mPublishedBindings = 0;     // BridgeCounters::bindingChanges (#570)
  uint64_t mHostGestures = 0;          // begin/perform/end sent to the host (#430)
  bool mPublishedOnce = false;
  int mInstanceNumber = 0;

  // === Voice outputs (#464), see VoiceLinks.h ===
  static constexpr int kRoleMain = 0, kRoleVoiceOutput = 1;
  std::atomic<int> mRole{kRoleMain};
  std::atomic<int> mLinkMain{0};               // the process thread's copy of the link
  std::atomic<uint64_t> mLinkGeneration{0};    // +1 on every SetRole
  std::atomic<uint64_t> mPublishOwner{0};      // the main claim the process thread publishes as
  // Created at the first switch to voice output and never freed before the
  // destructor: the process thread may hold the pointer for a block.
  std::unique_ptr<puncher::EngineRunner> mVoiceRunner;
  std::atomic<puncher::EngineRunner*> mVoiceRunnerLive{nullptr};
  puncher::OutputLink mOutputLink;   // registered while mVoiceRunner exists
  // main thread
  uint64_t mMainOwner = 0;           // voicelinks::ClaimMain while a main
  uint64_t mRoleChanges = 0;
  uint64_t mPublishedRoleChanges = 0;
  // process thread
  bool mBlockOutput = false;         // the role this process call plays
  bool mWasOutput = false;           // the role of the last block
  uint64_t mSeenLinkGeneration = 0;
  uint64_t mSeenOwner = 0;
  uint64_t mSeenPanics = 0;
  uint64_t mSeenQueued = 0;
  uint64_t mSeenOwnRuns = 0;      // #473: the main's own play, last seen
  bool mSeenOwnPlaying = false;
  bool mOutputLive = false;
  uint64_t mSeenMainBlocks = 0;
  int mStaleBlocks = 0;              // output blocks since the main's heartbeat moved
  std::atomic<bool> mOutputPlaying{false};  // mOutputLive, for the editor's link state

  uint64_t mLastPushMs = 0;
  uint64_t mLastReportMs = 0;
  std::string mLastReport;
  std::string mReportPath;
};
