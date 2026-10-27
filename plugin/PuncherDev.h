// "Puncher (dev)": the iPlug2 VST3 shell (#422) with the React editor
// embedded, the native editor bridge (#426) and the Rust engine sequencing
// from the host transport (#427, EngineRunner.h / HostTransport.h).
//
// MIDI-only, plus one always-silent stereo output (config.h): one event
// input and output bus and the saved state (StateChunk.h, #429). The #422 MIDI test generator
// (TestGenerator.h) is a dev switch for the host-qualification pass only: it
// plays when the host was started with PUNCHER_TEST_GENERATOR=1 and no patch
// has reached the engine yet. No synthesis code, by scope.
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
// - Main (control/UI) thread: WebView2 messages, OnIdle() and notify(). It
//   owns EditorBridge (all bridge validation and state), which prepares
//   patches into EngineRunner; OnIdle runs EngineRunner::Service (frees what
//   the process thread retired), sends replies and throttled snapshots to
//   the webview, writes the host report file
//   (%LOCALAPPDATA%\Puncher\dev\host-report*.txt), so the evidence exists
//   even when the editor is never opened.
#pragma once

#include "IPlug_include_in_plug_hdr.h"
#include "EditorBridge.h"
#include "EngineRunner.h"
#include "HostTransport.h"
#include "StateChunk.h"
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
  // WebView2 (main thread): every posted message, untrusted until checked
  void OnMessageFromWebView(const char* json) override;
  bool OnCanNavigateToURL(const char* url) override;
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
   *  one begin/perform/end gesture each, so the DAW records automation. */
  void SendHostGestures(uint32_t edited);
  /** The transport snapshot the editor gets (OnIdle; the probe). */
  std::string TransportSnapshot() const;

  std::string StatusJson() const;
  std::string ReportText() const;
  void WriteReport(const std::string& text);

  HostStats mStats;
#ifndef PUNCHER_RELEASE_BUILD
  puncher::TestGenerator mGenerator;
#endif
  // Declared before mBridge, which holds a pointer to it.
  puncher::EngineRunner mRunner;

  // process thread only
  bool mPlayingThisBlock = false;
  double mTempoThisBlock = 0.;
  puncher::HostTime mHostTime;      // this block's ProcessContext, from process()
  bool mOfflineThisBlock = false;
  bool mBlockRan = false;           // ProcessBlock ran in this process() (not bypassed)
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
  bool OnMainThread() const { return std::this_thread::get_id() == mMainThread; }
  std::thread::id mMainThread = std::this_thread::get_id();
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
  uint64_t mHostGestures = 0;          // begin/perform/end sent to the host (#430)
  bool mPublishedOnce = false;
  int mInstanceNumber = 0;
  uint64_t mLastPushMs = 0;
  uint64_t mLastReportMs = 0;
  std::string mLastReport;
  std::string mReportPath;
};
