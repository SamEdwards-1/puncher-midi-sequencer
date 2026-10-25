// "Puncher (dev)": the minimal iPlug2 VST3 host shell for #422.
//
// It proves MIDI-only hosting in Ableton Live 11 and REAPER before the real
// port: zero audio buses (config.h), one event input and output bus, a state
// chunk stub, a static-HTML WebView status page and a built-in MIDI test
// generator (TestGenerator.h). No synthesis code, by scope.
//
// Threads:
// - Process thread (host callback): process() / ProcessBlock() /
//   ProcessMidiMsg(). Writes HostStats atomics only; no allocation, locks,
//   logging, file or webview access.
// - Main thread: OnIdle() reads HostStats, pushes the status page and writes
//   the host report file (%LOCALAPPDATA%\Puncher\dev\host-report*.txt), so the
//   evidence exists even when the editor is never opened.
#pragma once

#include "IPlug_include_in_plug_hdr.h"
#include "TestGenerator.h"

#include <atomic>
#include <cstdint>
#include <string>

using namespace iplug;

const int kNumParams = 0;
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
#endif

  void OnIdle() override;
  void OnUIOpen() override;
  void OnUIClose() override;
  bool SerializeState(IByteChunk& chunk) const override;
  int UnserializeState(const IByteChunk& chunk, int startPos) override;

private:
  std::string StatusJson() const;
  std::string ReportText() const;
  void WriteReport(const std::string& text);

  HostStats mStats;
  puncher::TestGenerator mGenerator;

  // process thread only
  bool mPlayingThisBlock = false;
  double mTempoThisBlock = 0.;

  // set on the main thread, applied by the process thread at its next block
  std::atomic<bool> mResetPending{true};
  std::atomic<double> mSampleRate{44100.};

  // main thread only
  bool mEditorOpen = false;
  int mEditorOpenCount = 0;
  // the host may save or restore state off the main thread
  mutable std::atomic<int> mStateSaves{0};
  std::atomic<int> mStateRestores{0};
  std::atomic<int> mStateRestoreFailures{0};
  bool mLastRestoreFailed = false;  // set by UnserializeState, read by setState
  int mInstanceNumber = 0;
  uint64_t mLastPushMs = 0;
  uint64_t mLastReportMs = 0;
  std::string mLastReport;
  std::string mReportPath;
};
