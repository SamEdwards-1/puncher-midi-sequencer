// "Puncher (dev)" shell (#422, #426); see PuncherDev.h for the thread rules
// and plugin/README.md for identity, bus layout, the editor and the
// qualification flow.
//
// Sections: === Construction === · === Process thread === ·
// === State chunk === · === Main thread: editor, status, report === ·
// === Main thread: editor bridge === · === Bridge probe (dev builds) ===
#include "PuncherDev.h"
#include "IPlug_include_in_plug_src.h"

#include "PuncherBuildInfo.generated.h"  // kEditorHtml, PUNCHER_BUILD_COMMIT
#include "IPlugPaths.h"                   // BundleResourcePath

#include <windows.h>
#include <shlobj.h>

#ifdef PUNCHER_DEV_BRIDGE_PROBE
#include "pluginterfaces/vst/ivstmessage.h"
#endif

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
  mEditorInitFunc = [this]() {
    // Not LoadIndexHtml(): in the pinned iPlug2 its release branch passes a
    // bare "index.html" ("TODO: make this work for windows") and loads
    // nothing. LoadFile() with an absolute path maps the file's folder to
    // https://iplug.example/, so the page's sibling chunks, CSS, fonts and
    // workers load from the bundle with no server, checkout or internet.
    const std::string index = EditorIndexPath();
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
    EnableScroll(false);
  };
#endif
  PublishSavedState();  // a getState before any edit saves the empty state (#429)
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
    mStats.playing.store(mPlayingThisBlock, std::memory_order_relaxed);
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
  if (!ctx) mStats.playing.store(false, std::memory_order_relaxed);
  // A new transport epoch on every play/stop change: editor requests tied
  // to an older epoch are stale (EditorBridge). #427 adds seeks and loops.
  if (mPlayingThisBlock != mLastPlaying)
  {
    mLastPlaying = mPlayingThisBlock;
    mStats.transportEpoch.fetch_add(1, std::memory_order_release);
  }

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
  // the editor's panic (EditorBridge acks it as taking effect here): every
  // held note gets its note-off in this block
  if (mPanicPending.exchange(false, std::memory_order_acquire))
    count += mGenerator.ReleaseAll(events + count, kCapacity - count);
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
  PublishSavedState();
}

void PuncherDev::PublishSavedState()
{
  // Main thread. Only after a change: building the document text of a big
  // patch costs a few milliseconds.
  const auto& c = mBridge.Counters();
  if (mPublishedOnce && mBridge.Revision() == mPublishedRevision &&
      c.accepted == mPublishedAccepted && c.restores == mPublishedRestores)
    return;
  mPublishedOnce = true;
  mPublishedRevision = mBridge.Revision();
  mPublishedAccepted = c.accepted;
  mPublishedRestores = c.restores;
  std::vector<uint8_t> bytes = puncher::EncodeStateChunk(mBridge.Save());
  std::lock_guard<std::mutex> lock(mSavedMutex);
  if (!mPendingRestore) mSavedChunk = std::move(bytes);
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

void* PuncherDev::OpenWindow(void* pParent)
{
  mWebViewsOpen++;
  mWebViewsOpened++;
  NewScriptGeneration();
  mOutbox.Reset();
  return Plugin::OpenWindow(pParent);
}

void PuncherDev::CloseWindow()
{
  // the page is gone: its session ends, and nothing queued for it is sent
  // to the next one (which starts over with hello/ready)
  mBridge.Disconnect();
  mOutbox.Reset();
  mEditorOpen = false;
  if (mWebViewsOpen > 0) mWebViewsOpen--;
  mEditorView = EditorView::None;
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
  ApplyPendingRestore();  // a restore the host made off the main thread (#429)
  const uint64_t now = NowMs();
#ifdef WEBVIEW_EDITOR_DELEGATE
  if (mEditorView == EditorView::StatusPage && mEditorOpen && now - mLastPushMs >= 250)
  {
    mLastPushMs = now;
    const std::string js = "window.puncherStatus && window.puncherStatus(" + StatusJson() + ")";
    EvaluateJavaScript(js.c_str());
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
      std::string transport = mBridge.TransportMessage(
        mStats.playing.load(std::memory_order_relaxed),
        mStats.ppqPosition.load(std::memory_order_relaxed));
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
      SendToEditor(mBridge.DiagnosticsMessage({
        {"processCalls", r(mStats.processCalls)},
        {"notesOn", r(mStats.notesOn)},
        {"notesOff", r(mStats.notesOff)},
        {"midiIn", r(mStats.midiIn)},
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
  mBridge.SetEpoch(mStats.transportEpoch.load(std::memory_order_acquire));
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
}

bool PuncherDev::OnCanNavigateToURL(const char* url)
{
  // Native privileges (the bridge) only for bundled content: the editor's
  // virtual host, or the inline status page. No other page may load.
  if (!url) return false;
  if (mEditorView == EditorView::StatusPage)
    return strncmp(url, "data:", 5) == 0 || strcmp(url, "about:blank") == 0;
  return strncmp(url, "https://iplug.example/", 22) == 0;
}

void PuncherDev::HandleEditorText(const char* text, size_t length, std::vector<std::string>& out)
{
  using puncher::Json;
  SyncBridgeEpoch();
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
    mBridge.Receive(*body, out);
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
    }
    if (mBridge.TakePanic()) mPanicPending.store(true, std::memory_order_release);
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
  // SPVFUI/BPCFUI/EPCFUI (host parameter gestures) arrive here once #430
  // adds parameters, kept apart from patch messages; with no parameters,
  // and for every other msg, there is nothing to do.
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

// === Bridge probe (dev builds) ==============================================
// PUNCHER_DEV_BRIDGE_PROBE (CMakeLists.txt, dev builds only). Two
// IConnectionPoint messages, for plugin/tests/host/HostSmokeTest:
// - "PuncherBridgeProbe": binary attribute "request" is one posted message
//   (the whole envelope, as the webview posts it). It goes through
//   HandleEditorText, the webview's own entry, and the replies come back in
//   binary attribute "replies", one per line (replies hold no newline).
// - "PuncherBridgeStatus": integer attributes describing the bridge and the
//   webview lifecycle, for handshake and leak checks.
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
    attrs->setInt("webviewsOpen", mWebViewsOpen);
    attrs->setInt("webviewsOpened", mWebViewsOpened);
    attrs->setInt("editorBundle", mEditorView == EditorView::Bundle ? 1 : 0);
    attrs->setInt("editorIndexExists",
                  GetFileAttributesA(EditorIndexPath().c_str()) != INVALID_FILE_ATTRIBUTES ? 1 : 0);
    return kResultOk;
  }
  return Plugin::notify(message);
}
#endif
