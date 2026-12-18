// "Puncher (dev)" shell (#422, #426); see PuncherDev.h for the thread rules
// and plugin/README.md for identity, bus layout, the editor and the
// qualification flow.
//
// Sections: === Construction === · === Process thread === ·
// === State chunk === · === Main thread: editor, status, report === ·
// === Main thread: editor bridge === · === Bridge probe (dev builds) ===
#include "PuncherDev.h"
#include "FileDrag.h"
#include "IPlug_include_in_plug_src.h"

#include "PuncherBuildInfo.generated.h"  // kEditorHtml, PUNCHER_BUILD_COMMIT
#include "IPlugPaths.h"                   // BundleResourcePath

#include <windows.h>
#include <shlobj.h>

#ifdef PUNCHER_DEV_BRIDGE_PROBE
#include "pluginterfaces/vst/ivstmessage.h"
#endif
#ifdef WEBVIEW_EDITOR_DELEGATE
#include "WebView2.h"  // the audition shared buffer (#466)
#endif
#ifdef VST3_API
#include "pluginterfaces/vst/ivstparameterchanges.h"  // the host's parameter queue (#430)
#endif

#include <chrono>
#include <cstdio>
#include <cstring>

static_assert(std::atomic<double>::is_always_lock_free, "HostStats must be lock-free");
static_assert(std::atomic<uint64_t>::is_always_lock_free, "HostStats must be lock-free");
#ifdef VST3_API
// HostTransport mirrors these bits so it builds without the SDK (its CTest)
static_assert(puncher::HostTime::kPlaying == Steinberg::Vst::ProcessContext::kPlaying &&
                puncher::HostTime::kCycleActive == Steinberg::Vst::ProcessContext::kCycleActive &&
                puncher::HostTime::kProjectTimeMusicValid ==
                  Steinberg::Vst::ProcessContext::kProjectTimeMusicValid &&
                puncher::HostTime::kTempoValid == Steinberg::Vst::ProcessContext::kTempoValid &&
                puncher::HostTime::kBarPositionValid ==
                  Steinberg::Vst::ProcessContext::kBarPositionValid &&
                puncher::HostTime::kCycleValid == Steinberg::Vst::ProcessContext::kCycleValid &&
                puncher::HostTime::kTimeSigValid == Steinberg::Vst::ProcessContext::kTimeSigValid,
              "HostTime flags must equal ProcessContext::StatesAndFlags");
#endif

namespace {

// Host-report instance numbers: bit n-1 set = number n is held by a live
// instance in this DLL. The lowest free number, not a running count, so two
// live instances never write the same report file (a count that is
// decremented on destruction hands out a number still in use once instances
// die out of order), and the first live instance is always 1
// (host-report.txt), even after a host's scan instance came and went.
std::atomic<uint64_t> gReportSlots{0};

int ClaimReportNumber()
{
  uint64_t used = gReportSlots.load();
  for (;;)
  {
    if (~used == 0) return 65;  // all 64 taken: overflow instances share 65
    int slot = 0;
    while (used & (uint64_t{1} << slot)) slot++;
    if (gReportSlots.compare_exchange_weak(used, used | (uint64_t{1} << slot)))
      return slot + 1;
  }
}

void ReleaseReportNumber(int number)
{
  if (number >= 1 && number <= 64)
    gReportSlots.fetch_and(~(uint64_t{1} << (number - 1)));
}

uint64_t NowMs()
{
  using namespace std::chrono;
  return static_cast<uint64_t>(
    duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count());
}

int64_t NowUs()
{
  using namespace std::chrono;
  return duration_cast<microseconds>(steady_clock::now().time_since_epoch()).count();
}

// %LOCALAPPDATA%\Puncher\dev\<leaf>, created if missing. Per user, never next
// to the host exe (L10). "dev" keeps dev builds apart from a future release.
std::string LocalDataDir(const wchar_t* leaf)
{
  PWSTR base = nullptr;
  std::wstring dir;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE, nullptr, &base)))
    dir = base;
  CoTaskMemFree(base);
  dir += L"\\Puncher\\dev";
  if (leaf && *leaf)
  {
    dir += L"\\";
    dir += leaf;
  }
  SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
  const int size = WideCharToMultiByte(CP_UTF8, 0, dir.c_str(), -1, nullptr, 0, nullptr, nullptr);
  std::string utf8(size > 0 ? size - 1 : 0, '\0');
  if (size > 1)
    WideCharToMultiByte(CP_UTF8, 0, dir.c_str(), -1, utf8.data(), size, nullptr, nullptr);
  return utf8;
}

std::string JsonEscape(const char* s)
{
  std::string out;
  for (; s && *s; s++)
  {
    const char c = *s;
    if (c == '"' || c == '\\') { out += '\\'; out += c; }
    else if (static_cast<unsigned char>(c) < 0x20) out += ' ';
    else out += c;
  }
  return out;
}

// VST3 ProcessContext::StatesAndFlags, in the order the report lists them.
struct FlagName { uint32_t bit; const char* name; };
constexpr FlagName kContextFlags[] = {
  {1u << 1, "kPlaying"},        {1u << 2, "kCycleActive"},
  {1u << 3, "kRecording"},      {1u << 8, "kSystemTimeValid"},
  {1u << 17, "kContTimeValid"}, {1u << 9, "kProjectTimeMusicValid"},
  {1u << 11, "kBarPositionValid"}, {1u << 12, "kCycleValid"},
  {1u << 10, "kTempoValid"},    {1u << 13, "kTimeSigValid"},
  {1u << 18, "kChordValid"},    {1u << 14, "kSmpteValid"},
  {1u << 15, "kClockValid"},
};

std::string FlagList(uint32_t state)
{
  std::string out;
  for (const auto& f : kContextFlags)
  {
    if (state & f.bit)
    {
      if (!out.empty()) out += ' ';
      out += f.name;
    }
  }
  return out.empty() ? "(none)" : out;
}

}  // namespace

BEGIN_IPLUG_NAMESPACE
// The hook the fetch-time edit of iPlug2's IPlugPaths.cpp calls (see
// scripts/vst3/fetch.mjs, SOURCE_EDITS): the WebView2 user data folder.
void PuncherWebViewUserDataFolder(WDL_String& path)
{
  path.Set(LocalDataDir(L"WebView2").c_str());
}
END_IPLUG_NAMESPACE

#ifdef WEBVIEW_EDITOR_DELEGATE
// The hook the fetch-time edit of iPlug2's IPlugWebView_win.cpp calls once
// the editor's WebView2 exists (#466, scripts/vst3/fetch.mjs SOURCE_EDITS):
// the pinned iPlug2 keeps its ICoreWebView2 private, and the audition
// shared buffer needs it. Main thread.
void PuncherWebViewCreated(iplug::IWebView* owner, ICoreWebView2Environment* environment,
                           ICoreWebView2* webview)
{
  if (auto* plugin = dynamic_cast<PuncherDev*>(owner)) plugin->OnWebViewCreated(environment, webview);
}
#endif

// === Construction ===========================================================

PuncherDev::PuncherDev(const InstanceInfo& info)
: Plugin(info, MakeConfig(kNumParams, kNumPresets))
{
  mInstanceNumber = ClaimReportNumber();
  // One report per live instance number; the first is host-report.txt.
  const std::string stem = "\\host-report";
  mReportPath = LocalDataDir(nullptr) + stem +
    (mInstanceNumber == 1 ? std::string() : "-" + std::to_string(mInstanceNumber)) + ".txt";

  mBridge.AttachRunner(&mRunner);
  mBridge.AttachAudition(&mAuditionSound);  // #466
  mBridge.AttachCcBindings(&mCcBindings);   // #570
  mRunner.EnablePortEvents();  // #516; a voice runner has no ports
  // a main until told otherwise (#464): voice outputs can link to it
  mMainOwner = puncher::voicelinks::ClaimMain(mInstanceNumber);
  mPublishOwner.store(mMainOwner, std::memory_order_release);
  // Host parameters (#430): the frozen table (HostParams.h). iPlug2 hands
  // each to the host as VST3 parameter `id`, stepped, automatable.
  for (uint32_t id = 0; id < puncher::kHostParamCount; id++)
  {
    const puncher::HostParamInfo& p = puncher::kHostParams[id];
    IParam* param = GetParam(static_cast<int>(id));
    switch (p.kind)
    {
      case puncher::HostParamKind::Toggle:
        param->InitBool(p.name, p.defaultValue != 0, p.label, 0, "", "Off", "On");
        break;
      case puncher::HostParamKind::List:
        // Solo's voices, Pace's paces (#570): the state names, plain order
        param->InitEnum(p.name, p.defaultValue, p.maxValue - p.minValue + 1, p.label);
        for (int plain = p.minValue; plain <= p.maxValue; plain++)
          param->SetDisplayText(plain, puncher::ParamStateName(id, plain));
        break;
      case puncher::HostParamKind::Integer:
        param->InitInt(p.name, p.defaultValue, p.minValue, p.maxValue, p.label);
        break;
    }
  }
#ifndef PUNCHER_RELEASE_BUILD
  {
    char generator[8] = {};
    mGeneratorEnabled =
      GetEnvironmentVariableA("PUNCHER_TEST_GENERATOR", generator, sizeof(generator)) > 0 &&
      generator[0] == '1';
  }
#endif

#ifdef WEBVIEW_EDITOR_DELEGATE
  mEditorInitFunc = [this]() {
    // Not LoadIndexHtml(): in the pinned iPlug2 its release branch passes a
    // bare "index.html" ("TODO: make this work for windows") and loads
    // nothing. LoadFile() with an absolute path maps the file's folder to
    // https://iplug.example/, so the page's sibling chunks, CSS, fonts and
    // workers load from the bundle with no server, checkout or internet.
    const std::string index = EditorIndexPath();
#ifdef PUNCHER_RELEASE_BUILD
    // no status page in a release (#432): the bundled editor only
    mEditorView = EditorView::Bundle;
    LoadFile(index.c_str(), nullptr);
#else
    char forced[8] = {};
    const bool statusPage =
      GetEnvironmentVariableA("PUNCHER_STATUS_PAGE", forced, sizeof(forced)) > 0 &&
      forced[0] == '1';
    const int size = MultiByteToWideChar(CP_UTF8, 0, index.c_str(), -1, nullptr, 0);
    std::wstring wide(size > 0 ? size - 1 : 0, L'\0');
    if (size > 1) MultiByteToWideChar(CP_UTF8, 0, index.c_str(), -1, wide.data(), size);
    if (!statusPage && GetFileAttributesW(wide.c_str()) != INVALID_FILE_ATTRIBUTES)
    {
      mEditorView = EditorView::Bundle;
      LoadFile(index.c_str(), nullptr);
    }
    else
    {
      // The #422 status page as a diagnostic view: a bundle built without
      // the editor (a bare cmake build), or PUNCHER_STATUS_PAGE=1.
      mEditorView = EditorView::StatusPage;
      LoadHTML(kEditorHtml);
    }
#endif
    EnableScroll(false);
  };
#endif
  PublishSavedState();  // a getState before any edit saves the empty state (#429)
}

PuncherDev::~PuncherDev()
{
  mIdlePump.Stop();  // first: no idle tick may run on a half-destroyed instance
  // A last report: the only one from a host whose idle never ran (FL Studio
  // with the editor never opened), so its bus activations can still be read.
  WriteReport(ReportText());
  ReleaseAuditionBuffer();
  // the host stopped processing: no delivery may reach the runner after this
  if (mVoiceRunner) puncher::voicelinks::RemoveOutput(&mOutputLink);
  puncher::voicelinks::ReleaseMain(mInstanceNumber, mMainOwner);
  ReleaseReportNumber(mInstanceNumber);
}

// === Process thread =========================================================

#ifdef VST3_API
Steinberg::tresult PLUGIN_API PuncherDev::activateBus(Steinberg::Vst::MediaType type,
                                                      Steinberg::Vst::BusDirection dir,
                                                      Steinberg::int32 index, Steinberg::TBool state)
{
  // event output 0 is the combined stream; 1.. are the voices (VoiceBuses.h)
  if (type == Steinberg::Vst::kEvent && dir == Steinberg::Vst::kOutput && index >= 1 &&
      index <= puncher::kVoiceBuses)
  {
    mBusStats.active[index - 1].store(state != 0, std::memory_order_relaxed);
    if (state) mBusStats.activations[index - 1].fetch_add(1, std::memory_order_relaxed);
  }
  return Plugin::activateBus(type, dir, index, state);
}

Steinberg::tresult PLUGIN_API PuncherDev::process(Steinberg::Vst::ProcessData& data)
{
  using Steinberg::Vst::ProcessContext;
  mStats.processCalls.fetch_add(1, std::memory_order_relaxed);
  if (data.numSamples == 0)
    mStats.callsZeroFrames.fetch_add(1, std::memory_order_relaxed);

  const ProcessContext* ctx = data.processContext;
  mBlockOutput = IsVoiceOutput();  // one role for the whole call (#464)
  // #466: a host that stops processing (Live's device off is no bypassed
  // block: process just stops being called) gives no block to fade an
  // audition in. Coming back after a gap, what was left of it must not
  // resume: it fades out here instead. The steady clock neither locks nor
  // allocates.
  {
    constexpr int64_t kResumeGapUs = 250000;
    const int64_t now = NowUs();
    if (mLastProcessUs != 0 && now - mLastProcessUs > kResumeGapUs)
      mAuditionCutPending.store(true, std::memory_order_relaxed);
    mLastProcessUs = now;
  }
  mPlayingThisBlock = false;
  mTempoThisBlock = 0.;
  mHostTime = puncher::HostTime{};
  mOfflineThisBlock = data.processMode == Steinberg::Vst::kOffline;
  mStats.offline.store(mOfflineThisBlock, std::memory_order_relaxed);
  // #516: an export runs faster than real time and isn't a performance, so
  // nothing of it reaches a port; the sender lets go of held notes meanwhile
  mPortsThisBlock = !mOfflineThisBlock;
  if (mPortsThisBlock) mVoicePorts.BeginBlock(mSampleRate.load(std::memory_order_relaxed));
  if (!ctx)
  {
    mStats.callsNoContext.fetch_add(1, std::memory_order_relaxed);
  }
  else
  {
    const uint32_t state = ctx->state;
    // EngineRunner/HostTransport read the raw fields and flags (#427)
    mHostTime.hasContext = true;
    mHostTime.state = state;
    mHostTime.sampleRate = ctx->sampleRate;
    mHostTime.tempo = ctx->tempo;
    mHostTime.ppq = ctx->projectTimeMusic;
    mHostTime.cycleStart = ctx->cycleStartMusic;
    mHostTime.cycleEnd = ctx->cycleEndMusic;
    mHostTime.projectTimeSamples = ctx->projectTimeSamples;
    mHostTime.barPosition = ctx->barPositionMusic;
    mHostTime.timeSigNumerator = ctx->timeSigNumerator;
    mHostTime.timeSigDenominator = ctx->timeSigDenominator;
    mStats.contextStateLatest.store(state, std::memory_order_relaxed);
    mStats.contextStateSeen.fetch_or(state, std::memory_order_relaxed);
    mPlayingThisBlock = (state & ProcessContext::kPlaying) != 0;
    mStats.playing.store(mPlayingThisBlock, std::memory_order_relaxed);
    mStats.projectTimeSamples.store(ctx->projectTimeSamples, std::memory_order_relaxed);
    if (state & ProcessContext::kTempoValid)
    {
      mTempoThisBlock = ctx->tempo;
      mStats.tempo.store(ctx->tempo, std::memory_order_relaxed);
    }
    if (state & ProcessContext::kProjectTimeMusicValid)
    {
      // stamp last: TransportSnapshot rereads until the stamp holds still
      mStats.ppqPosition.store(ctx->projectTimeMusic, std::memory_order_relaxed);
      mStats.ppqStampUs.store(NowUs(), std::memory_order_release);
    }
    if (state & ProcessContext::kBarPositionValid)
      mStats.barPosition.store(ctx->barPositionMusic, std::memory_order_relaxed);
    if (state & ProcessContext::kCycleValid)
    {
      mStats.cycleStart.store(ctx->cycleStartMusic, std::memory_order_relaxed);
      mStats.cycleEnd.store(ctx->cycleEndMusic, std::memory_order_relaxed);
    }
    if (state & ProcessContext::kTimeSigValid)
    {
      mStats.timeSigNumerator.store(ctx->timeSigNumerator, std::memory_order_relaxed);
      mStats.timeSigDenominator.store(ctx->timeSigDenominator, std::memory_order_relaxed);
    }
  }
  (mPlayingThisBlock ? mStats.callsPlaying : mStats.callsStopped)
    .fetch_add(1, std::memory_order_relaxed);
  if (!ctx) mStats.playing.store(false, std::memory_order_relaxed);

  // Host parameters (#430): every point of every queue, before iPlug2 sees
  // them. The pinned iPlug2 (IPlugVST3ProcessorBase::ProcessParameterChanges)
  // reads only each queue's LAST point and calls OnParamChange with its
  // offset, so a lane that moves twice in a block would play one value for
  // the whole block. EngineRunner applies each point at its own sample
  // instead; iPlug2 still updates its IParam values (what the host reads
  // back), and PuncherDev ignores OnParamChange.
  if (Steinberg::Vst::IParameterChanges* changes = data.inputParameterChanges)
  {
    const Steinberg::int32 queues = changes->getParameterCount();
    for (Steinberg::int32 q = 0; q < queues; q++)
    {
      Steinberg::Vst::IParamValueQueue* queue = changes->getParameterData(q);
      // a voice output plays its main's controls, not its own (#464)
      if (!queue || queue->getParameterId() >= puncher::kHostParamCount || mBlockOutput) continue;
      const Steinberg::int32 points = queue->getPointCount();
      const uint32_t id = queue->getParameterId();
      if (id >= puncher::kLiveParamCount)
      {
        // #570: a patch setting, applied as a patch edit by OnIdle (it
        // allocates): the block's last point, not at its sample
        Steinberg::int32 offset = 0;
        Steinberg::Vst::ParamValue value = 0.;
        if (points > 0 && queue->getPoint(points - 1, offset, value) == Steinberg::kResultTrue)
        {
          mHostSettingPlain[id].store(puncher::ParamPlain(id, value), std::memory_order_relaxed);
          mHostSettingMask.fetch_or(1u << id, std::memory_order_release);
        }
        continue;
      }
      for (Steinberg::int32 p = 0; p < points; p++)
      {
        Steinberg::int32 offset = 0;
        Steinberg::Vst::ParamValue value = 0.;
        if (queue->getPoint(p, offset, value) == Steinberg::kResultTrue)
          mRunner.QueueParam(offset, queue->getParameterId(), value);
      }
    }
  }

  // Voice buses (VoiceBuses.h): with one active, iPlug2 writes bus 0 into
  // the collector and the merge below gives the host one list in sample
  // order. With none (Live 11) the host's list is written as before.
  mBusBlock.Clear();
  Steinberg::Vst::IEventList* const hostEvents = data.outputEvents;
  mBusesThisBlock = !mBlockOutput && hostEvents && mBusStats.AnyActive();
  if (mBusesThisBlock)
  {
    mBusCollector.Reset(hostEvents);
    data.outputEvents = &mBusCollector;
  }
  mBlockRan = false;
  const Steinberg::tresult result = Plugin::process(data);
  // Bypassed, iPlug2 skips ProcessBlock: release held notes here, straight
  // into the host's event list, and forget the transport (the block after
  // the bypass is a fresh start).
  if (!mBlockRan && data.numSamples > 0 && GetBypassed() && data.outputEvents)
  {
    puncher::MidiOut out[64];
    int count = 0;
    puncher::EngineRunner* voiceRunner = mVoiceRunnerLive.load(std::memory_order_acquire);
    if (mBlockOutput && voiceRunner)
    {
      // a voice output keeps following the transport while bypassed, so it
      // rejoins its main at a restart rather than mid-run (#464)
      voiceRunner->SetDetached(true);
      count = voiceRunner->Process(mHostTime, data.numSamples, mOfflineThisBlock, out, 64);
      mOutputLive = false;
    }
    else if (!mBlockOutput)
    {
      count = mRunner.ReleaseForBypass(out, 64);
      PushPortEvents();
    }
    for (int i = 0; i < count; i++)
    {
      if ((out[i].status & 0xF0) != 0x80) continue;  // note-offs only, as ReleaseForBypass gives
      Steinberg::Vst::Event e{};
      e.sampleOffset = out[i].offset;
      e.type = Steinberg::Vst::Event::kNoteOffEvent;
      e.noteOff.channel = static_cast<Steinberg::int16>(out[i].status & 0x0F);
      e.noteOff.pitch = out[i].data1;
      e.noteOff.velocity = 0.f;
      e.noteOff.noteId = -1;
      data.outputEvents->addEvent(e);
      mStats.notesOff.fetch_add(1, std::memory_order_relaxed);
    }
  }
  // Bypassed, an audition's sound still fades rather than stopping dead
  // (#466): into the outputs iPlug2 left silent (no inputs to pass through).
  if (!mBlockRan && data.numSamples > 0 && GetBypassed() && data.numOutputs > 0 &&
      data.outputs[0].numChannels >= 2)
  {
    const double rate = mSampleRate.load(std::memory_order_relaxed);
    if (data.symbolicSampleSize == Steinberg::Vst::kSample32)
      mAuditionSound.Render(data.outputs[0].channelBuffers32[0], data.outputs[0].channelBuffers32[1],
                            data.numSamples, rate, true);
    else
      mAuditionSound.Render(data.outputs[0].channelBuffers64[0], data.outputs[0].channelBuffers64[1],
                            data.numSamples, rate, true);
  }
  // No ProcessBlock (0 samples: VST3's parameter flush; or bypassed with no
  // output list): the points still set the controls, now (#430)
  if (!mBlockRan && !mBlockOutput) mRunner.FlushParams();
  // Own play (#473): the editor's position is own play's beat at this
  // block's start (the host's, stored above, stands still while stopped)
  if (!mBlockOutput && mRunner.OwnPlaying() && mRunner.LastBlock().playing)
  {
    mStats.ppqPosition.store(mRunner.LastBlock().startBeat, std::memory_order_relaxed);
    mStats.ppqStampUs.store(NowUs(), std::memory_order_release);
  }
  mStats.transportEpoch.store(mRunner.Epoch(), std::memory_order_release);
  if (!mBlockOutput) PublishMainMirror(!mBlockRan && GetBypassed());
  if (mBusesThisBlock)
  {
    data.outputEvents = hostEvents;
    puncher::MergeVoiceBuses(mBusCollector, mBusBlock, mBusStats, hostEvents);
  }
  return result;
}
#endif

#if IPLUG_DSP
void PuncherDev::ProcessBlock(sample** inputs, sample** outputs, int nFrames)
{
  // Silent but for auditions (L1, config.h, #466): the one stereo output
  // exists so Live opens the plug-in, and carries an audition's sound alone.
  // Zeroed first, every block, before anything else; HostSmokeTest fails on
  // any non-zero sample but an audition's.
  for (int c = 0; c < NOutChansConnected(); c++)
    for (int s = 0; s < nFrames; s++)
      outputs[c][s] = 0.;

  mStats.lastBlockSize.store(nFrames, std::memory_order_relaxed);
  if (nFrames > mStats.maxBlockSize.load(std::memory_order_relaxed))
    mStats.maxBlockSize.store(nFrames, std::memory_order_relaxed);

  mBlockRan = true;
  // Fixed capacity, on the stack: no allocation on this thread. The total
  // must also stay under the pinned iPlug2's MIDI output queue (IMidiQueue,
  // preallocated for 512+ messages, drained every process()): SendMidiMsg
  // past that reallocs on this thread. The engine gets 512 less the
  // generator's share when the dev generator is switched on.
  constexpr int kCapacity = puncher::EngineRunner::kMaxBlockEvents;
  static_assert(kCapacity <= 512, "iPlug2's VST3 MIDI queue holds 512 without growing");
  puncher::MidiOut events[kCapacity];
  int count = 0;
  // A role switch (#464): the side that stops playing lets go of its notes
  // first, at offset 0 of this block.
  if (mBlockOutput != mWasOutput)
  {
    mWasOutput = mBlockOutput;
    puncher::EngineRunner* voiceRunner = mVoiceRunnerLive.load(std::memory_order_acquire);
    if (mBlockOutput)
    {
      count = mRunner.ReleaseForBypass(events, 64);
      PushPortEvents();
    }
    else if (voiceRunner)
    {
      voiceRunner->SetDetached(true);
      count = voiceRunner->Process(mHostTime, nFrames, mOfflineThisBlock, events, 64);
      mOutputLive = false;
    }
  }
  if (mBlockOutput)
  {
    count += ProcessVoiceOutput(nFrames, events + count, kCapacity - count);
  }
  else
  {
#ifdef PUNCHER_RELEASE_BUILD
  count += mRunner.Process(mHostTime, nFrames, mOfflineThisBlock, events + count, kCapacity - count);
  PushPortEvents();
#else
  constexpr int kGeneratorCapacity = 64;
  count += mRunner.Process(mHostTime, nFrames, mOfflineThisBlock, events + count,
                           kCapacity - count - (mGeneratorEnabled ? kGeneratorCapacity : 0));
  PushPortEvents();

  // The #422 generator (dev switch): until the engine has a patch. Its own
  // reset and panic flags, as before #427; the engine's come through mRunner.
  const bool resetGenerator = mResetPending.exchange(false, std::memory_order_acquire);
  const bool panicGenerator = mPanicPending.exchange(false, std::memory_order_acquire);
  if (mGeneratorEnabled && mGeneratorActive)
  {
    puncher::GenEvent gen[kGeneratorCapacity];
    int n = 0;
    const bool handOver = mRunner.HasActiveEngine();
    if (resetGenerator || panicGenerator || handOver) n = mGenerator.ReleaseAll(gen, kGeneratorCapacity);
    if (resetGenerator) mGenerator.Reset(mSampleRate.load(std::memory_order_relaxed));
    if (handOver)
      mGeneratorActive = false;  // the engine plays from here on
    else
      n += mGenerator.Process(nFrames, mTempoThisBlock, mPlayingThisBlock, gen + n,
                              kGeneratorCapacity - n);
    for (int i = 0; i < n; i++)
      events[count++] = {gen[i].offset, gen[i].status, gen[i].data1, gen[i].data2};
    mStats.skippedSteps.store(mGenerator.SkippedSteps(), std::memory_order_relaxed);
  }
#endif
  }

  for (int i = 0; i < count; i++)
  {
    const auto& e = events[i];
    // IMidiQueue::Add keeps the queue sorted by offset
    IMidiMsg msg(e.offset, e.status, e.data1, e.data2);
    SendMidiMsg(msg);
    switch (e.status & 0xF0)
    {
      case 0x90: mStats.notesOn.fetch_add(1, std::memory_order_relaxed); break;
      case 0x80: mStats.notesOff.fetch_add(1, std::memory_order_relaxed); break;
      case 0xB0: mStats.ccs.fetch_add(1, std::memory_order_relaxed); break;
      case 0xE0: mStats.pitchBends.fetch_add(1, std::memory_order_relaxed); break;
      case 0xD0: mStats.aftertouches.fetch_add(1, std::memory_order_relaxed); break;
      default: break;
    }
  }

  // An audition's sound (#466), added into the zeroed outputs. The host
  // playing ends it (as it ends the MIDI audition), and so does a reset.
  const bool cutAudition =
    mPlayingThisBlock || mRunner.OwnPlaying() ||  // own play cuts it too (#473)
    mAuditionCutPending.exchange(false, std::memory_order_acquire);
  const int channels = NOutChansConnected();
  mAuditionSound.Render(channels > 0 ? outputs[0] : nullptr, channels > 1 ? outputs[1] : nullptr,
                        nFrames, mSampleRate.load(std::memory_order_relaxed), cutAudition);
}

void PuncherDev::ProcessMidiMsg(const IMidiMsg& msg)
{
  // Host MIDI input (#428), called by iPlug2 before ProcessBlock: notes from
  // the event bus, CCs through IMidiMapping on all 16 channels (#570,
  // VST3_NUM_CC_CHANS=16 in CMakeLists.txt; iPlug2 hands over each CC
  // queue's last point per block). Stamped and handed to the editor's
  // recorder by EngineRunner. Never echoed: the engine's output is the only
  // thing track B receives, so no feedback loop. L2 still counts it as
  // proof clip MIDI arrives.
  mStats.midiIn.fetch_add(1, std::memory_order_relaxed);
  if (mBlockOutput) return;
  mRunner.QueueInput(msg.mOffset, msg.mStatus, msg.mData1, msg.mData2);
  // #570: a CC bound to a host parameter also moves it, at its sample
  puncher::RouteHostCC(mCcBindings, mRunner, msg.mOffset, msg.mStatus, msg.mData1, msg.mData2);
}

void PuncherDev::PushPortEvents()
{
  const puncher::PortEvent* events = nullptr;
  const int count = mRunner.PortEvents(events);
  // the voice buses get an export's events too: they are the host's own
  if (mBusesThisBlock) mBusBlock.Add(events, count, mBusStats);
  if (!mPortsThisBlock) return;
  for (int i = 0; i < count; i++)
  {
    const puncher::MidiOut& m = events[i].message;
    mVoicePorts.Push(m.offset, m.status, m.data1, m.data2, events[i].voices);
  }
}

void PuncherDev::OnReset()
{
  // setupProcessing (sample rate, block size) and setProcessing(false), on
  // the control side: notes are released and the transport history dropped
  // at the next block; the engine keeps its patch.
  mSampleRate.store(GetSampleRate(), std::memory_order_relaxed);
  mResetPending.store(true, std::memory_order_release);
  mAuditionCutPending.store(true, std::memory_order_release);  // #466; the rate reaches it in OnIdle
  mRunner.RequestReset(GetSampleRate());
  if (mVoiceRunner) mVoiceRunner->RequestReset(GetSampleRate());
}

void PuncherDev::OnActivate(bool active)
{
  // VST3 gives no process call after deactivation, so a note cut off by it
  // gets its note-off in the first block after reactivation (documented in
  // plugin/README.md "Host transport"); the host's own note tracking covers
  // a plug-in that is never processed again.
  if (active)
  {
    mResetPending.store(true, std::memory_order_release);
    mAuditionCutPending.store(true, std::memory_order_release);
    mRunner.RequestReset(GetSampleRate());
    if (mVoiceRunner) mVoiceRunner->RequestReset(GetSampleRate());
  }
}

// === Voice outputs (#464) ===================================================
// The contract is in VoiceLinks.h; the role switch in SetRole (main thread).

int PuncherDev::ProcessVoiceOutput(int frames, puncher::MidiOut* out, int capacity)
{
  puncher::EngineRunner* runner = mVoiceRunnerLive.load(std::memory_order_acquire);
  if (!runner) return 0;
  const uint64_t generation = mLinkGeneration.load(std::memory_order_acquire);
  puncher::MainView view;
  const bool have = puncher::voicelinks::ReadMain(mLinkMain.load(std::memory_order_relaxed), view);
  // the main's heartbeat: a main no longer processed (deleted but kept for
  // undo, track off) lets go of its outputs after kStaleBlocks (VoiceLinks.h)
  if (have && view.blocks == mSeenMainBlocks)
  {
    if (mStaleBlocks < puncher::kStaleBlocks) mStaleBlocks++;
  }
  else
  {
    mStaleBlocks = 0;
  }
  mSeenMainBlocks = view.blocks;
  const bool live = have && !view.bypassed && mStaleBlocks < puncher::kStaleBlocks &&
                    view.owner == mOutputLink.fedOwner.load(std::memory_order_acquire);
  if (live)
  {
    // what the main did since the last block; nothing for a main just
    // attached (detached, the runner released and waits for a restart)
    const bool attached = mOutputLive && view.owner == mSeenOwner;
    if (attached && (generation != mSeenLinkGeneration || view.panics != mSeenPanics))
      runner->RequestPanic();  // a new voice, or the main's panic: notes off, rejoin at a restart
    if (attached && view.queued != mSeenQueued)
      runner->QueueStep(static_cast<uint8_t>(view.queued & 0xFF), runner->Epoch());
    mSeenOwner = view.owner;
    mSeenPanics = view.panics;
    mSeenQueued = view.queued;
    runner->MirrorLive(view.live);
    runner->SetSendModulationCCs(view.sendModulation);
  }
  runner->SetArmed(live && view.armed);  // #472: an armed main's outputs go quiet too
  // #473: the main's own play, mirrored onto this runner's own clock. A run
  // the main started is seen in the block the main started it in when the
  // main processed first, else one block later (the offset README "Voice
  // outputs" states); the join gate then admits it, the main having
  // restarted at beat 0 too.
  if (live && view.ownPlaying && view.ownRuns != mSeenOwnRuns)
    runner->PlayOwn(view.ownFrom, view.ownTempo);
  else if (mSeenOwnPlaying && !(live && view.ownPlaying))
    runner->StopOwn();
  mSeenOwnRuns = live ? view.ownRuns : mSeenOwnRuns;
  mSeenOwnPlaying = live && view.ownPlaying;
  mSeenLinkGeneration = generation;
  mOutputLive = live;
  mOutputPlaying.store(live, std::memory_order_relaxed);
  runner->SetDetached(!live);
  runner->SetJoinGate(view.position, have);
  return runner->Process(mHostTime, frames, mOfflineThisBlock, out, capacity);
}

void PuncherDev::PublishMainMirror(bool bypassed)
{
  const uint64_t owner = mPublishOwner.load(std::memory_order_acquire);
  if (owner == 0) return;
  puncher::voicelinks::PublishMain(mInstanceNumber, owner, mRunner.PlayedLive(), mRunner.SendsModulation(),
                                   mRunner.PanicsApplied(),
                                   mRunner.QueuedApplied() << 8 | mRunner.LastQueuedStep(), bypassed,
                                   mPlayingThisBlock, mRunner.Armed(), mRunner.LastBlock(),
                                   mRunner.OwnPlaying(), mRunner.OwnRuns(), mRunner.OwnFrom(),
                                   mRunner.OwnTempo());
}
#endif

void PuncherDev::SetRole(bool voiceOutput, int main, int voice)
{
  namespace links = puncher::voicelinks;
  if (voiceOutput)
  {
    if (!mVoiceRunner)
    {
      mVoiceRunner = std::make_unique<puncher::EngineRunner>();
      mVoiceRunner->SetJoinAtRestart(true);
      mVoiceRunner->RequestReset(GetSampleRate());
      mOutputLink.runner = mVoiceRunner.get();
      links::AddOutput(&mOutputLink);
      mVoiceRunnerLive.store(mVoiceRunner.get(), std::memory_order_release);
    }
    if (mMainOwner)
    {
      // no output may link to an output: stop being a main first
      mPublishOwner.store(0, std::memory_order_release);
      links::ReleaseMain(mInstanceNumber, mMainOwner);
      mMainOwner = 0;
    }
    if (main == mInstanceNumber) main = 0;
    links::Link(&mOutputLink, main, voice);
  }
  else
  {
    if (mVoiceRunner) links::Link(&mOutputLink, 0, 0);
    if (!mMainOwner)
    {
      mMainOwner = links::ClaimMain(mInstanceNumber);
      mPublishOwner.store(mMainOwner, std::memory_order_release);
    }
  }
  mLinkMain.store(voiceOutput ? mOutputLink.main : 0, std::memory_order_relaxed);
  mLinkGeneration.fetch_add(1, std::memory_order_acq_rel);
  mRole.store(voiceOutput ? kRoleVoiceOutput : kRoleMain, std::memory_order_release);
  mRoleChanges++;
  PublishSavedState();  // the role is saved (VOUT), and a main republishes its document
}

puncher::OutputsInfo PuncherDev::OutputsNow() const
{
  namespace links = puncher::voicelinks;
  puncher::OutputsInfo info;
  info.instance = mInstanceNumber;
  info.voiceOutput = IsVoiceOutput();
  if (info.voiceOutput)
  {
    info.main = mOutputLink.main;
    info.voice = mOutputLink.voice;
    info.linkState = static_cast<int>(
      links::StateOf(info.main, mOutputLink.fedOwner.load(std::memory_order_acquire),
                     mOutputPlaying.load(std::memory_order_relaxed)));
  }
  else
  {
    info.linkedVoices = links::LinkedVoices(mInstanceNumber);
  }
  info.mains = links::Mains();
  return info;
}

void PuncherDev::ServiceOutputs()
{
  const puncher::OutputsInfo info = OutputsNow();
  if (info == mBridge.Outputs()) return;
  mBridge.SetOutputs(info);
  if (mBridge.Connected()) SendToEditor(mBridge.OutputsMessage());
}

// === Voice ports (#516) =====================================================
// The contract is in VoicePorts.h.

puncher::VoicePortsInfo PuncherDev::VoicePortsNow() const
{
  puncher::VoicePortsInfo info;
  info.available = mVoicePorts.Available();
  for (int v = 0; v < puncher::VoicePorts::kVoices; v++) info.voices[v] = mVoicePorts.Ports()[v];
  return info;
}

void PuncherDev::ServiceVoicePorts()
{
  const puncher::VoicePortsInfo info = VoicePortsNow();
  if (info == mBridge.VoicePorts()) return;
  mBridge.SetVoicePorts(info);
  if (mBridge.Connected()) SendToEditor(mBridge.VoicePortsMessage());
}

void PuncherDev::SyncVoiceChannels()
{
  // Byte v = voice v's channel, 0 for one the patch doesn't say. A channel
  // changing moves its CCs from the next block; the patch adopted at that same
  // block start plays on it.
  uint32_t channels = 0;
  const auto& patch = mBridge.Patch();
  if (patch.is_object())
  {
    const auto voices = patch.find("voices");
    if (voices != patch.end() && voices->is_array())
    {
      for (size_t v = 0; v < voices->size() && v < 4; v++)
      {
        const auto& voice = (*voices)[v];
        if (!voice.is_object()) continue;
        const auto channel = voice.find("channel");
        if (channel == voice.end() || !channel->is_number_integer()) continue;
        const int value = channel->get<int>();
        if (value >= 1 && value <= 16) channels |= static_cast<uint32_t>(value) << (8 * v);
      }
    }
  }
  mRunner.SetVoiceChannels(channels);
}

// === State chunk ============================================================
// The format and its invariants: StateChunk.h (#429). iPlug2 appends its own
// int32 bypass word after this chunk (IPlugVST3State). The threading rule is
// in PuncherDev.h ("Saved state"): SerializeState copies bytes the main
// thread published; UnserializeState prepares on the caller's thread (never
// the process thread: VST3 calls setState from the UI or a worker thread)
// and the bridge adopts on the main thread. Nothing waits for the webview.

bool PuncherDev::SerializeState(IByteChunk& chunk) const
{
  {
    std::lock_guard<std::mutex> lock(mSavedMutex);
    chunk.PutBytes(mSavedChunk.data(), static_cast<int>(mSavedChunk.size()));
  }
  mStateSaves.fetch_add(1, std::memory_order_relaxed);
  return true;
}

int PuncherDev::UnserializeState(const IByteChunk& chunk, int startPos)
{
  puncher::SavedState state;
  size_t consumed = 0;
  std::string error;
  auto prepared = std::make_unique<puncher::PreparedRestore>();
  const bool ok =
    startPos >= 0 && startPos <= chunk.Size() &&
    puncher::DecodeStateChunk(chunk.GetData() + startPos,
                              static_cast<size_t>(chunk.Size() - startPos), state, consumed,
                              error) &&
    puncher::PrepareRestore(state, *prepared, error);
  if (ok)
  {
    // The host parameters' values (#430), what the host reads back after a
    // setState (iPlug2's IPlugVST3State calls UpdateParams next). Atomic
    // stores, safe on the calling thread.
    for (uint32_t id = 0; id < puncher::kLiveParamCount; id++)
      GetParam(static_cast<int>(id))->Set(puncher::ControlPlain(prepared->controls, id));
    // #570: the patch settings are the document's; without one the patch,
    // and so they, stay as they are
    for (uint32_t id = puncher::kLiveParamCount; prepared->hasDocument && id < puncher::kHostParamCount; id++)
      GetParam(static_cast<int>(id))->Set(puncher::PatchParamPlain(prepared->document, id));
  }
  if (!ok)
  {
    // keep whatever state the instance has (the default for a fresh one)
    {
      std::lock_guard<std::mutex> lock(mSavedMutex);
      mLastStateError = error;
    }
    mStateRestoreFailures.fetch_add(1, std::memory_order_relaxed);
    mLastRestoreFailed = true;
    return -1;
  }
  {
    std::lock_guard<std::mutex> lock(mSavedMutex);
    mPendingRestore = std::move(prepared);
    // a getState before the main thread adopts it saves the restored state
    mSavedChunk = puncher::EncodeStateChunk(state);
    mLastStateError.clear();
  }
  if (OnMainThread()) ApplyPendingRestore();
  mStateRestores.fetch_add(1, std::memory_order_relaxed);
  mLastRestoreFailed = false;
  return startPos + static_cast<int>(consumed);
}

void PuncherDev::ApplyPendingRestore()
{
  std::unique_ptr<puncher::PreparedRestore> restore;
  {
    std::lock_guard<std::mutex> lock(mSavedMutex);
    restore = std::move(mPendingRestore);
  }
  if (!restore) return;
  std::vector<std::string> replies;
  if (!mBridge.Restore(*restore, replies))
  {
    std::lock_guard<std::mutex> lock(mSavedMutex);
    mLastStateError = "the engine could not adopt the restored state";
  }
  for (auto& reply : replies) SendToEditor(std::move(reply));
  // the restored role and link (VOUT, #464); a chunk without one is a main's
  SetRole(restore->voiceOutput, static_cast<int>(restore->outputMain), restore->outputVoice);
  ServiceOutputs();
  // #516: a chunk without VPRT clears them. The ports open off this thread.
  puncher::VoicePorts::Names ports;
  for (int v = 0; v < puncher::VoicePorts::kVoices; v++) ports[v] = restore->voicePorts[v];
  if (ports != mVoicePorts.Ports())
  {
    mVoicePorts.ChoosePorts(ports);
    mVoicePortChanges++;
  }
  ServiceVoicePorts();
  // #454: the saved size (or the default) for the editor's next opening. An
  // open window keeps the size it has: it is what the user sees, so it is
  // what the next save holds.
  if (mWebViewsOpen == 0)
  {
    int w = restore->editorWidth ? restore->editorWidth : PLUG_WIDTH;
    int h = restore->editorHeight ? restore->editorHeight : PLUG_HEIGHT;
    ConstrainEditorResize(w, h);
    if (w != GetEditorWidth() || h != GetEditorHeight())
    {
      SetEditorSize(w, h);
      mEditorSizeChanges++;
    }
  }
  PublishSavedState();
}

void PuncherDev::PublishSavedState()
{
  // Main thread. Only after a change: building the document text of a big
  // patch costs a few milliseconds.
  const auto& c = mBridge.Counters();
  if (mPublishedOnce && mBridge.Revision() == mPublishedRevision &&
      c.accepted == mPublishedAccepted && c.restores == mPublishedRestores &&
      mBridge.RuntimeChanges() == mPublishedRuntime && c.hostChanges == mPublishedHostChanges &&
      mRoleChanges == mPublishedRoleChanges && mVoicePortChanges == mPublishedVoicePortChanges &&
      mEditorSizeChanges == mPublishedEditorSizeChanges && c.bindingChanges == mPublishedBindings)
    return;
  mPublishedBindings = c.bindingChanges;
  mPublishedEditorSizeChanges = mEditorSizeChanges;
  mPublishedVoicePortChanges = mVoicePortChanges;
  mPublishedRoleChanges = mRoleChanges;
  mPublishedHostChanges = c.hostChanges;
  mPublishedOnce = true;
  mPublishedRevision = mBridge.Revision();
  mPublishedAccepted = c.accepted;
  mPublishedRestores = c.restores;
  mPublishedRuntime = mBridge.RuntimeChanges();
  puncher::SavedState state = mBridge.Save();
  state.voiceOutput = IsVoiceOutput();
  state.outputMain = static_cast<uint32_t>(state.voiceOutput ? mOutputLink.main : 0);
  state.outputVoice = static_cast<uint8_t>(state.voiceOutput ? mOutputLink.voice : 0);
  for (int v = 0; v < puncher::VoicePorts::kVoices; v++) state.voicePorts[v] = mVoicePorts.Ports()[v];
  // #454: only a size the host changed; the default writes no section
  if (GetEditorWidth() != PLUG_WIDTH || GetEditorHeight() != PLUG_HEIGHT)
  {
    state.editorWidth = static_cast<uint16_t>(GetEditorWidth());
    state.editorHeight = static_cast<uint16_t>(GetEditorHeight());
  }
  SyncVoiceChannels();  // every change of the patch comes through here
  // a main's voice outputs play its document (#464); unchanged, nothing is sent
  if (mMainOwner)
    puncher::voicelinks::PublishDocument(mInstanceNumber, mMainOwner, state.document, state.seed);
  std::vector<uint8_t> bytes = puncher::EncodeStateChunk(state);
  std::lock_guard<std::mutex> lock(mSavedMutex);
  if (!mPendingRestore) mSavedChunk = std::move(bytes);
}

#ifdef VST3_API
Steinberg::tresult PLUGIN_API PuncherDev::initialize(Steinberg::FUnknown* context)
{
  const Steinberg::tresult result = Plugin::initialize(context);
  // #570: the CC parameters exist only so IMidiMapping can hand CCs to the
  // plug-in (a DAW sends a track's CCs no other way); iPlug2 lists them with
  // no flags. Hidden, a host shows the 13 host parameters, not 2,080 more.
  for (Steinberg::int32 i = 0; result == Steinberg::kResultOk && i < parameters.getParameterCount(); i++)
  {
    Steinberg::Vst::Parameter* p = parameters.getParameterByIndex(i);
    if (p && p->getInfo().id >= static_cast<Steinberg::Vst::ParamID>(kMIDICCParamStartIdx))
      p->getInfo().flags |= Steinberg::Vst::ParameterInfo::kIsHidden;
  }
  // Voice buses (VoiceBuses.h), after iPlug2's "MIDI Output": the same bus
  // type and flags as it, which Live 11 was seen to list as one output and
  // leave inactive (README "Voice outputs").
  if (result == Steinberg::kResultOk)
  {
    static const Steinberg::Vst::TChar* const kNames[puncher::kVoiceBuses] = {
      STR16("Voice 1"), STR16("Voice 2"), STR16("Voice 3"), STR16("Voice 4")};
    for (const Steinberg::Vst::TChar* name : kNames) addEventOutput(name, VST3_NUM_MIDI_OUT_CHANS);
  }
  return result;
}

Steinberg::tresult PLUGIN_API PuncherDev::setState(Steinberg::IBStream* pState)
{
  mLastRestoreFailed = true;  // stays true if UnserializeState never runs
  const Steinberg::tresult result = Plugin::setState(pState);
  return mLastRestoreFailed ? Steinberg::kResultFalse : result;
}
#endif

// === Main thread: editor, status, report ====================================

void PuncherDev::OnUIOpen()
{
  Plugin::OnUIOpen();
  mEditorOpen = true;
  mEditorOpenCount++;
  mLastPushMs = 0;  // push a status at the next idle tick
}

void PuncherDev::OnUIClose()
{
  mEditorOpen = false;
  Plugin::OnUIClose();
}

void PuncherDev::OnParentWindowResize(int width, int height)
{
  // The pinned iPlug2's WebViewEditorDelegate resizes the webview here but
  // never records the size (EditorResizeFromUI with no platform resize
  // returns early), so VST3 getSize reported 1024x720 on every reopen
  // (#454, Live 11 L9 E4). Record it, within config.h's limits; the next
  // idle tick saves it (OnIdle republishes only after a change).
  Plugin::OnParentWindowResize(width, height);
  // iPlug2 just sized the webview to width x height times the window's DPI
  // scale; a host whose sizes are already in pixels (FL Studio) gets a page
  // drawn past the window. Back to the window's own size.
  mFitWidth = mFitHeight = 0;
  FitWebView();
  int w = width;
  int h = height;
  ConstrainEditorResize(w, h);
  if (w == GetEditorWidth() && h == GetEditorHeight()) return;
  SetEditorSize(w, h);
  mEditorSizeChanges++;
}

void* PuncherDev::OpenWindow(void* pParent)
{
  mWebViewsOpen++;
  mWebViewsOpened++;
  NewScriptGeneration();
  mOutbox.Reset();
  mEditorParent = pParent;
  mEditorThreadId = CurrentThreadId();
  mFitWidth = mFitHeight = 0;
  void* const view = Plugin::OpenWindow(pParent);
  // before the webview exists: its creation then uses these bounds, where
  // iPlug2 alone leaves them unset until the host's first onSize
  FitWebView();
  // Idle on this thread unless iPlug2's timer already ticks here (IdlePump.h).
  // When that timer's first tick is still to come, the pump starts anyway
  // and PumpTick stands down once it has.
  const bool timerHere = mTimerTicks > 0 && mTimerThreadId == mEditorThreadId;
  if (!timerHere && !mIdlePump.OnOwnThread())
    mIdlePump.Start([this]() { PumpTick(); }, IDLE_TIMER_RATE);
  return view;
}

uint32_t PuncherDev::CurrentThreadId() { return static_cast<uint32_t>(GetCurrentThreadId()); }

void PuncherDev::PumpTick()
{
  // iPlug2's own timer is alive on this thread: it does the idle work
  if (mTimerTicks > 0 && mTimerThreadId == CurrentThreadId()) return;
  mPumpTicks++;
  mInPumpTick = true;
  OnIdle();
  mInPumpTick = false;
}

void PuncherDev::FitWebView()
{
  const HWND parent = static_cast<HWND>(mEditorParent);
  if (!parent) return;
  RECT client = {};
  GetClientRect(parent, &client);
  if (client.right <= 0 || client.bottom <= 0)
  {
    // the host hasn't sized its window yet: the size getSize reports, as
    // iPlug2 would set it; the next idle tick fits the real one
    if (mFitWidth == 0 && mFitHeight == 0)
      SetWebViewBounds(0, 0, static_cast<float>(GetEditorWidth()), static_cast<float>(GetEditorHeight()));
    return;
  }
  if (client.right == mFitWidth && client.bottom == mFitHeight) return;
  mFitWidth = client.right;
  mFitHeight = client.bottom;
  mWebViewFits++;
  // SetWebViewBounds multiplies by this scale; the client size is in pixels
  const float scale = GetScaleForHWND(parent);
  SetWebViewBounds(0, 0, static_cast<float>(mFitWidth) / scale, static_cast<float>(mFitHeight) / scale);
}

void PuncherDev::CloseWindow()
{
  // the page is gone: its session ends, and nothing queued for it is sent
  // to the next one (which starts over with hello/ready)
  mBridge.Disconnect();  // cuts an audition's sound too (#466)
  ReleaseAuditionBuffer();
  mOutbox.Reset();
  mEditorOpen = false;
  if (mWebViewsOpen > 0) mWebViewsOpen--;
  mEditorView = EditorView::None;
  mEditorParent = nullptr;
  Plugin::CloseWindow();
}

std::string PuncherDev::StatusJson() const
{
  const auto& s = mStats;
  const auto r = [](const std::atomic<uint64_t>& a) {
    return static_cast<unsigned long long>(a.load(std::memory_order_relaxed));
  };
  WDL_String host;
  GetRawHostStr(host);
  WDL_String dataDir;
  PuncherWebViewUserDataFolder(dataDir);
  const uint32_t seen = s.contextStateSeen.load(std::memory_order_relaxed);
  const uint32_t latest = s.contextStateLatest.load(std::memory_order_relaxed);
  std::string stateError;  // the last refused restore (#429), empty after a good one
  {
    std::lock_guard<std::mutex> lock(mSavedMutex);
    stateError = mLastStateError.substr(0, 300);
  }

  char buf[4096];
  snprintf(buf, sizeof(buf),
    "{\"build\":\"%s\",\"audioOutputs\":%d,\"host\":\"%s\",\"sampleRate\":%.0f,"
    "\"blockSize\":%d,\"maxBlockSize\":%d,"
    "\"processCalls\":%llu,\"callsPlaying\":%llu,\"callsStopped\":%llu,"
    "\"callsNoContext\":%llu,\"callsZeroFrames\":%llu,"
    "\"flagsLatest\":\"%s\",\"flagsSeen\":\"%s\","
    "\"tempo\":%.3f,\"timeSig\":\"%d/%d\",\"ppq\":%.3f,\"bar\":%.3f,"
    "\"cycle\":\"%.3f..%.3f\",\"projectTimeSamples\":%lld,"
    "\"notesOn\":%llu,\"notesOff\":%llu,\"ccs\":%llu,\"pitchBends\":%llu,"
    "\"aftertouches\":%llu,\"midiIn\":%llu,\"skippedSteps\":%llu,"
    "\"editorOpens\":%d,\"stateSaves\":%d,\"stateRestores\":%d,"
    "\"stateRestoreFailures\":%d,\"stateError\":\"%s\",\"webviewUserData\":\"%s\",\"report\":\"%s\"}",
    PUNCHER_BUILD_COMMIT, MaxNChannels(ERoute::kOutput), JsonEscape(host.Get()).c_str(),
    GetSampleRate(), s.lastBlockSize.load(), s.maxBlockSize.load(),
    r(s.processCalls), r(s.callsPlaying), r(s.callsStopped), r(s.callsNoContext),
    r(s.callsZeroFrames), FlagList(latest).c_str(), FlagList(seen).c_str(),
    s.tempo.load(), s.timeSigNumerator.load(), s.timeSigDenominator.load(),
    s.ppqPosition.load(), s.barPosition.load(), s.cycleStart.load(), s.cycleEnd.load(),
    static_cast<long long>(s.projectTimeSamples.load()),
    r(s.notesOn), r(s.notesOff), r(s.ccs), r(s.pitchBends), r(s.aftertouches),
    r(s.midiIn), r(s.skippedSteps), mEditorOpenCount, mStateSaves.load(),
    mStateRestores.load(), mStateRestoreFailures.load(), JsonEscape(stateError.c_str()).c_str(),
    JsonEscape(dataDir.Get()).c_str(), JsonEscape(mReportPath.c_str()).c_str());
  // EngineRunner's transport counters (#427): what the host's transport did,
  // as the plug-in saw it (L7 evidence for loops and jumps; L8 for offline)
  std::string out = buf;
  const auto& e = mRunner.Stats();
  snprintf(buf, sizeof(buf),
    ",\"offline\":%d,\"engineStarts\":%llu,\"restartsUnseeded\":%llu,"
    "\"transportStops\":%llu,"
    "\"seeks\":%llu,\"loopWraps\":%llu,\"loopJumps\":%llu,\"prerollBlocks\":%llu,"
    "\"tempoMissingBlocks\":%llu,\"derivedPositionBlocks\":%llu,\"overloadBlocks\":%llu,"
    "\"lateEvents\":%llu,\"forcedNoteOffs\":%llu,\"engineErrors\":%llu}",
    s.offline.load() ? 1 : 0, r(e.starts), r(e.restartsUnseeded), r(e.stops), r(e.seeks),
    r(e.loopWraps), r(e.loopJumps), r(e.prerollBlocks), r(e.tempoMissingBlocks),
    r(e.derivedPositionBlocks), r(e.overloadBlocks), r(e.lateEvents), r(e.forcedNoteOffs),
    r(e.engineErrors));
  out.pop_back();  // the first part's closing brace
  out += buf;
  // Host MIDI (#428). ccNumbersSent lists every CC number the plug-in sent,
  // so the L4 rows can compare it with what reaches track B's monitor;
  // the message types sent are notesOn/notesOff/ccs/pitchBends/aftertouches.
  std::string ccs;
  for (int n = 0; n < 128; n++)
  {
    if (!(e.ccNumbersSent[n >> 5].load(std::memory_order_relaxed) & (1u << (n & 31)))) continue;
    if (!ccs.empty()) ccs += ' ';
    ccs += std::to_string(n);
  }
  snprintf(buf, sizeof(buf),
    ",\"ccNumbersSent\":\"%s\",\"allNotesOffSent\":%llu,\"dedupedNoteOns\":%llu,\"retriggers\":%llu,"
    "\"orphanNoteOffs\":%llu,\"filteredEvents\":%llu,\"inputNotes\":%llu,\"inputCCs\":%llu,"
    "\"inputNotesStopped\":%llu,\"inputNotesPlaying\":%llu,\"inputIgnored\":%llu,\"inputOverflow\":%llu,\"inputDiscarded\":%llu,\"inputUndelivered\":%llu,"
    "\"auditionsStarted\":%llu,\"auditionsRefused\":%llu,\"auditionsEnded\":%llu,"
    "\"paramChanges\":%llu,\"paramSplits\":%llu,\"paramLate\":%llu,\"hostGestures\":%llu}",
    ccs.c_str(), r(e.allNotesOffSent), r(e.dedupedNoteOns), r(e.retriggers), r(e.orphanNoteOffs),
    r(e.filteredEvents), r(e.inputNotes), r(e.inputCCs), r(e.inputNotesStopped), r(e.inputNotesPlaying), r(e.inputIgnored), r(e.inputOverflow),
    r(e.inputDiscarded), static_cast<unsigned long long>(mInputUndelivered), r(e.auditionsStarted),
    r(e.auditionsRefused), r(e.auditionsEnded), r(e.paramChanges), r(e.paramSplits), r(e.paramLate),
    static_cast<unsigned long long>(mHostGestures));
  out.pop_back();
  return out + buf;
}

std::string PuncherDev::ReportText() const
{
  // Same fields as the status page, one "key: value" per line, so a user can
  // paste the file into the qualification results. Counters only grow, so
  // the newest file is the whole story for the session.
  std::string json = StatusJson();
  std::string out = "Puncher (dev) host report, instance " + std::to_string(mInstanceNumber) +
                    " (#422; plugin/qualification/)\n";
  // flatten {"k":v,...} into "k: v" lines
  bool inString = false;
  std::string line;
  for (size_t i = 1; i + 1 < json.size(); i++)
  {
    const char c = json[i];
    if (inString && c == '\\') { line += json[++i]; continue; }  // JsonEscape's \\ and \"
    if (c == '"') { inString = !inString; continue; }
    if (!inString && c == ',') { out += line + "\n"; line.clear(); continue; }
    if (!inString && c == ':') { line += ": "; continue; }
    line += c;
  }
  out += line + "\n";
  // Voice buses (VoiceBuses.h): what the host did with each event output
  for (int v = 0; v < puncher::kVoiceBuses; v++)
    out += "voiceBus" + std::to_string(v + 1) + ": active " +
           (mBusStats.active[v].load(std::memory_order_relaxed) ? "yes" : "no") + ", activated " +
           std::to_string(mBusStats.activations[v].load(std::memory_order_relaxed)) + " times, events " +
           std::to_string(mBusStats.events[v].load(std::memory_order_relaxed)) + "\n";
  out += "voiceBusDropped: " + std::to_string(mBusStats.dropped.load(std::memory_order_relaxed)) + "\n";
  // Idle and the editor window (IdlePump.h, FitWebView): which timer runs
  // OnIdle and on which thread, against where the host made the instance
  // and opened its editor
  // yes/no, not counts: the file is rewritten only when its text changes
  out += std::string("idle: iPlug2 timer ") + (mTimerTicks > 0 ? "yes" : "no") + ", pump " +
         (mPumpTicks > 0 ? "yes" : "no") + "\n";
  out += "threads: created " + std::to_string(mCreatedThreadId) + ", editor " +
         std::to_string(mEditorThreadId) + ", idle " +
         std::to_string(mMainThreadId.load(std::memory_order_relaxed)) + "\n";
  out += "webViewFit: " + std::to_string(mFitWidth) + "x" + std::to_string(mFitHeight) + ", fits " +
         std::to_string(mWebViewFits) + "\n";
  out += mVoicePorts.ReportLines();
  return out;
}

void PuncherDev::WriteReport(const std::string& text)
{
  const int size = MultiByteToWideChar(CP_UTF8, 0, mReportPath.c_str(), -1, nullptr, 0);
  std::wstring wide(size > 0 ? size - 1 : 0, L'\0');
  if (size > 1)
    MultiByteToWideChar(CP_UTF8, 0, mReportPath.c_str(), -1, wide.data(), size);
  FILE* f = _wfopen(wide.c_str(), L"wb");
  if (!f) return;
  fwrite(text.data(), 1, text.size(), f);
  fclose(f);
}

void PuncherDev::OnIdle()
{
  // where the main thread is, and which timer is doing the work (IdlePump.h)
  const uint32_t thread = CurrentThreadId();
  mMainThreadId.store(thread, std::memory_order_relaxed);
  mIdleTicks++;
  if (!mInPumpTick)
  {
    mTimerTicks++;
    mTimerThreadId = thread;
  }
  // a host that resizes its window without telling the view (or tells it
  // before resizing): the webview follows within a tick
  if (mEditorParent) FitWebView();
  ApplyPendingRestore();  // a restore the host made off the main thread (#429)
  const uint64_t now = NowMs();
  // frees what the process thread retired, with the editor closed too;
  // playback never depends on it
  mRunner.Service();
  SyncAuditionRate();
  mAuditionSound.Service();  // #466
  if (mVoiceRunner) puncher::voicelinks::ServiceOutput(&mOutputLink);  // #464
  ServiceOutputs();
  mVoicePorts.Service(now);  // #516: never waits for WinMM
  ServiceVoicePorts();
  // the saved runtime: an export from the engine the runner lends while
  // the host is stopped, then what a getState saves (#429)
  if (mBridge.ServiceRuntime()) PublishSavedState();
  // #454: a resize, saved at most once a tick however fast the host sends them
  if (mEditorSizeChanges != mPublishedEditorSizeChanges) PublishSavedState();
  {
    // host automation into the controls, the editor and the saved state
    std::vector<std::string> controls;
    ServiceHostParameters(controls);
    ServiceGestures(now, controls);  // #570: patch settings, CC bindings, gesture spans
    for (auto& message : controls) SendToEditor(std::move(message));
  }
#ifdef WEBVIEW_EDITOR_DELEGATE
#ifndef PUNCHER_RELEASE_BUILD
  if (mEditorView == EditorView::StatusPage && mEditorOpen && now - mLastPushMs >= 250)
  {
    mLastPushMs = now;
    const std::string js = "window.puncherStatus && window.puncherStatus(" + StatusJson() + ")";
    EvaluateJavaScript(js.c_str());
  }
#endif
  // host MIDI input: to the editor's recorder; with no editor, held while
  // the recorder is armed, else dropped (TakeInputMessages). A probe-driven
  // bridge (connected, no webview) drains it itself.
  if (mEditorView == EditorView::Bundle || !mBridge.Connected())
  {
    SyncBridgeEpoch();
    for (auto& message : TakeInputMessages()) SendToEditor(std::move(message));
  }
  if (mEditorView == EditorView::Bundle && mBridge.Connected())
  {
    SyncBridgeEpoch();
    FlushEditorOutbox();
    // Snapshots are skipped, never queued, while the webview is behind: a
    // stalled page must not build a backlog, and the next one is newer.
    const bool caughtUp = mOutbox.Empty() && mScriptsInFlight->load() == 0;
    if (caughtUp && now - mLastTransportMs >= 33)  // at most ~30 a second
    {
      mLastTransportMs = now;
      std::string transport = TransportSnapshot();
      if (transport != mLastTransport)  // only on change
      {
        mLastTransport = transport;
        SendToEditor(std::move(transport));
      }
    }
    if (caughtUp && now - mLastDiagnosticsMs >= 1000)
    {
      mLastDiagnosticsMs = now;
      const auto r = [](const std::atomic<uint64_t>& a) {
        return static_cast<double>(a.load(std::memory_order_relaxed));
      };
      const auto& c = mBridge.Counters();
      const auto& e = mRunner.Stats();
      // counted on the process thread, reported here (EngineRunner.h)
      SendToEditor(mBridge.DiagnosticsMessage({
        {"processCalls", r(mStats.processCalls)},
        {"notesOn", r(mStats.notesOn)},
        {"notesOff", r(mStats.notesOff)},
        {"midiIn", r(mStats.midiIn)},
        {"engineStarts", r(e.starts)},
        {"restartsUnseeded", r(e.restartsUnseeded)},
        {"overloadBlocks", r(e.overloadBlocks)},
        {"lateEvents", r(e.lateEvents)},
        {"forcedNoteOffs", r(e.forcedNoteOffs)},
        {"adoptionsDeferred", r(e.adoptionsDeferred)},
        {"engineErrors", r(e.engineErrors)},
        {"bridgeAccepted", static_cast<double>(c.accepted)},
        {"bridgeRejected", static_cast<double>(c.rejected)},
        {"bridgeResyncs", static_cast<double>(c.resyncs)},
        {"outboxDropped", static_cast<double>(mOutbox.Dropped())},
      }));
    }
  }
#endif
  if (now - mLastReportMs >= 1000)
  {
    mLastReportMs = now;
    std::string text = ReportText();
    if (text != mLastReport)
    {
      WriteReport(text);
      mLastReport = std::move(text);
    }
  }
  // Last, as it is modal until the drop: a step dragged out (FileDrag.h),
  // from this timer rather than OnMessageFromWebView (WebView2 doesn't
  // support a nested message loop in its event handlers). The host keeps
  // pumping inside DoDragDrop's loop, so OnIdle and the webview carry on.
  puncher::DragFile drag;
  if (mBridge.TakeDrag(drag)) puncher::DragFileOut(LocalDataDir(L"drag"), drag.name, drag.bytes);
}

// === Main thread: editor bridge =============================================
// The transport between the webview and EditorBridge. Wire format: see
// app/src/plugin/webviewBridge.ts. Everything here runs on the main thread
// (WebView2 delivers messages there); the process thread is never touched.

namespace {
// Behind = more than this many ExecuteScript calls unfinished; then state
// messages queue in mOutbox (bounded) and snapshots are skipped.
constexpr int kMaxScriptsInFlight = 16;
}  // namespace

void PuncherDev::NewScriptGeneration()
{
  // A fresh counter, not a reset of the shared one: completions of the old
  // page's scripts still hold the old counter, and decrementing this one
  // would count the new page's scripts as delivered.
  mScriptsInFlight = std::make_shared<std::atomic<int>>(0);
}

std::string PuncherDev::EditorIndexPath() const
{
  WDL_String path;
  BundleResourcePath(path, gHINSTANCE);  // the bundle's Contents/Resources folder
  path.Append("web\\index.html");
  return path.Get();
}

void PuncherDev::SyncBridgeEpoch()
{
  mBridge.SetEpoch(mRunner.Epoch());
}

std::string PuncherDev::TransportSnapshot() const
{
  const auto& e = mRunner.Stats();
  puncher::TransportDisplay display;
  display.tempo = mStats.tempo.load(std::memory_order_relaxed);
  display.dots = e.dotsValid.load(std::memory_order_relaxed);
  const uint32_t voice = e.voiceDots.load(std::memory_order_relaxed);
  const uint32_t reached = e.playingDots.load(std::memory_order_relaxed);
  for (int v = 0; v < 4; v++)
  {
    display.voiceDots[v] = static_cast<uint8_t>(voice >> (8 * v));
    display.playingDots[v] = static_cast<uint8_t>(reached >> (8 * v));
  }
  // the MIDI audition, or its sound (#466), which rings past the step
  display.auditioning = e.auditioning.load(std::memory_order_relaxed) || mAuditionSound.Active();
  display.sampleRate = mSampleRate.load(std::memory_order_relaxed);
  display.stepBeat = e.stepBeat.load(std::memory_order_relaxed);
  display.meterNumerator = e.meterNumerator.load(std::memory_order_relaxed);
  display.meterDenominator = e.meterDenominator.load(std::memory_order_relaxed);
  display.meterAnchor = e.meterAnchor.load(std::memory_order_relaxed);
  display.meterBar = e.meterBar.load(std::memory_order_relaxed);
  // The position and the stamp of the block that stored it, read as a pair:
  // a block landing between the two loads changes the stamp, so reread. Three
  // tries; a torn pair after that is off by one block (~10 ms).
  double ppq = 0.;
  int64_t stamp = 0;
  for (int tries = 0; tries < 3; tries++)
  {
    stamp = mStats.ppqStampUs.load(std::memory_order_acquire);
    ppq = mStats.ppqPosition.load(std::memory_order_relaxed);
    if (stamp == mStats.ppqStampUs.load(std::memory_order_acquire)) break;
  }
  display.ageMs = stamp > 0 ? static_cast<double>(NowUs() - stamp) / 1000. : 0.;
  // No kCycleValid in any Live 11 host-report capture, so a loop there reaches
  // the editor as a seek (a new epoch); this is for hosts that report one.
  const uint32_t flags = mStats.contextStateLatest.load(std::memory_order_relaxed);
  constexpr uint32_t kLoop = Steinberg::Vst::ProcessContext::kCycleValid |
                             Steinberg::Vst::ProcessContext::kCycleActive;
  display.cycle = (flags & kLoop) == kLoop;
  display.cycleStart = mStats.cycleStart.load(std::memory_order_relaxed);
  display.cycleEnd = mStats.cycleEnd.load(std::memory_order_relaxed);
  // #472: armed, the sequence isn't playing whatever the host does, so the
  // editor shows no playhead or arc and records as it does while stopped
  // #473: the sequence plays when the host does or on its own clock; its
  // position and tempo are then own play's (stored by process())
  display.hostPlaying = mStats.playing.load(std::memory_order_relaxed);
  const bool own = e.ownPlaying.load(std::memory_order_relaxed);
  if (own) display.tempo = e.ownTempo.load(std::memory_order_relaxed);
  return mBridge.TransportMessage((display.hostPlaying || own) && !mBridge.Recording().armed,
                                  e.step.load(std::memory_order_relaxed), ppq, display);
}

std::vector<std::string> PuncherDev::TakeInputMessages()
{
  std::vector<std::string> messages;
  // Armed with no editor connected (closed, or still loading): the take
  // waits in EngineRunner's input ring for the next editor, which re-arms
  // from ready.recording before this input reaches it. The ring is fixed
  // (kInputRing); once full, the process thread counts inputOverflow and
  // drops, never blocking. Nothing reaches the saved state until an editor
  // records it (README "Host MIDI": a project saved first loses the take).
  if (!mBridge.Connected() && mBridge.Recording().armed) return messages;
  puncher::InputEvent batch[puncher::EditorBridge::kMaxInputBatch];
  size_t count = 0;
  puncher::InputEvent event;
  while (mRunner.PopInput(event))
  {
    if (!mBridge.Connected())
    {
      mInputUndelivered++;
      continue;
    }
    batch[count++] = event;
    if (count == puncher::EditorBridge::kMaxInputBatch)
    {
      messages.push_back(mBridge.InputMessage(batch, count));
      count = 0;
    }
  }
  if (count > 0) messages.push_back(mBridge.InputMessage(batch, count));
  return messages;
}

void PuncherDev::ServiceHostParameters(std::vector<std::string>& out)
{
  puncher::LiveControls played;
  uint32_t fields = 0;
  if (mRunner.TakeHostChanges(played, fields) && mBridge.AdoptHostControls(played, fields, out))
    PublishSavedState();
}

void PuncherDev::SendHostGestures(uint32_t edited)
{
  // Only editor changes get here (EditorBridge::TakeEditedParams), never
  // host automation, so a value the host sent is never performed back to
  // it. The host may echo this one through the parameter queue; the process
  // thread applies the same value and the bridge, seeing no difference,
  // sends the editor nothing: no loop. While the editor's pointer is down
  // (#570) the gesture stays open across edits until it goes up.
  puncher::HostGestures::Calls calls;
  bool down = false;
  if (mBridge.TakePointer(down)) mGestures.Pointer(down, calls);
  PlayGestures(calls, nullptr);
  calls = {};
  mGestures.EditorEdits(edited, calls);
  PlayGestures(calls, nullptr);
}

void PuncherDev::SyncHostParams(uint32_t ids)
{
  if (!ids) return;
  for (uint32_t id = 0; id < puncher::kHostParamCount; id++)
  {
    if (!(ids & (1u << id))) continue;
    const double normalized = puncher::ParamNormalized(id, mBridge.ParamPlain(id));
    GetParam(static_cast<int>(id))->SetNormalized(normalized);
#ifdef VST3_API
    SetVST3ParamNormalized(static_cast<int>(id), normalized);
#endif
  }
#ifdef VST3_API
  // the host rereads the values: no edit, so nothing is recorded or undone
  if (Steinberg::FUnknownPtr<Steinberg::Vst::IComponentHandler> handler{componentHandler})
    handler->restartComponent(Steinberg::Vst::kParamValuesChanged);
#endif
}

void PuncherDev::PlayGestures(const puncher::HostGestures::Calls& calls, const int* plain)
{
  using Kind = puncher::HostGestures::Kind;
  for (int i = 0; i < calls.count; i++)
  {
    const uint32_t id = calls.list[i].id;
    const int idx = static_cast<int>(id);
    switch (calls.list[i].kind)
    {
      case Kind::Begin:
        BeginInformHostOfParamChange(idx);
        mHostGestures++;
        break;
      case Kind::Perform:
        // sets iPlug2's and VST3's value and performs the edit (IPlugAPIBase's
        // SendParameterValueFromUI calls InformHostOfParamChange): one perform
        SendParameterValueFromUI(idx, puncher::ParamNormalized(id, plain ? plain[id] : mBridge.ParamPlain(id)));
        break;
      case Kind::End:
        EndInformHostOfParamChange(idx);
        break;
    }
  }
}

void PuncherDev::ServiceGestures(uint64_t nowMs, std::vector<std::string>& out)
{
  // a pointer that went up with no message after it (a disconnect, a hello)
  SendHostGestures(0);
  // the host's automation of the patch settings: patch edits, no gesture
  int plain[puncher::kHostParamCount] = {};
  const uint32_t settings = mHostSettingMask.exchange(0, std::memory_order_acq_rel);
  for (uint32_t id = puncher::kLiveParamCount; settings && id < puncher::kHostParamCount; id++)
    plain[id] = mHostSettingPlain[id].load(std::memory_order_relaxed);
  if (settings && mBridge.AdoptHostSettings(settings, plain, out)) PublishSavedState();
  // a learned CC (bindCC), then what bound CCs moved: a control the process
  // thread already plays (its `controls` follow as host automation's do), a
  // patch setting edited here; both told to the host as a gesture
  if (mBridge.ServiceCcBindings(out)) PublishSavedState();
  int moved[puncher::kHostParamCount] = {};
  const uint32_t movedMask = mCcBindings.TakeMoved(moved);
  if ((movedMask & ~puncher::kParamFields) && mBridge.AdoptHostSettings(movedMask, moved, out))
    PublishSavedState();
  puncher::HostGestures::Calls calls;
  mGestures.CcMoves(movedMask, nowMs, calls);
  PlayGestures(calls, moved);
  calls = {};
  mGestures.Tick(nowMs, calls);
  PlayGestures(calls, nullptr);
}

void PuncherDev::OnMessageFromWebView(const char* json)
{
  // Never iPlug2's base handler directly: it reads fields with throwing
  // nlohmann accessors, so a malformed message would throw through a COM
  // callback into the host. HandleEditorText checks first.
  if (!json || mEditorView != EditorView::Bundle) return;
  std::vector<std::string> replies;
  HandleEditorText(json, strlen(json), replies);
  for (auto& reply : replies) SendToEditor(std::move(reply));
  // A dragged step (`dragMidi`) waits for OnIdle: DoDragDrop's modal loop
  // must never run inside this WebView2 event handler, which WebView2
  // doesn't support (its threading model, "Reentrancy").
}

bool PuncherDev::OnCanNavigateToURL(const char* url)
{
  // Native privileges (the bridge) only for bundled content: the editor's
  // virtual host, or the inline status page. No other page may load.
  if (!url) return false;
#ifndef PUNCHER_RELEASE_BUILD
  if (mEditorView == EditorView::StatusPage)
    return strncmp(url, "data:", 5) == 0 || strcmp(url, "about:blank") == 0;
#endif
  return strncmp(url, "https://iplug.example/", 22) == 0;
}

void PuncherDev::HandleEditorText(const char* text, size_t length, std::vector<std::string>& out)
{
  using puncher::Json;
  SyncBridgeEpoch();
  SyncAuditionRate();  // a chunk is checked against the host's rate (#466)
  mAuditionSound.Service();  // and against an audition already over
  ApplyPendingRestore();  // editor messages build on the restored state (#429)
  const Json noRequest;
  Json envelope;
  const char* code = nullptr;
  if (!puncher::EditorBridge::ParseBounded(std::string_view(text, length), envelope, code))
  {
    out.push_back(mBridge.Error(noRequest, code,
      strcmp(code, "limit") == 0 ? "The message is over the size or nesting limit"
                                 : "The message is not JSON"));
    return;
  }
  if (!envelope.is_object()) return;
  const auto msg = envelope.find("msg");
  if (msg == envelope.end() || !msg->is_string()) return;
  if (*msg == "PNCH")
  {
    const auto body = envelope.find("body");
    if (body == envelope.end())
    {
      out.push_back(mBridge.Error(noRequest, "malformed", "The message has no body"));
      return;
    }
    mBridge.SetOutputs(OutputsNow());  // what a `ready` carries (#464)
    mBridge.SetVoicePorts(VoicePortsNow());  // and #516
    mBridge.Receive(*body, out);
    // #472: armed, the sequence stays silent (EngineRunner::SetArmed)
    mRunner.SetArmed(mBridge.Recording().armed);
    puncher::OutputRequest request;
    if (mBridge.TakeOutputRequest(request))
    {
      SetRole(request.voiceOutput, request.main, request.voice);
      // after the ack: the editor switches to what it asked for
      mBridge.SetOutputs(OutputsNow());
      if (mBridge.Connected()) out.push_back(mBridge.OutputsMessage());
    }
    puncher::VoicePortRequest portRequest;
    if (mBridge.TakeVoicePortRequest(portRequest))
    {
      mVoicePorts.ChoosePort(portRequest.voice, portRequest.port);
      mVoicePortChanges++;
      // after the ack, as `outputs`: native's answer to what the editor asked
      mBridge.SetVoicePorts(VoicePortsNow());
      if (mBridge.Connected()) out.push_back(mBridge.VoicePortsMessage());
    }
    if (mBridge.TakeVoicePortRefresh()) mVoicePorts.Refresh();
    SendHostGestures(mBridge.TakeEditedParams());  // #430: Live records these
    SyncHostParams(mBridge.TakeSyncedParams());    // #570: values only, no gesture
    PublishSavedState();  // what a getState saves now (#429)
    // not body->value("type", ""): it throws when type isn't a string
    bool hello = false;
    if (body->is_object())
    {
      const auto type = body->find("type");
      hello = type != body->end() && type->is_string() && *type == "hello";
    }
    if (mBridge.Connected() && hello)
    {
      // a new page: nothing in flight belongs to it
      mOutbox.Reset();
      NewScriptGeneration();
      mLastTransport.clear();
      mEditorOpen = true;
      PostAuditionBuffer();  // #466: the page writes audition chunks into it
    }
    if (mBridge.TakePanic())
    {
      mPanicPending.store(true, std::memory_order_release);  // the dev generator's
      mRunner.RequestPanic();
      mAuditionSound.Cut();  // #466: panic ends an audition's sound too
    }
    return;
  }
  if (*msg == "SKPFUI")
  {
    // iPlug2's injected key forwarding (IPlugWebView_win.cpp): pass it on
    // only when every field has the type the base handler reads.
    const auto has = [&](const char* key, bool (Json::*is)() const noexcept) {
      const auto it = envelope.find(key);
      return it != envelope.end() && ((*it).*is)();
    };
    if (has("keyCode", &Json::is_number_unsigned) && has("utf8", &Json::is_string) &&
        has("S", &Json::is_boolean) && has("C", &Json::is_boolean) &&
        has("A", &Json::is_boolean) && has("isUp", &Json::is_boolean) &&
        envelope["keyCode"].get<uint64_t>() <= 0xFFFFFFFFull)
    {
      // The base handler strcpy's utf8 into IKeyPress::utf8, a char[5]
      // (IPlugStructs.h). The injected script sends e.key, so every Shift,
      // Enter or ArrowLeft press would overflow that stack buffer, and a
      // page could post any length. Longer than 4 bytes (one code point) is
      // a key name: forward the key code with an empty utf8 instead.
      if (envelope["utf8"].get_ref<const std::string&>().size() > 4)
      {
        envelope["utf8"] = "";
        Plugin::OnMessageFromWebView(
          envelope.dump(-1, ' ', false, Json::error_handler_t::replace).c_str());
      }
      else
        Plugin::OnMessageFromWebView(std::string(text, length).c_str());
    }
    return;
  }
  // iPlug2's own parameter messages (SPVFUI/BPCFUI/EPCFUI) are dropped: the
  // editor changes host parameters only through bridge messages (actions,
  // listening, accentAmount), which EditorBridge validates and turns into
  // host gestures (SendHostGestures, #430). Every other msg: nothing to do.
}

void PuncherDev::SendToEditor(std::string message)
{
  if (message.empty()) return;
  if (!mOutbox.Empty() || mScriptsInFlight->load() >= kMaxScriptsInFlight)
  {
    mOutbox.Push(std::move(message));
    return;
  }
  // The message is ASCII JSON (EditorBridge.h), so it is a valid JS
  // expression as is. The completion handler holds only the shared counter.
  const std::string js = "window.__PUNCHER_NATIVE_RECEIVE__&&window.__PUNCHER_NATIVE_RECEIVE__(" +
                         message + ")";
  auto inFlight = mScriptsInFlight;
  inFlight->fetch_add(1);
  EvaluateJavaScript(js.c_str(), [inFlight](const char*) {
    if (inFlight->load() > 0) inFlight->fetch_sub(1);
  });
}

void PuncherDev::FlushEditorOutbox()
{
  std::string message;
  while (mScriptsInFlight->load() < kMaxScriptsInFlight && mOutbox.Pop(message))
  {
    const std::string js =
      "window.__PUNCHER_NATIVE_RECEIVE__&&window.__PUNCHER_NATIVE_RECEIVE__(" + message + ")";
    auto inFlight = mScriptsInFlight;
    inFlight->fetch_add(1);
    EvaluateJavaScript(js.c_str(), [inFlight](const char*) {
      if (inFlight->load() > 0) inFlight->fetch_sub(1);
    });
  }
  // What overflowed is gone; one full patch puts the editor back in step.
  if (mOutbox.TakeOverflow()) SendToEditor(mBridge.PatchMessage());
}

// === Main thread: audition sound (#466) =====================================
// The PCM path (AuditionSound.h): one WebView2 shared buffer per webview,
// kAuditionSlots slots of interleaved stereo float32 frames, made when the
// webview is created and posted to each page after its hello
// (chrome.webview's "sharedbufferreceived", app/src/plugin/webviewBridge.ts).
// No copy crosses the bridge's JSON: an `auditionAudio` message names the
// slot, and EditorBridge reads it in place. A WebView2 runtime without
// shared buffers (ICoreWebView2Environment12) gets no buffer, and the
// editor keeps the MIDI-only audition.

void PuncherDev::OnWebViewCreated(ICoreWebView2Environment* environment, ICoreWebView2* webview)
{
#ifdef WEBVIEW_EDITOR_DELEGATE
  ReleaseAuditionBuffer();  // a webview made again without CloseWindow
  if (!environment || !webview) return;
  ICoreWebView2Environment12* environment12 = nullptr;
  if (FAILED(environment->QueryInterface(IID_PPV_ARGS(&environment12))) || !environment12) return;
  ICoreWebView2SharedBuffer* buffer = nullptr;
  const HRESULT made = environment12->CreateSharedBuffer(puncher::kAuditionBufferFloats * sizeof(float), &buffer);
  environment12->Release();
  BYTE* bytes = nullptr;
  if (FAILED(made) || !buffer || FAILED(buffer->get_Buffer(&bytes)) || !bytes)
  {
    if (buffer) buffer->Release();
    return;
  }
  mAuditionBuffer = buffer;
  mWebView = webview;
  mWebView->AddRef();
  mBridge.SetAuditionSlots(reinterpret_cast<const float*>(bytes));
#else
  (void)environment;
  (void)webview;
#endif
}

void PuncherDev::PostAuditionBuffer()
{
#ifdef WEBVIEW_EDITOR_DELEGATE
  if (!mAuditionBuffer || !mWebView) return;
  ICoreWebView2_17* webview17 = nullptr;
  if (FAILED(mWebView->QueryInterface(IID_PPV_ARGS(&webview17))) || !webview17) return;
  // the page checks the shape (nativeBridge.ts AUDITION_SLOTS, AUDITION_SLOT_FRAMES)
  const std::wstring shape = L"{\"type\":\"auditionSlots\",\"slots\":" + std::to_wstring(puncher::kAuditionSlots) +
                             L",\"slotFrames\":" + std::to_wstring(puncher::kAuditionSlotFrames) + L"}";
  webview17->PostSharedBufferToScript(mAuditionBuffer, COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_WRITE, shape.c_str());
  webview17->Release();
#endif
}

void PuncherDev::ReleaseAuditionBuffer()
{
#ifdef WEBVIEW_EDITOR_DELEGATE
  if (mAuditionBuffer)
  {
#ifdef PUNCHER_DEV_BRIDGE_PROBE
    mBridge.SetAuditionSlots(mProbeSlots.empty() ? nullptr : mProbeSlots.data());
#else
    mBridge.SetAuditionSlots(nullptr);
#endif
    mAuditionBuffer->Close();  // the page's ArrayBuffer is detached from here on
    mAuditionBuffer->Release();
    mAuditionBuffer = nullptr;
  }
  if (mWebView)
  {
    mWebView->Release();
    mWebView = nullptr;
  }
#endif
}

void PuncherDev::SyncAuditionRate()
{
  mAuditionSound.SetSampleRate(mSampleRate.load(std::memory_order_relaxed));
}

// === Bridge probe (dev builds) ==============================================
// PUNCHER_DEV_BRIDGE_PROBE (CMakeLists.txt, dev builds only). Two
// IConnectionPoint messages, for plugin/tests/host/HostSmokeTest:
// - "PuncherBridgeProbe": binary attribute "request" is one posted message
//   (the whole envelope, as the webview posts it). It goes through
//   HandleEditorText, the webview's own entry, and the replies come back in
//   binary attribute "replies", one per line (replies hold no newline).
// - "PuncherBridgeStatus": integer attributes describing the bridge and the
//   webview lifecycle, for handshake and leak checks.
// - "PuncherBridgeAuditionPcm" (#466): binary attribute "pcm" (interleaved
//   stereo float32) written at the start of slot "slot" of the probe's
//   stand-in for the shared buffer, what a page writes before its
//   `auditionAudio` message.
// It grants nothing the editor page doesn't have: same entry, same checks.

#if defined(VST3_API) && defined(PUNCHER_DEV_BRIDGE_PROBE)
Steinberg::tresult PLUGIN_API PuncherDev::notify(Steinberg::Vst::IMessage* message)
{
  using namespace Steinberg;
  if (!message || !message->getMessageID()) return kInvalidArgument;
  Vst::IAttributeList* attrs = message->getAttributes();
  if (!attrs) return kInvalidArgument;
  if (strcmp(message->getMessageID(), "PuncherBridgeProbe") == 0)
  {
    const void* data = nullptr;
    uint32 size = 0;
    if (attrs->getBinary("request", data, size) != kResultOk) return kInvalidArgument;
    std::vector<std::string> replies;
    HandleEditorText(static_cast<const char*>(data), size, replies);
    std::string joined;
    for (const auto& reply : replies)
    {
      if (!joined.empty()) joined += '\n';
      joined += reply;
    }
    attrs->setBinary("replies", joined.data(), static_cast<uint32>(joined.size()));
    return kResultOk;
  }
  if (strcmp(message->getMessageID(), "PuncherBridgeDrain") == 0)
  {
    // #428: what OnIdle would send the webview now: the host MIDI input
    // messages, then the transport snapshot, one per line
    SyncBridgeEpoch();
    std::string joined;
    std::vector<std::string> controls;  // #430: host automation, as OnIdle sends it
    ServiceHostParameters(controls);
    for (const auto& reply : controls)
    {
      joined += reply;
      joined += '\n';
    }
    for (const auto& reply : TakeInputMessages())
    {
      joined += reply;
      joined += '\n';
    }
    joined += TransportSnapshot();
    attrs->setBinary("replies", joined.data(), static_cast<uint32>(joined.size()));
    return kResultOk;
  }
  if (strcmp(message->getMessageID(), "PuncherBridgeAuditionPcm") == 0)
  {
    const void* data = nullptr;
    uint32 size = 0;
    int64 slot = -1;
    if (attrs->getBinary("pcm", data, size) != kResultOk || attrs->getInt("slot", slot) != kResultOk ||
        slot < 0 || slot >= puncher::kAuditionSlots || size % (2 * sizeof(float)) != 0 ||
        size / (2 * sizeof(float)) > puncher::kAuditionSlotFrames)
      return kInvalidArgument;
    if (mProbeSlots.empty()) mProbeSlots.assign(puncher::kAuditionBufferFloats, 0.f);
    std::memcpy(mProbeSlots.data() + static_cast<size_t>(slot) * puncher::kAuditionSlotFrames * 2, data, size);
#ifdef WEBVIEW_EDITOR_DELEGATE
    if (!mAuditionBuffer)
#endif
      mBridge.SetAuditionSlots(mProbeSlots.data());
    return kResultOk;
  }
  if (strcmp(message->getMessageID(), "PuncherBridgeStatus") == 0)
  {
    const auto& c = mBridge.Counters();
    attrs->setInt("revision", static_cast<int64>(mBridge.Revision()));
    attrs->setInt("epoch", static_cast<int64>(mStats.transportEpoch.load()));
    attrs->setInt("hellos", static_cast<int64>(c.hellos));
    attrs->setInt("accepted", static_cast<int64>(c.accepted));
    attrs->setInt("rejected", static_cast<int64>(c.rejected));
    attrs->setInt("resyncs", static_cast<int64>(c.resyncs));
    attrs->setInt("connected", mBridge.Connected() ? 1 : 0);
    attrs->setInt("hasEngine", mBridge.HasEngine() ? 1 : 0);
    // saved state (#429)
    attrs->setInt("bridgeRestores", static_cast<int64>(c.restores));
    attrs->setInt("stateRestores", mStateRestores.load());
    attrs->setInt("stateRestoreFailures", mStateRestoreFailures.load());
    attrs->setInt("runtimeExports",
                  static_cast<int64>(mRunner.Stats().runtimeExports.load(std::memory_order_relaxed)));
    attrs->setInt("restoresAdopted",
                  static_cast<int64>(mRunner.Stats().restoresAdopted.load(std::memory_order_relaxed)));
    attrs->setInt("webviewsOpen", mWebViewsOpen);
    attrs->setInt("webviewsOpened", mWebViewsOpened);
    attrs->setInt("timerTicks", static_cast<int64>(mTimerTicks));  // IdlePump.h
    attrs->setInt("pumpTicks", static_cast<int64>(mPumpTicks));
    // a stalled editor (#431 stress): scripts the webview hasn't finished,
    // what waits behind them, and what the outbox dropped
    attrs->setInt("scriptsInFlight", mScriptsInFlight->load());
    attrs->setInt("outboxQueued", static_cast<int64>(mOutbox.Size()));
    attrs->setInt("outboxDropped", static_cast<int64>(mOutbox.Dropped()));
    attrs->setInt("editorBundle", mEditorView == EditorView::Bundle ? 1 : 0);
    attrs->setInt("editorIndexExists",
                  GetFileAttributesA(EditorIndexPath().c_str()) != INVALID_FILE_ATTRIBUTES ? 1 : 0);
    // #464: the role and links
    {
      const puncher::OutputsInfo outputs = OutputsNow();
      attrs->setInt("instanceNumber", mInstanceNumber);
      attrs->setInt("role", outputs.voiceOutput ? 1 : 0);
      attrs->setInt("linkState", outputs.voiceOutput ? outputs.linkState : -1);
      attrs->setInt("linkedVoices", outputs.linkedVoices);
    }
    // #516: the voice ports
    {
      mVoicePorts.Service(NowMs());  // the probe's bridge may run with no idle tick
      const auto ports = mVoicePorts.GetStatus();
      attrs->setInt("voicePortsAvailable", static_cast<int64>(mVoicePorts.Available().size()));
      for (int v = 0; v < puncher::VoicePorts::kVoices; v++)
      {
        attrs->setInt(("voicePortOpen" + std::to_string(v)).c_str(), ports.voices[v].open ? 1 : 0);
        attrs->setInt(("voicePortSent" + std::to_string(v)).c_str(), static_cast<int64>(ports.voices[v].sent));
      }
      attrs->setInt("voicePortDrops", static_cast<int64>(ports.drops));
      attrs->setInt("voicePortFailures", static_cast<int64>(ports.sendFailures));
      attrs->setInt("voicePortReleased", static_cast<int64>(ports.notesReleased));
    }
    // EngineRunner (#427): counted on the process thread, read here; a
    // voice output's are its voice runner's
    const auto& e = IsVoiceOutput() && mVoiceRunner ? mVoiceRunner->Stats() : mRunner.Stats();
    const auto count = [&](const char* key, const std::atomic<uint64_t>& a) {
      attrs->setInt(key, static_cast<int64>(a.load(std::memory_order_relaxed)));
    };
    attrs->setInt("sounding", e.sounding.load(std::memory_order_relaxed));
    attrs->setInt("sequencing", e.sequencing.load(std::memory_order_relaxed) ? 1 : 0);
    attrs->setInt("ownPlaying", e.ownPlaying.load(std::memory_order_relaxed) ? 1 : 0);
    attrs->setInt("ownStarts", static_cast<int64>(e.ownStarts.load(std::memory_order_relaxed)));
    attrs->setInt("ownRefused", static_cast<int64>(e.ownRefused.load(std::memory_order_relaxed)));
    attrs->setInt("ownTakeovers", static_cast<int64>(e.ownTakeovers.load(std::memory_order_relaxed)));
    count("starts", e.starts);
    count("restartsUnseeded", e.restartsUnseeded);
    count("seeks", e.seeks);
    count("loopWraps", e.loopWraps);
    count("loopJumps", e.loopJumps);
    count("stops", e.stops);
    count("forcedNoteOffs", e.forcedNoteOffs);
    count("engineErrors", e.engineErrors);
    count("patchesAdopted", e.patchesAdopted);
    count("lateEvents", e.lateEvents);
    count("overloadBlocks", e.overloadBlocks);
    // #428
    count("inputNotes", e.inputNotes);
    count("inputCCs", e.inputCCs);
    count("inputNotesStopped", e.inputNotesStopped);  // #472
    count("inputNotesPlaying", e.inputNotesPlaying);
    count("inputIgnored", e.inputIgnored);
    count("inputDiscarded", e.inputDiscarded);
    count("auditionsStarted", e.auditionsStarted);
    count("auditionsRefused", e.auditionsRefused);
    count("auditionsEnded", e.auditionsEnded);
    count("allNotesOffSent", e.allNotesOffSent);
    count("dedupedNoteOns", e.dedupedNoteOns);
    count("retriggers", e.retriggers);
    count("orphanNoteOffs", e.orphanNoteOffs);
    attrs->setInt("auditioning", e.auditioning.load(std::memory_order_relaxed) ? 1 : 0);
    // #466: the audition's sound
    {
      const auto& a = mAuditionSound.Stats();
      count("auditionClipsStarted", a.clipsStarted);
      count("auditionClipsEnded", a.clipsEnded);
      count("auditionClipsCut", a.clipsCut);
      count("auditionClipsDropped", a.clipsDropped);
      count("auditionUnderruns", a.underrunBlocks);
      attrs->setInt("auditionSounding", a.sounding.load(std::memory_order_relaxed) ? 1 : 0);
      attrs->setInt("auditionBuffer", mAuditionBuffer ? 1 : 0);
    }
    // #430: host parameters as the bridge holds them, and the counters
    count("paramChanges", e.paramChanges);
    count("paramSplits", e.paramSplits);
    count("paramLate", e.paramLate);
    count("controlEdits", e.controlEdits);
    attrs->setInt("hostChanges", static_cast<int64>(c.hostChanges));
    attrs->setInt("hostGestures", static_cast<int64>(mHostGestures));
    for (uint32_t id = 0; id < puncher::kHostParamCount; id++)
    {
      const std::string key = "param" + std::to_string(id);
      attrs->setInt(key.c_str(), mBridge.ParamPlain(id));
    }
    return kResultOk;
  }
  return Plugin::notify(message);
}
#endif
