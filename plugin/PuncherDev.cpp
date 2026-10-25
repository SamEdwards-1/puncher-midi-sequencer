// "Puncher (dev)" host shell (#422); see PuncherDev.h for the thread rules
// and plugin/README.md for identity, bus layout and the qualification flow.
//
// Sections: === Construction === · === Process thread === ·
// === State chunk === · === Main thread: editor, status, report ===
#include "PuncherDev.h"
#include "IPlug_include_in_plug_src.h"

#include "PuncherBuildInfo.generated.h"  // kEditorHtml, PUNCHER_BUILD_COMMIT

#include <windows.h>
#include <shlobj.h>

#include <chrono>
#include <cstdio>
#include <cstring>

static_assert(std::atomic<double>::is_always_lock_free, "HostStats must be lock-free");
static_assert(std::atomic<uint64_t>::is_always_lock_free, "HostStats must be lock-free");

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

// === Construction ===========================================================

PuncherDev::PuncherDev(const InstanceInfo& info)
: Plugin(info, MakeConfig(kNumParams, kNumPresets))
{
  mInstanceNumber = ClaimReportNumber();
  // One report per live instance number; the first is host-report.txt. The
  // experiment is its own DLL with its own numbers, so it needs its own stem.
#ifdef PUNCHER_EXPERIMENT_SILENT_STEREO_OUT
  const std::string stem = "\\host-report-silent-out";
#else
  const std::string stem = "\\host-report";
#endif
  mReportPath = LocalDataDir(nullptr) + stem +
    (mInstanceNumber == 1 ? std::string() : "-" + std::to_string(mInstanceNumber)) + ".txt";

#ifdef WEBVIEW_EDITOR_DELEGATE
  mEditorInitFunc = [&]() {
    // Inline HTML, not files: the pinned iPlug2's release LoadIndexHtml()
    // does not resolve bundle resources on Windows ("TODO: make this work
    // for windows"), and the status page needs no assets. LoadFile() with an
    // absolute bundle path does work; plugin/README.md "Editor" has the #426 route.
    LoadHTML(kEditorHtml);
    EnableScroll(false);
  };
#endif
}

PuncherDev::~PuncherDev()
{
  ReleaseReportNumber(mInstanceNumber);
}

// === Process thread =========================================================

#ifdef VST3_API
Steinberg::tresult PLUGIN_API PuncherDev::process(Steinberg::Vst::ProcessData& data)
{
  using Steinberg::Vst::ProcessContext;
  mStats.processCalls.fetch_add(1, std::memory_order_relaxed);
  if (data.numSamples == 0)
    mStats.callsZeroFrames.fetch_add(1, std::memory_order_relaxed);

  const ProcessContext* ctx = data.processContext;
  mPlayingThisBlock = false;
  mTempoThisBlock = 0.;
  if (!ctx)
  {
    mStats.callsNoContext.fetch_add(1, std::memory_order_relaxed);
  }
  else
  {
    const uint32_t state = ctx->state;
    mStats.contextStateLatest.store(state, std::memory_order_relaxed);
    mStats.contextStateSeen.fetch_or(state, std::memory_order_relaxed);
    mPlayingThisBlock = (state & ProcessContext::kPlaying) != 0;
    mStats.projectTimeSamples.store(ctx->projectTimeSamples, std::memory_order_relaxed);
    if (state & ProcessContext::kTempoValid)
    {
      mTempoThisBlock = ctx->tempo;
      mStats.tempo.store(ctx->tempo, std::memory_order_relaxed);
    }
    if (state & ProcessContext::kProjectTimeMusicValid)
      mStats.ppqPosition.store(ctx->projectTimeMusic, std::memory_order_relaxed);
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

  return Plugin::process(data);
}
#endif

#if IPLUG_DSP
void PuncherDev::ProcessBlock(sample** inputs, sample** outputs, int nFrames)
{
  // Silent by contract. Only the PUNCHER_EXPERIMENT_SILENT_STEREO_OUT build
  // has output channels, and it must stay silent.
  for (int c = 0; c < NOutChansConnected(); c++)
    for (int s = 0; s < nFrames; s++)
      outputs[c][s] = 0.;

  mStats.lastBlockSize.store(nFrames, std::memory_order_relaxed);
  if (nFrames > mStats.maxBlockSize.load(std::memory_order_relaxed))
    mStats.maxBlockSize.store(nFrames, std::memory_order_relaxed);

  // Fixed capacity, on the stack: no allocation on this thread. It must also
  // stay under the pinned iPlug2's MIDI output queue (IMidiQueue, preallocated
  // for 512+ messages, drained every process()): SendMidiMsg past that
  // reallocs on this thread.
  constexpr int kCapacity = 256;
  puncher::GenEvent events[kCapacity];
  int count = 0;
  if (mResetPending.exchange(false, std::memory_order_acquire))
  {
    count = mGenerator.ReleaseAll(events, kCapacity);
    mGenerator.Reset(mSampleRate.load(std::memory_order_relaxed));
  }
  count += mGenerator.Process(nFrames, mTempoThisBlock, mPlayingThisBlock,
                              events + count, kCapacity - count);

  for (int i = 0; i < count; i++)
  {
    const auto& e = events[i];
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
  mStats.skippedSteps.store(mGenerator.SkippedSteps(), std::memory_order_relaxed);
}

void PuncherDev::ProcessMidiMsg(const IMidiMsg& msg)
{
  // L2: proves clip / keyboard MIDI reaches the plug-in. Not echoed: the
  // generator's output is the only thing track B should receive.
  mStats.midiIn.fetch_add(1, std::memory_order_relaxed);
}

void PuncherDev::OnReset()
{
  mSampleRate.store(GetSampleRate(), std::memory_order_relaxed);
  mResetPending.store(true, std::memory_order_release);
}

void PuncherDev::OnActivate(bool active)
{
  // a note cut off by deactivation gets its note-off in the first block after
  if (active)
    mResetPending.store(true, std::memory_order_release);
}
#endif

// === State chunk ============================================================
// Stub format, version 1 (little-endian, iPlug2 IByteChunk):
//   bytes 0..3  "PNCH"   magic, so foreign or corrupt chunks are rejected
//   uint32      version  1; a newer version is rejected, not misread
//   uint32      size     payload bytes that follow (0 in the stub)
// #429 replaces the payload with the versioned patch state. iPlug2 appends
// its own int32 bypass word after this chunk (IPlugVST3State).

namespace {
constexpr char kChunkMagic[4] = {'P', 'N', 'C', 'H'};
constexpr uint32_t kChunkVersion = 1;
}

bool PuncherDev::SerializeState(IByteChunk& chunk) const
{
  chunk.PutBytes(kChunkMagic, 4);
  chunk.Put(&kChunkVersion);
  const uint32_t payloadSize = 0;
  chunk.Put(&payloadSize);
  mStateSaves.fetch_add(1, std::memory_order_relaxed);
  return true;
}

int PuncherDev::UnserializeState(const IByteChunk& chunk, int startPos)
{
  char magic[4] = {};
  uint32_t version = 0;
  uint32_t payloadSize = 0;
  int pos = chunk.GetBytes(magic, 4, startPos);
  if (pos >= 0) pos = chunk.Get(&version, pos);
  if (pos >= 0) pos = chunk.Get(&payloadSize, pos);
  if (pos < 0 || memcmp(magic, kChunkMagic, 4) != 0 || version != kChunkVersion ||
      payloadSize > static_cast<uint32_t>(chunk.Size() - pos))
  {
    mStateRestoreFailures.fetch_add(1, std::memory_order_relaxed);
    mLastRestoreFailed = true;
    return -1;
  }
  mStateRestores.fetch_add(1, std::memory_order_relaxed);
  mLastRestoreFailed = false;
  return pos + static_cast<int>(payloadSize);
}

#ifdef VST3_API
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
    "\"stateRestoreFailures\":%d,\"webviewUserData\":\"%s\",\"report\":\"%s\"}",
    PUNCHER_BUILD_COMMIT, MaxNChannels(ERoute::kOutput), JsonEscape(host.Get()).c_str(),
    GetSampleRate(), s.lastBlockSize.load(), s.maxBlockSize.load(),
    r(s.processCalls), r(s.callsPlaying), r(s.callsStopped), r(s.callsNoContext),
    r(s.callsZeroFrames), FlagList(latest).c_str(), FlagList(seen).c_str(),
    s.tempo.load(), s.timeSigNumerator.load(), s.timeSigDenominator.load(),
    s.ppqPosition.load(), s.barPosition.load(), s.cycleStart.load(), s.cycleEnd.load(),
    static_cast<long long>(s.projectTimeSamples.load()),
    r(s.notesOn), r(s.notesOff), r(s.ccs), r(s.pitchBends), r(s.aftertouches),
    r(s.midiIn), r(s.skippedSteps), mEditorOpenCount, mStateSaves.load(),
    mStateRestores.load(), mStateRestoreFailures.load(),
    JsonEscape(dataDir.Get()).c_str(), JsonEscape(mReportPath.c_str()).c_str());
  return buf;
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
  const uint64_t now = NowMs();
#ifdef WEBVIEW_EDITOR_DELEGATE
  if (mEditorOpen && now - mLastPushMs >= 250)
  {
    mLastPushMs = now;
    const std::string js = "window.puncherStatus && window.puncherStatus(" + StatusJson() + ")";
    EvaluateJavaScript(js.c_str());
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
}
