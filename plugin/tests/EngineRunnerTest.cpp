// CTest for the host transport and the engine on the process thread (#427):
// EngineRunner driven by a simulated host (ProcessContext fields block by
// block) with the real Rust engine and the fixture patches.
//
// The reference ("oracle") is the engine alone: created like the runner's,
// started at the same beat and rendered in one call, each event placed at
// floor(beat x samples-per-beat). Every run through the runner, at any block
// size, sample rate or online/offline, must put the same messages on the
// same samples. Each test is named for the bug it prevents; exit 0 = all
// passed.
//
//   EngineRunnerTest <packages/core/src/wasm/fixtures/native-events-v1.json>
//
// Section map: === Harness === · === Oracle === · === Tests === ·
// === Host parameters (#430) === · === main ===
#include "CcBindings.h"
#include "EngineRunner.h"
#include "json.hpp"

#define NOMINMAX
#include <windows.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

using puncher::EngineRunner;
using puncher::HostTime;
using puncher::MidiOut;
using Json = nlohmann::json;

namespace {

int gFailures = 0;

void Check(bool ok, const char* what)
{
  std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
  if (!ok) gFailures++;
}

// === Harness ================================================================

// Allocation counter: the process thread must never touch the heap. The Rust
// engine (System allocator) and the static CRT both reach the heap through
// kernel32's HeapAlloc/HeapReAlloc/HeapFree, imported by this exe; patching
// those import slots counts every allocation, Rust's included.
bool gCounting = false;
long gHeapCalls = 0;
using HeapAllocFn = LPVOID(WINAPI*)(HANDLE, DWORD, SIZE_T);
using HeapReAllocFn = LPVOID(WINAPI*)(HANDLE, DWORD, LPVOID, SIZE_T);
using HeapFreeFn = BOOL(WINAPI*)(HANDLE, DWORD, LPVOID);
HeapAllocFn gHeapAlloc = nullptr;
HeapReAllocFn gHeapReAlloc = nullptr;
HeapFreeFn gHeapFree = nullptr;

LPVOID WINAPI CountingHeapAlloc(HANDLE h, DWORD f, SIZE_T n)
{
  if (gCounting) gHeapCalls++;
  return gHeapAlloc(h, f, n);
}
LPVOID WINAPI CountingHeapReAlloc(HANDLE h, DWORD f, LPVOID p, SIZE_T n)
{
  if (gCounting) gHeapCalls++;
  return gHeapReAlloc(h, f, p, n);
}
BOOL WINAPI CountingHeapFree(HANDLE h, DWORD f, LPVOID p)
{
  if (gCounting && p) gHeapCalls++;
  return gHeapFree(h, f, p);
}
// With the DLL CRT (this test's default), C++ new/delete reach malloc/free
// in ucrtbase, whose own HeapAlloc import this exe can't see: count the CRT
// entry points this exe imports as well.
using MallocFn = void*(__cdecl*)(size_t);
using FreeFn = void(__cdecl*)(void*);
using ReallocFn = void*(__cdecl*)(void*, size_t);
using CallocFn = void*(__cdecl*)(size_t, size_t);
MallocFn gMalloc = nullptr;
FreeFn gFree = nullptr;
ReallocFn gRealloc = nullptr;
CallocFn gCalloc = nullptr;
void* __cdecl CountingMalloc(size_t n)
{
  if (gCounting) gHeapCalls++;
  return gMalloc(n);
}
void __cdecl CountingFree(void* p)
{
  if (gCounting && p) gHeapCalls++;
  gFree(p);
}
void* __cdecl CountingRealloc(void* p, size_t n)
{
  if (gCounting) gHeapCalls++;
  return gRealloc(p, n);
}
void* __cdecl CountingCalloc(size_t c, size_t n)
{
  if (gCounting) gHeapCalls++;
  return gCalloc(c, n);
}

int HookHeap()
{
  gHeapAlloc = reinterpret_cast<HeapAllocFn>(GetProcAddress(GetModuleHandleA("kernel32"), "HeapAlloc"));
  gHeapReAlloc = reinterpret_cast<HeapReAllocFn>(GetProcAddress(GetModuleHandleA("kernel32"), "HeapReAlloc"));
  gHeapFree = reinterpret_cast<HeapFreeFn>(GetProcAddress(GetModuleHandleA("kernel32"), "HeapFree"));
  auto* base = reinterpret_cast<BYTE*>(GetModuleHandleA(nullptr));
  auto* dos = reinterpret_cast<IMAGE_DOS_HEADER*>(base);
  auto* nt = reinterpret_cast<IMAGE_NT_HEADERS*>(base + dos->e_lfanew);
  const auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
  int hooked = 0;
  for (auto* d = reinterpret_cast<IMAGE_IMPORT_DESCRIPTOR*>(base + dir.VirtualAddress); d->Name; d++)
  {
    auto* names = reinterpret_cast<IMAGE_THUNK_DATA*>(base + d->OriginalFirstThunk);
    auto* slots = reinterpret_cast<IMAGE_THUNK_DATA*>(base + d->FirstThunk);
    for (; names->u1.AddressOfData; names++, slots++)
    {
      if (IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal)) continue;
      const char* name =
        reinterpret_cast<IMAGE_IMPORT_BY_NAME*>(base + names->u1.AddressOfData)->Name;
      void* replacement = nullptr;
      void* original = reinterpret_cast<void*>(slots->u1.Function);
      if (!strcmp(name, "HeapAlloc")) replacement = reinterpret_cast<void*>(&CountingHeapAlloc);
      else if (!strcmp(name, "HeapReAlloc")) replacement = reinterpret_cast<void*>(&CountingHeapReAlloc);
      else if (!strcmp(name, "HeapFree")) replacement = reinterpret_cast<void*>(&CountingHeapFree);
      else if (!strcmp(name, "malloc"))
      {
        gMalloc = reinterpret_cast<MallocFn>(original);
        replacement = reinterpret_cast<void*>(&CountingMalloc);
      }
      else if (!strcmp(name, "free"))
      {
        gFree = reinterpret_cast<FreeFn>(original);
        replacement = reinterpret_cast<void*>(&CountingFree);
      }
      else if (!strcmp(name, "realloc"))
      {
        gRealloc = reinterpret_cast<ReallocFn>(original);
        replacement = reinterpret_cast<void*>(&CountingRealloc);
      }
      else if (!strcmp(name, "calloc"))
      {
        gCalloc = reinterpret_cast<CallocFn>(original);
        replacement = reinterpret_cast<void*>(&CountingCalloc);
      }
      if (!replacement) continue;
      DWORD old = 0;
      VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &old);
      slots->u1.Function = reinterpret_cast<ULONG_PTR>(replacement);
      VirtualProtect(&slots->u1.Function, sizeof(void*), old, &old);
      hooked++;
    }
  }
  return hooked;
}

std::vector<uint8_t> Base64(const std::string& text)
{
  std::vector<uint8_t> out;
  int value = 0, bits = -8;
  for (char c : text)
  {
    const char* table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const char* p = strchr(table, c);
    if (!p || c == 0) continue;
    value = (value << 6) + static_cast<int>(p - table);
    bits += 6;
    if (bits >= 0)
    {
      out.push_back(static_cast<uint8_t>((value >> bits) & 0xFF));
      bits -= 8;
    }
  }
  return out;
}

struct Ev
{
  int64_t sample;  // on the host's continuous sample timeline
  uint8_t status, data1, data2;
  bool operator==(const Ev& o) const
  {
    return sample == o.sample && status == o.status && data1 == o.data1 && data2 == o.data2;
  }
};

bool IsOn(const Ev& e) { return (e.status & 0xF0) == 0x90; }
bool IsOff(const Ev& e) { return (e.status & 0xF0) == 0x80; }

/** A simulated host: one ProcessContext per block, PPQ advancing at the tempo. */
struct Host
{
  double rate = 48000.;
  double tempo = 120.;
  double ppq = 0.;
  int64_t samples = 0;  // projectTimeSamples; also the capture timeline
  bool playing = true;
  bool context = true;
  bool reportTempo = true;
  bool reportPpq = true;
  bool cycleOn = false;
  bool reportCycle = true;
  double cycleStart = 0., cycleEnd = 0.;
  bool reportTimeSig = false;  // #457; no bar position, as Live 11 sends none
  int32_t timeSigNumerator = 4, timeSigDenominator = 4;
  bool reportBarPosition = false;  // as REAPER sends barPositionMusic
  double barPosition = 0.;
  bool offline = false;
  bool service = true;  // the main thread runs Service() between blocks
  // #430: called before each block's Process, outside the heap count (the
  // host's parameter queue arrives with the block: QueueParam)
  std::function<void(EngineRunner&, int64_t, int)> beforeBlock;

  std::vector<Ev> events;
  std::vector<std::pair<int64_t, double>> blocks;  // each block's start sample and PPQ
  std::vector<int64_t> wraps;                      // samples where the host's loop wrapped
  int maxOffsetErrors = 0;
  int unsorted = 0;

  void Block(EngineRunner& runner, int frames)
  {
    HostTime t;
    t.hasContext = context;
    t.state = (playing ? HostTime::kPlaying : 0) | (reportTempo ? HostTime::kTempoValid : 0) |
              (reportPpq ? HostTime::kProjectTimeMusicValid : 0) |
              (cycleOn && reportCycle ? HostTime::kCycleValid | HostTime::kCycleActive : 0) |
              (reportTimeSig ? HostTime::kTimeSigValid : 0) |
              (reportBarPosition ? HostTime::kBarPositionValid : 0);
    t.barPosition = barPosition;
    t.timeSigNumerator = timeSigNumerator;
    t.timeSigDenominator = timeSigDenominator;
    t.sampleRate = rate;
    t.tempo = tempo;
    t.ppq = ppq;
    t.cycleStart = cycleStart;
    t.cycleEnd = cycleEnd;
    t.projectTimeSamples = samples;
    MidiOut out[EngineRunner::kMaxBlockEvents];
    if (beforeBlock) beforeBlock(runner, samples, frames);
    gCounting = true;
    const int n = runner.Process(t, frames, offline, out, EngineRunner::kMaxBlockEvents);
    gCounting = false;
    for (int i = 0; i < n; i++)
    {
      if (out[i].offset < 0 || out[i].offset >= frames) maxOffsetErrors++;
      if (i > 0 && out[i].offset < out[i - 1].offset) unsorted++;
      events.push_back({samples + out[i].offset, out[i].status, out[i].data1, out[i].data2});
    }
    if (service) runner.Service();
    blocks.push_back({samples, ppq});
    if (playing)
    {
      const double bps = tempo / 60. / rate;
      if (cycleOn && ppq + frames * bps >= cycleEnd)
        wraps.push_back(samples + static_cast<int64_t>(std::ceil((cycleEnd - ppq) / bps - 1e-9)));
      ppq += frames * bps;
      if (cycleOn && ppq >= cycleEnd) ppq = cycleStart + (ppq - cycleEnd);
    }
    samples += frames;
  }

  /** Blocks of the given sizes, cycled, until `total` samples have gone by. */
  void Run(EngineRunner& runner, int64_t total, const std::vector<int>& sizes)
  {
    size_t i = 0;
    const int64_t end = samples + total;
    while (samples < end)
    {
      int frames = sizes[i++ % sizes.size()];
      if (samples + frames > end) frames = static_cast<int>(end - samples);
      Block(runner, frames);
    }
  }
};

std::unique_ptr<EngineRunner> NewRunner(const std::vector<uint8_t>& patch)
{
  auto runner = std::make_unique<EngineRunner>();
  MidiseqError error{};
  const MidiseqResult r = runner->SubmitPatch(patch.data(), patch.size(), &error);
  if (r != MIDISEQ_OK) std::printf("SubmitPatch failed: %d %s\n", r, error.message);
  runner->RequestReset(48000.);
  return runner;
}

/** An audition note event (#428), `beat` from the audition's start. */
MidiseqEvent Note(double beat, bool on, uint8_t voice, uint8_t note, uint8_t channel = 1)
{
  MidiseqEvent e{};
  e.beat = beat;
  e.kind = on ? MIDISEQ_EVENT_NOTE_ON : MIDISEQ_EVENT_NOTE_OFF;
  e.voice = voice;
  e.channel = channel;
  e.value = note;
  e.velocity = on ? 100. : 0.;
  return e;
}

/** Note-ons minus note-offs per (channel, note); 0 everywhere = nothing stuck. */
int Stuck(const std::vector<Ev>& events)
{
  int held[16][128] = {};
  for (const Ev& e : events)
  {
    if (IsOn(e)) held[e.status & 15][e.data1]++;
    if (IsOff(e)) held[e.status & 15][e.data1]--;
  }
  int stuck = 0;
  for (auto& channel : held)
    for (int n : channel) stuck += n < 0 ? -n : n;
  return stuck;
}

int Count(const std::vector<Ev>& events, bool (*pred)(const Ev&))
{
  return static_cast<int>(std::count_if(events.begin(), events.end(), pred));
}

std::vector<Ev> Window(const std::vector<Ev>& events, int64_t from, int64_t to, int64_t shift = 0)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.sample >= from && e.sample < to) out.push_back({e.sample - from + shift, e.status, e.data1, e.data2});
  return out;
}

// === Oracle =================================================================

/**
 * The engine alone, started at `beat` from the seed with the runner's
 * default controls, rendered towards `beat + samples/spb`; events placed at
 * floor((b - beat) x spb), filtered as the runner filters (modulation CCs
 * off, note-offs only for notes sent), and only those before `samples`.
 */
std::vector<Ev> Oracle(const std::vector<uint8_t>& bytes, double beat, int64_t samples,
                       double rate, double tempo, uint32_t seed = EngineRunner::kSeed)
{
  std::vector<Ev> out;
  MidiseqPatch* patch = nullptr;
  midiseq_patch_prepare(bytes.data(), bytes.size(), &patch, nullptr);
  MidiseqEngineConfig config{sizeof(MidiseqEngineConfig), MIDISEQ_ABI_VERSION, seed,
                             EngineRunner::kEngineEvents, 20.};
  MidiseqEngine* engine = nullptr;
  midiseq_engine_create(&config, &patch, &engine);
  MidiseqControls c{sizeof(MidiseqControls), 0x0F, 0, 0, 1, 20.};
  midiseq_engine_set_controls(engine, &c);
  midiseq_engine_start(engine, beat, MIDISEQ_NONE);
  const double spb = rate * 60. / tempo;
  const double end = beat + samples / spb;
  std::vector<MidiseqEvent> buf(EngineRunner::kEngineEvents);
  // AllOutDedupe's rule (EngineRunner.h "Note ownership"): voices holding
  // each key and the sample of its last note-on
  int owners[16][128] = {};
  int64_t onAt[16][128] = {};
  for (;;)
  {
    MidiseqRender r{};
    const MidiseqResult res = midiseq_engine_render(engine, end, 1u << 30, buf.data(),
                                                    static_cast<uint32_t>(buf.size()), &r);
    for (uint32_t i = 0; i < r.written; i++)
    {
      const MidiseqEvent& e = buf[i];
      const int64_t s = static_cast<int64_t>(std::floor((e.beat - beat) * spb + 1e-6));
      if (s >= samples) continue;
      const uint8_t ch = static_cast<uint8_t>(e.channel - 1);
      const uint8_t v = static_cast<uint8_t>(std::lround(e.value));
      const int bit = 1 << (e.voice & 3);
      if (e.kind == MIDISEQ_EVENT_NOTE_ON)
      {
        uint8_t vel = static_cast<uint8_t>(std::lround(e.velocity));
        vel = vel ? vel : uint8_t{1};
        if (owners[ch][v] == 0)
          out.push_back({s, static_cast<uint8_t>(0x90 | ch), v, vel});
        else if (onAt[ch][v] != s || (owners[ch][v] & bit))
        {
          out.push_back({s, static_cast<uint8_t>(0x80 | ch), v, 0});
          out.push_back({s, static_cast<uint8_t>(0x90 | ch), v, vel});
        }
        if (owners[ch][v] == 0 || onAt[ch][v] != s || (owners[ch][v] & bit)) onAt[ch][v] = s;
        owners[ch][v] |= bit;
      }
      else if (e.kind == MIDISEQ_EVENT_NOTE_OFF && (owners[ch][v] & bit))
      {
        owners[ch][v] &= ~bit;
        if (owners[ch][v] == 0) out.push_back({s, static_cast<uint8_t>(0x80 | ch), v, 0});
      }
      else if (e.kind == MIDISEQ_EVENT_CC && e.detail != MIDISEQ_CC_SOURCE_MODULATION)
        out.push_back({s, static_cast<uint8_t>(0xB0 | ch), e.number,
                       static_cast<uint8_t>(std::min(127L, std::max(0L, std::lround(e.value))))});
    }
    if (res != MIDISEQ_PARTIAL) break;
  }
  midiseq_engine_destroy(engine);
  std::stable_sort(out.begin(), out.end(), [](const Ev& a, const Ev& b) { return a.sample < b.sample; });
  // #455's order on one sample (EngineRunner.h, "Note ownership"): a note-off
  // moves ahead of note-ons and CCs on other channels, of note-ons of other
  // keys on its own, and of its own channel's CCs other than 64, 66, 69 and
  // 120-127, stopping at anything else
  for (size_t i = 1; i < out.size(); i++)
  {
    if ((out[i].status & 0xF0) != 0x80) continue;
    for (size_t j = i; j > 0 && out[j - 1].sample == out[j].sample; j--)
    {
      const Ev& prev = out[j - 1];
      const bool sameChannel = (prev.status & 0x0F) == (out[j].status & 0x0F);
      const uint8_t cc = prev.data1;
      const bool holds = cc == 64 || cc == 66 || cc == 69 || cc >= 120;
      const bool passes = (prev.status & 0xF0) == 0x90 ? !sameChannel || prev.data1 != out[j].data1
                          : (prev.status & 0xF0) == 0xB0 ? !sameChannel || !holds
                                                          : false;
      if (!passes) break;
      std::swap(out[j - 1], out[j]);
    }
  }
  return out;
}

MidiseqPatch* Prepared(const std::vector<uint8_t>& bytes)
{
  MidiseqPatch* patch = nullptr;
  midiseq_patch_prepare(bytes.data(), bytes.size(), &patch, nullptr);
  return patch;
}

/** A saved runtime (#429's RUNT): an engine on `bytes` played `beats` from
 *  the seed, stopped and exported, as a project saved after playing; 0
 *  beats: never started. */
std::vector<uint8_t> PlayedRuntime(const std::vector<uint8_t>& bytes, double beats)
{
  MidiseqPatch* patch = Prepared(bytes);
  MidiseqEngineConfig config{sizeof(MidiseqEngineConfig), MIDISEQ_ABI_VERSION, EngineRunner::kSeed,
                             EngineRunner::kEngineEvents, 20.};
  MidiseqEngine* engine = nullptr;
  midiseq_engine_create(&config, &patch, &engine);
  if (beats > 0.)  // 0: never started, the seed's state
  {
    midiseq_engine_start(engine, 0., MIDISEQ_NONE);
    std::vector<MidiseqEvent> buf(EngineRunner::kEngineEvents);
    MidiseqRender r{};
    while (midiseq_engine_render(engine, beats, 1u << 30, buf.data(),
                                 static_cast<uint32_t>(buf.size()), &r) == MIDISEQ_PARTIAL)
    {
    }
    uint32_t written = 0;
    midiseq_engine_stop(engine, beats, buf.data(), static_cast<uint32_t>(buf.size()), &written);
  }
  MidiseqBytes* exported = nullptr;
  std::vector<uint8_t> out;
  if (midiseq_engine_snapshot_export(engine, &exported, nullptr) == MIDISEQ_OK)
  {
    const uint8_t* data = nullptr;
    size_t size = 0;
    midiseq_bytes_data(exported, &data, &size);
    out.assign(data, data + size);
  }
  midiseq_bytes_destroy(exported);
  midiseq_engine_destroy(engine);
  return out;
}

MidiseqSnapshot* Snapshot(const std::vector<uint8_t>& runtime)
{
  MidiseqSnapshot* snapshot = nullptr;
  midiseq_snapshot_prepare(runtime.data(), runtime.size(), &snapshot, nullptr);
  return snapshot;
}

void Diff(const std::vector<Ev>& got, const std::vector<Ev>& want)
{
  const size_t n = std::min(got.size(), want.size());
  for (size_t i = 0; i < n; i++)
  {
    if (!(got[i] == want[i]))
    {
      std::printf("  first difference at #%zu: got %lld %02X %d %d, want %lld %02X %d %d\n", i,
                  static_cast<long long>(got[i].sample), got[i].status, got[i].data1, got[i].data2,
                  static_cast<long long>(want[i].sample), want[i].status, want[i].data1, want[i].data2);
      return;
    }
  }
  if (got.size() != want.size()) std::printf("  sizes differ: got %zu, want %zu\n", got.size(), want.size());
}

std::vector<uint8_t> gDemo, gRandom, gSignatures;

// === Tests ==================================================================

void events_land_on_the_same_samples_whatever_the_block_size()
{
  const int64_t total = 8 * 24000;  // 8 beats at 120 BPM, 48 kHz
  const auto want = Oracle(gDemo, 0., total, 48000., 120.);
  Check(Count(want, IsOn) >= 8, "the demo patch plays notes in 8 beats (oracle)");
  const std::vector<std::vector<int>> sizes = {{512}, {64}, {1}, {1, 7, 64, 333, 512, 1000, 2}};
  const char* names[] = {"512", "64", "1", "changing (1, 7, 64, 333, 512, 1000, 2)"};
  for (size_t i = 0; i < sizes.size(); i++)
  {
    auto runner = NewRunner(gDemo);
    Host host;
    host.Run(*runner, total, sizes[i]);
    char what[160];
    snprintf(what, sizeof(what), "blocks of %s: every message on the oracle's sample", names[i]);
    const bool same = host.events == want;
    if (!same) Diff(host.events, want);
    Check(same, what);
    snprintf(what, sizeof(what), "blocks of %s: offsets inside the block and sorted", names[i]);
    Check(host.maxOffsetErrors == 0 && host.unsorted == 0, what);
  }
}

void events_follow_the_sample_rate_without_drift()
{
  for (double rate : {44100., 96000.})
  {
    const int64_t total = static_cast<int64_t>(8 * rate * 60. / 120.);
    const auto want = Oracle(gDemo, 0., total, rate, 120.);
    auto runner = NewRunner(gDemo);
    runner->RequestReset(rate);
    Host host;
    host.rate = rate;
    host.Run(*runner, total, {441, 128, 1024});
    char what[120];
    snprintf(what, sizeof(what), "%.0f Hz, odd block sizes: same messages on the same samples", rate);
    if (!(host.events == want)) Diff(host.events, want);
    Check(host.events == want, what);
  }
}

void an_event_on_a_block_boundary_is_never_pulled_into_the_previous_block()
{
  // 120 BPM at 48 kHz: a sixteenth is 6000 samples, so with 6000-sample
  // blocks every step falls exactly on a block start
  const int64_t total = 4 * 24000;
  const auto want = Oracle(gDemo, 0., total, 48000., 120.);
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, total, {6000});
  int onBoundary = 0, atEnd = 0;
  for (const Ev& e : host.events)
  {
    if (e.sample % 6000 == 0) onBoundary++;
    if (e.sample % 6000 == 5999) atEnd++;
  }
  Check(onBoundary > 0 && atEnd == 0 && host.events == want,
        "events on a block boundary land at offset 0 of the next block, never at frames-1");
}

void starting_again_from_the_same_place_plays_the_same_notes()
{
  // the random-direction patch: an unseeded restart would play other notes
  auto runner = NewRunner(gRandom);
  Host host;
  host.ppq = 4.;
  host.Run(*runner, 4 * 24000, {512});
  const std::vector<Ev> first = Window(host.events, 0, 4 * 24000);
  host.playing = false;
  host.Run(*runner, 2048, {512});
  host.playing = true;
  host.ppq = 4.;
  const int64_t second = host.samples;
  host.Run(*runner, 4 * 24000, {333});
  const std::vector<Ev> again = Window(host.events, second, second + 4 * 24000);
  const auto want = Oracle(gRandom, 4., 4 * 24000, 48000., 120.);
  Check(first == want, "a first start plays the seeded sequence");
  if (!(again == want)) Diff(again, want);
  Check(again == want, "stop and play again from the same beat: the same notes on the same samples");
  Check(runner->Stats().restartsUnseeded.load() == 0, "no unseeded restart");

  // offline (Export, Freeze): same notes, no UI involved
  auto offline = NewRunner(gRandom);
  Host render;
  render.offline = true;
  render.service = false;
  render.ppq = 4.;
  render.Run(*offline, 4 * 24000, {4096});
  Check(render.events == want, "offline blocks render the same notes as real time");
}

void a_looped_offline_render_plays_every_pass_from_the_seed()
{
  // An Export over a loop brace: many restarts and no idle tick between
  // them (the main thread may be busy for the whole render). Each pass must
  // be the seeded one, as in real time with Service() between blocks.
  const auto run = [](bool offline) {
    auto runner = NewRunner(gRandom);
    Host host;
    host.offline = offline;
    host.service = !offline;
    host.ppq = 1.;
    host.cycleOn = true;
    host.cycleStart = 1.;
    host.cycleEnd = 2.;  // 1 beat = 24000 samples a pass
    host.Run(*runner, 4 * 24000 + 300, {offline ? 4096 : 512});
    host.playing = false;
    host.Block(*runner, 512);
    return std::make_pair(host.events, runner->Stats().restartsUnseeded.load());
  };
  const auto [live, liveUnseeded] = run(false);
  const auto [render, renderUnseeded] = run(true);
  if (!(render == live)) Diff(render, live);
  Check(liveUnseeded == 0 && renderUnseeded == 0 && render == live,
        "looped offline render with no idle tick: every pass seeded, the same notes as real time");
}

void restarts_with_no_idle_tick_reset_in_place_from_the_seed_without_allocating()
{
  // #442 made midiseq_engine_reset process-safe: every restart resets the
  // one engine in place on the process thread. With the main thread never
  // running Service() (busy, or the editor and OnIdle stalled), each pass
  // must still be the seeded one, in real time, and allocate nothing.
  auto runner = NewRunner(gRandom);
  Host host;
  host.service = false;
  host.playing = false;
  host.Block(*runner, 512);  // adopts the engine, stopped
  const auto want = Oracle(gRandom, 4., 24000, 48000., 120.);
  bool same = true;
  gHeapCalls = 0;
  for (int pass = 0; pass < 4; pass++)
  {
    host.playing = true;
    host.ppq = 4.;
    const int64_t from = host.samples;
    host.Run(*runner, 24000, {512});
    const std::vector<Ev> got = Window(host.events, from, from + 24000);
    if (!(got == want))
    {
      std::printf("  pass %d:\n", pass);
      Diff(got, want);
      same = false;
    }
    host.playing = false;
    host.Run(*runner, 1024, {512});
  }
  const long heapCalls = gHeapCalls;
  Check(same && runner->Stats().restartsUnseeded.load() == 0,
        "four restarts with no Service() between them: each plays the seeded notes");
  char what[160];
  snprintf(what, sizeof(what), "and the in-place resets made %ld heap calls on the process thread",
           heapCalls);
  Check(heapCalls == 0 && runner->Stats().starts.load() == 4, what);
}

void stopping_releases_every_held_note_at_the_stop()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});  // stop mid-note
  const size_t before = host.events.size();
  const uint32_t sounding = runner->Stats().sounding.load();
  host.playing = false;
  host.Block(*runner, 512);
  bool offsAtZero = true;
  for (size_t i = before; i < host.events.size(); i++)
    offsAtZero = offsAtZero && IsOff(host.events[i]) && host.events[i].sample == host.samples - 512;
  Check(sounding > 0, "a note was sounding at the stop");
  Check(offsAtZero && host.events.size() - before == sounding,
        "stop: one note-off per sounding note, at the stop block's first sample");
  Check(Stuck(host.events) == 0 && runner->Stats().sounding.load() == 0, "nothing stuck after stop");
  host.Run(*runner, 24000, {512});
  Check(host.events.size() - before == sounding, "nothing is sequenced while the host is stopped");
}

void a_seek_while_playing_releases_notes_then_plays_the_new_place()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 3 * 24000 + 100, {512});
  const uint32_t sounding = runner->Stats().sounding.load();
  host.ppq = 10.;  // the user clicks beat 10 while playing
  const int64_t jump = host.samples;
  host.Run(*runner, 2 * 24000, {512});
  std::vector<Ev> at = Window(host.events, jump, jump + 1);
  int offsFirst = 0;
  for (const Ev& e : at)
  {
    if (!IsOff(e)) break;
    offsFirst++;
  }
  const auto want = Oracle(gDemo, 10., 2 * 24000, 48000., 120.);
  std::vector<Ev> after = Window(host.events, jump, jump + 2 * 24000);
  after.erase(after.begin(), after.begin() + offsFirst);
  Check(sounding > 0 && offsFirst == static_cast<int>(sounding),
        "seek: every sounding note gets its note-off first, at the jump's sample");
  if (!(after == want)) Diff(after, want);
  Check(after == want, "seek: then the new position plays from the seed");
  Check(runner->Stats().seeks.load() == 1, "counted as one seek");
  Check(Stuck(host.events) - static_cast<int>(runner->Stats().sounding.load()) == 0,
        "no note stuck across the seek");
}

/** Same messages, each within one sample (a restart's fractional start). */
bool SameWithinOneSample(const std::vector<Ev>& a, const std::vector<Ev>& b)
{
  if (a.size() != b.size()) return false;
  for (size_t i = 0; i < a.size(); i++)
    if (std::llabs(a[i].sample - b[i].sample) > 1 || a[i].status != b[i].status ||
        a[i].data1 != b[i].data1 || a[i].data2 != b[i].data2)
      return false;
  return true;
}

void a_hosts_signature_changes_play_the_bars_the_patch_would()
{
  // #457. The fixture's patch is in 7/8 for bars 1-2 (beats 0-7), 3/4 for
  // bars 3-5 (7-16), then 4/4, with paces of 1 and 2 bars. A host with that
  // signature track, sending no bar position (as Live 11), reports each
  // change from the block that starts on it, and the plug-in follows the
  // host's signature, not the patch's: the notes must fall exactly where the
  // patch alone puts them. The follower finds each bar line from the
  // signature before it (HostMeterFollower). Blocks of 500 and 1000 samples
  // start on beats 7 and 16; a change reported a block late is re-timed in
  // the engine (instance.rs a_hosts_change_to_three_four...), all but a
  // bar-paced ratchet's hits already sent. One dot is left out: voice 2's
  // (channel 2) 2-bar dot from beat 13 spans the change on 16 before the
  // host reports it, so its ratchets keep 3/4 spacing (abi.rs
  // a_hosts_signature_track_plays_the_bars_the_patch_plays). At 112.5
  // BPM and 48 kHz a beat is 25600 samples, so 400- and 800-sample blocks
  // are 1/64 and 1/32 beat: the host's PPQ adds up exactly, and blocks
  // start on beats 7 and 16 with no rounding either side.
  const int64_t total = 24 * 25600;
  const auto seen = [](std::vector<Ev> v) {
    v.erase(std::remove_if(v.begin(), v.end(),
                           [](const Ev& e) {
                             return (e.status & 0x0F) == 1 && e.sample >= 13 * 25600 &&
                                    e.sample < 20 * 25600;
                           }),
            v.end());
    return v;
  };
  const auto want = seen(Oracle(gSignatures, 0., total, 48000., 112.5));
  for (int size : {400, 800})
  {
    auto runner = NewRunner(gSignatures);
    Host host;
    host.tempo = 112.5;
    host.reportTimeSig = true;
    while (host.samples < total)
    {
      host.timeSigNumerator = host.ppq < 7. ? 7 : host.ppq < 16. ? 3 : 4;
      host.timeSigDenominator = host.ppq < 7. ? 8 : 4;
      host.Block(*runner, static_cast<int>(std::min<int64_t>(size, total - host.samples)));
    }
    const std::vector<Ev> got = seen(host.events);
    const bool same = SameWithinOneSample(got, want);
    if (!same) Diff(got, want);
    char what[128];
    std::snprintf(what, sizeof what,
                  "%d-sample blocks: the host's 7/8, 3/4, 4/4 land the bar paces on the patch's bars",
                  size);
    Check(Count(want, IsOn) >= 8 && same && runner->Stats().engineErrors.load() == 0, what);
  }
}

void a_host_with_bar_positions_numbers_the_bars_after_a_change_as_it_counts_them()
{
  // #457: a host that sends barPositionMusic (REAPER) gives where each bar
  // starts, never its number. 4 bars of 4/4 (beats 0-16), then 3/4: the bar
  // on beat 16 is bar 5 and the one on 19 bar 6, as the host's own clock
  // counts them. Dividing the bar position by the new bar's length instead
  // reads bars 6 and 7 (16 / 3 = 5.33): the clock skips a bar at the change.
  auto runner = NewRunner(gDemo);
  Host host;
  host.reportTimeSig = true;
  host.reportBarPosition = true;
  double barAt16 = 0., barAt19 = 0.;
  while (host.ppq < 20.)
  {
    const bool threeFour = host.ppq >= 16.;
    host.timeSigNumerator = threeFour ? 3 : 4;
    host.barPosition = threeFour ? 16. + std::floor((host.ppq - 16.) / 3.) * 3.
                                 : std::floor(host.ppq / 4.) * 4.;
    host.Block(*runner, 512);
    const double bar = runner->Stats().meterBar.load();
    if (host.barPosition == 16.) barAt16 = bar;
    if (host.barPosition == 19.) barAt19 = bar;
  }
  char what[128];
  std::snprintf(what, sizeof what,
                "the bars from a change to 3/4 on beat 16 are 5 and 6 (got %g and %g)", barAt16,
                barAt19);
  Check(barAt16 == 5. && barAt19 == 6., what);
}

std::vector<Ev> WithoutOffsAtZero(std::vector<Ev> v)
{
  v.erase(std::remove_if(v.begin(), v.end(), [](const Ev& e) { return e.sample == 0 && IsOff(e); }),
          v.end());
  return v;
}

void a_loop_wrap_restarts_at_the_cycle_start_with_no_stuck_note()
{
  // loop brace over beats 1..3 (2 beats = 48000 samples); 700-sample blocks
  // straddle the wraps, so the cycle end falls inside a block
  for (bool reported : {true, false})
  {
    auto runner = NewRunner(gDemo);
    Host host;
    host.ppq = 1.;
    host.cycleOn = true;
    host.reportCycle = reported;
    host.cycleStart = 1.;
    host.cycleEnd = 3.;
    host.Run(*runner, 3 * 48000 + 500, {700});
    host.playing = false;
    host.Block(*runner, 512);
    const char* how = reported ? "cycle reported: split inside the block"
                               : "cycle not reported: a jump at the next block";
    char what[200];
    Check(host.wraps.size() == 3, "the simulated host wrapped three times");
    bool passes = host.wraps.size() == 3;
    for (size_t k = 0; passes && k < host.wraps.size(); k++)
    {
      // where the engine restarted, and from which beat
      int64_t at = host.wraps[k];
      double beat = 1.;
      if (!reported)
      {
        for (const auto& [sample, ppq] : host.blocks)
          if (sample >= at) { at = sample; beat = ppq; break; }
      }
      const int64_t next = k + 1 < host.wraps.size() ? host.wraps[k + 1] : host.samples - 512;
      const auto got = WithoutOffsAtZero(Window(host.events, at, next));
      // reported: each pass replays the first, from the seed, at the cycle
      // start; unreported: a seeded start at the beat the host is on
      const auto want = Oracle(gDemo, beat, next - at, 48000., 120.);
      if (!SameWithinOneSample(got, want)) Diff(got, want);
      passes = SameWithinOneSample(got, want);
    }
    snprintf(what, sizeof(what), "loop wrap (%s): every pass is a seeded start, the same each time", how);
    Check(passes, what);
    snprintf(what, sizeof(what), "loop wrap (%s): no note stuck across three wraps", how);
    Check(Stuck(host.events) == 0 && runner->Stats().sounding.load() == 0, what);
    if (reported)
      Check(runner->Stats().loopWraps.load() == 3 && runner->Stats().seeks.load() == 0,
            "three wraps counted inside blocks, no seek");
    else
      Check(runner->Stats().seeks.load() == 3, "an unreported loop is seen as a jump (seek)");
  }
}

void a_tempo_change_keeps_playing_without_a_restart_or_a_doubled_note()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 2 * 24000, {512});  // beats 0..2 at 120
  host.tempo = 90.;                     // a jump in tempo; PPQ continues
  const double ppqAtChange = host.ppq;
  const int64_t change = host.samples;
  host.Run(*runner, 2 * 32000, {512});  // beats 2..4 at 90 (32000 samples a beat)
  Check(runner->Stats().starts.load() == 1 && runner->Stats().seeks.load() == 0,
        "tempo change: no restart, no seek");
  // oracle at 120 for beats 0..4 gives the beat of each event; after the
  // change they must land at change + (beat - 2) x 32000
  const auto beats = Oracle(gDemo, 0., 4 * 24000, 48000., 120.);
  std::vector<Ev> want;
  for (const Ev& e : beats)
  {
    if (e.sample < 2 * 24000) want.push_back(e);
    else want.push_back({change + static_cast<int64_t>(std::floor((e.sample - 2 * 24000) * 32000. / 24000. + 1e-6)),
                         e.status, e.data1, e.data2});
  }
  // a note-off that falls after the change keeps its beat, so the oracle's
  // mapping is exact only within a sample of rounding
  bool close = host.events.size() == want.size();
  for (size_t i = 0; close && i < want.size(); i++)
    close = std::llabs(host.events[i].sample - want[i].sample) <= 1 && host.events[i].status == want[i].status &&
            host.events[i].data1 == want[i].data1;
  if (!close) Diff(host.events, want);
  Check(std::fabs(ppqAtChange - 2.) < 1e-9 && close,
        "tempo change: events after it sit at their beats at the new tempo, none doubled or missing");

  // A tempo change half-way through a block: the host reports one tempo per
  // block (120 here), then integrates 120 for half the block and 90 for the
  // rest, and reports 90 from the next block. The position is then ~64
  // samples off a constant-tempo prediction; that is not a seek.
  auto mid = NewRunner(gDemo);
  Host ramp;
  ramp.Run(*mid, 2 * 24000, {512});
  const double before = ramp.ppq;
  ramp.Block(*mid, 512);  // reported 120, advanced 512 x 120
  ramp.ppq = before + 256 * 120. / 60. / 48000. + 256 * 90. / 60. / 48000.;
  ramp.tempo = 90.;
  ramp.Run(*mid, 2 * 32000, {512});
  ramp.playing = false;
  ramp.Block(*mid, 512);
  Check(mid->Stats().seeks.load() == 0 && mid->Stats().starts.load() == 1 && Stuck(ramp.events) == 0,
        "a tempo change inside a block is followed, not taken for a seek");
}

void a_sample_rate_change_releases_notes_and_plays_on_cleanly()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});
  const uint32_t sounding = runner->Stats().sounding.load();
  // the host deactivates, calls setupProcessing at 96 kHz, reactivates
  runner->RequestReset(96000.);
  host.rate = 96000.;
  const int64_t at = host.samples;
  host.Run(*runner, 96000, {1024});
  std::vector<Ev> first = Window(host.events, at, at + 1);
  int offs = 0;
  for (const Ev& e : first)
    if (IsOff(e)) offs++;
  Check(sounding > 0 && offs == static_cast<int>(sounding),
        "sample-rate change: held notes get their note-offs in the first block after");
  Check(runner->Stats().starts.load() == 2, "and the engine starts again at the host's position");
  host.playing = false;
  host.Block(*runner, 512);
  Check(Stuck(host.events) == 0, "no note stuck across the sample-rate change");
}

void a_reactivation_with_the_host_stopped_still_releases_held_notes()
{
  // deactivated mid-note, reactivated, and the host is stopped by then: the
  // transport sees no stop (its history was reset), the release must still go
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});
  const uint32_t sounding = runner->Stats().sounding.load();
  runner->RequestReset(48000.);
  host.playing = false;
  host.Block(*runner, 512);
  Check(sounding > 0 && Stuck(host.events) == 0 && runner->Stats().sounding.load() == 0,
        "reactivated with the host stopped: held notes released in the first block");
}

void nothing_is_sequenced_before_beat_zero_in_a_count_in()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.ppq = -1.;  // one beat of pre-roll
  host.Run(*runner, 24000 + 4 * 24000, {700});
  const auto want = Oracle(gDemo, 0., 4 * 24000, 48000., 120.);
  const std::vector<Ev> pre = Window(host.events, 0, 24000);
  const std::vector<Ev> after = Window(host.events, 24000, 24000 + 4 * 24000);
  if (!(after == want)) Diff(after, want);
  Check(pre.empty() && after == want, "pre-roll: silent until beat 0, then the sequence from its sample");
}

void the_process_thread_never_allocates_or_frees()
{
  // the hook must see the Rust engine's own allocations, or a zero below
  // proves nothing: preparing a patch allocates in Rust
  gHeapCalls = 0;
  gCounting = true;
  MidiseqPatch* probe = nullptr;
  midiseq_patch_prepare(gDemo.data(), gDemo.size(), &probe, nullptr);
  midiseq_patch_destroy(probe);
  gCounting = false;
  Check(gHeapCalls > 0, "the heap hook sees the engine's allocations (so a zero below means something)");
  gHeapCalls = 0;
  gCounting = true;
  {
    std::vector<int> grown;
    grown.push_back(static_cast<int>(gDemo.size()));
  }
  gCounting = false;
  Check(gHeapCalls > 0, "and C++ allocations in this exe");

  auto runner = NewRunner(gRandom);
  Host host;
  host.Block(*runner, 512);  // adopts the engine: still no allocation
  gHeapCalls = 0;
  host.Run(*runner, 4 * 24000, {512, 1, 64});
  host.ppq = 1.;  // seek: a restart, reset in place
  host.Run(*runner, 24000, {512});
  host.cycleOn = true;
  host.cycleStart = 0.;
  host.cycleEnd = 2.;
  host.ppq = 1.5;
  host.Run(*runner, 3 * 24000, {1000});
  runner->SubmitPatch(gDemo.data(), gDemo.size(), nullptr);  // control side: allowed
  const long before = gHeapCalls;
  host.Run(*runner, 24000, {512});  // adopts it on the process thread
  {
    // a restore (#429), prepared and created on the control side
    MidiseqPatch* restored = Prepared(gRandom);
    MidiseqSnapshot* runtime = Snapshot(PlayedRuntime(gRandom, 2.));
    runner->SubmitRestore(restored, runtime, 3);
  }
  host.Run(*runner, 24000, {512});  // released and adopted on the process thread
  host.tempo = 97.;
  host.Run(*runner, 24000, {512});
  runner->RequestPanic();
  host.Run(*runner, 4096, {512});
  host.playing = true;
  host.ppq = 8.;
  host.Run(*runner, 24000, {512});
  {
    MidiOut out[64];
    gCounting = true;
    runner->ReleaseForBypass(out, 64);
    runner->ReleaseForBypass(out, 64);
    gCounting = false;
  }
  host.Block(*runner, 0);  // a parameter-flush call
  host.playing = false;
  host.Run(*runner, 4096, {512});
  {
    // a runtime export (#429): lent at a stopped block end, exported and
    // returned on the control side, a start that takes the loan back
    runner->RequestRuntimeExport();
    host.Block(*runner, 512);
    host.playing = true;
    host.Block(*runner, 512);
    std::vector<uint8_t> runtime;
    uint64_t generation = 0;
    runner->TakeRuntimeExport(runtime, generation);  // control side: allowed
    host.Run(*runner, 4096, {512});
    host.playing = false;
    host.Run(*runner, 1024, {512});
  }
  // #428: host MIDI input while playing and stopped (QueueInput is the
  // process thread's, from ProcessMidiMsg), and an audition while stopped
  const auto input = [&](int n) {
    gCounting = true;
    for (int i = 0; i < n; i++)
      runner->QueueInput(i % 512, static_cast<uint8_t>(i % 2 ? 0xB0 : 0x90), 60, 100);
    gCounting = false;
  };
  input(300);  // past kMaxBlockInputs: the overflow is counted, not grown
  host.Block(*runner, 512);
  std::vector<MidiseqEvent> audition;  // control side: allowed
  for (int i = 0; i < 64; i++) audition.push_back(Note(i / 16., i % 2 == 0, i % 4, 60 + i % 8));
  runner->SubmitAudition(audition.data(), static_cast<int>(audition.size()), 4.);
  input(40);
  host.Run(*runner, 4 * 24000, {512});
  host.playing = true;
  input(40);
  host.Run(*runner, 24000, {512});
  runner->RequestPanic();
  input(10);
  host.Run(*runner, 2048, {512});
  {
    // #430: host parameter points (more than a block keeps), an editor
    // field set, a flush call and the published changes
    host.playing = true;
    host.Run(*runner, 4096, {512});
    gCounting = true;
    for (int i = 0; i < 300; i++)
      runner->QueueParam(i % 512, static_cast<uint32_t>(i % 10), (i % 3) / 2.);
    gCounting = false;
    puncher::LiveControls edit;
    edit.accentAmount = 33.;
    runner->SetLive(edit, puncher::kAllLiveFields);  // control side: allowed
    host.Run(*runner, 24000, {512});
    gCounting = true;
    runner->QueueParam(0, puncher::kParamHold, 1.);
    runner->FlushParams();
    gCounting = false;
    puncher::LiveControls played;
    uint32_t fields = 0;
    runner->TakeHostChanges(played, fields);  // control side
    host.playing = false;
    host.Run(*runner, 1024, {512});
  }
  char what[200];
  snprintf(what, sizeof(what),
           "play, seek, loop wraps, patch adoption, restore, runtime export, tempo change, panic, "
           "bypass, stop, host input, audition, host parameters: %ld heap calls on the process thread",
           gHeapCalls);
  Check(gHeapCalls == 0 && before == 0, what);
}

void a_block_renders_well_inside_its_real_time_period()
{
  // the dense random-direction patch at 200 BPM, 512-sample blocks at 48 kHz
  // (10.67 ms each); a loose bound, for regressions by orders of magnitude
  auto runner = NewRunner(gRandom);
  Host host;
  host.tempo = 200.;
  host.service = true;
  LARGE_INTEGER freq, a, b;
  QueryPerformanceFrequency(&freq);
  double worst = 0.;
  for (int i = 0; i < 2000; i++)
  {
    QueryPerformanceCounter(&a);
    host.Block(*runner, 512);
    QueryPerformanceCounter(&b);
    worst = std::max(worst, (b.QuadPart - a.QuadPart) * 1000. / freq.QuadPart);
  }
  char what[120];
  snprintf(what, sizeof(what), "worst block %.3f ms of a 10.67 ms period (bound: 2 ms)", worst);
  Check(worst < 2., what);
}

void a_patch_handed_over_mid_play_takes_effect_without_a_restart()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000, {512});
  runner->SubmitPatch(gRandom.data(), gRandom.size(), nullptr);
  host.Run(*runner, 24000, {512});
  Check(runner->Stats().patchesAdopted.load() == 1 && runner->Stats().starts.load() == 1,
        "a patch edit while playing is adopted at a block start, transport kept");
  host.playing = false;
  host.Block(*runner, 512);
  Check(Stuck(host.events) == 0, "no note stuck across the patch change");
}

void a_muted_voice_sends_no_note_and_no_orphan_note_off()
{
  auto runner = NewRunner(gDemo);
  puncher::LiveControls muted;
  muted.mutedMask = 0x0F;  // all four muted
  runner->SetLive(muted, 0xF0);
  Host host;
  host.Run(*runner, 4 * 24000, {512});
  host.playing = false;
  host.Block(*runner, 512);
  Check(Count(host.events, IsOn) == 0 && Count(host.events, IsOff) == 0,
        "muted voices: no note-on, and their note-offs are not sent either");
}

void a_panic_releases_everything_and_waits_for_the_next_host_start()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});
  runner->RequestPanic();
  const size_t before = host.events.size();
  host.Run(*runner, 24000, {512});
  Check(Stuck(host.events) == 0 && Count(Window(host.events, 0, host.samples), IsOn) ==
                                     Count(std::vector<Ev>(host.events.begin(), host.events.begin() + before), IsOn),
        "panic: every note off, and nothing new until the host restarts");
  host.playing = false;
  host.Block(*runner, 512);
  host.playing = true;
  host.ppq = 0.;
  host.Run(*runner, 24000, {512});
  Check(Count(host.events, IsOn) > Count(std::vector<Ev>(host.events.begin(), host.events.begin() + before), IsOn),
        "and plays again once the host starts again");
}

void bypass_releases_held_notes()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});
  const uint32_t sounding = runner->Stats().sounding.load();
  MidiOut out[64];
  const int n = runner->ReleaseForBypass(out, 64);
  int offs = 0;
  for (int i = 0; i < n; i++)
    if ((out[i].status & 0xF0) == 0x80 && out[i].offset == 0) offs++;
  Check(sounding > 0 && offs == static_cast<int>(sounding) && runner->Stats().sounding.load() == 0,
        "bypass: every held note released at once");
}

void a_step_queued_in_an_old_epoch_is_dropped()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 4096, {512});
  const uint64_t epoch = runner->Epoch();
  runner->QueueStep(1, epoch);
  host.Block(*runner, 512);
  Check(runner->Stats().queuedApplied.load() == 1, "a step queued in the current epoch is applied");
  runner->QueueStep(1, epoch);
  host.ppq = 20.;  // a seek in between
  host.Block(*runner, 512);
  Check(runner->Stats().queuedStale.load() == 1, "one queued before a seek is dropped as stale");
}

// --- #429: a restored project through the runner ----------------------------

void a_restored_project_plays_from_its_seed_not_from_its_saved_runtime()
{
  // An instance whose editor never opened gets only setState: no patch has
  // reached the runner before the restore. The chunk's runtime was saved
  // after playing (its RNG moved on); the first play must still be the one a
  // fresh instance given the same document plays (#429/#441: a restart
  // returns to the seed).
  const std::vector<uint8_t> runtime = PlayedRuntime(gRandom, 3.);
  Check(!runtime.empty(), "a played engine's runtime exports");
  const auto want = Oracle(gRandom, 4., 4 * 24000, 48000., 120.);
  for (const uint32_t seed : {EngineRunner::kSeed, 7u})
  {
    auto runner = std::make_unique<EngineRunner>();
    runner->RequestReset(48000.);
    MidiseqPatch* patch = Prepared(gRandom);
    MidiseqSnapshot* snapshot = Snapshot(runtime);
    const MidiseqResult r = runner->SubmitRestore(patch, snapshot, seed);
    Check(r == MIDISEQ_OK && !patch && !snapshot && runner->HasEngine() && runner->Seed() == seed,
          "a restore before any patch creates the engine and takes the handles");
    Host host;
    host.ppq = 4.;
    host.Run(*runner, 4 * 24000, {512});
    const auto seeded = Oracle(gRandom, 4., 4 * 24000, 48000., 120., seed);
    char what[160];
    snprintf(what, sizeof(what),
             "restored at seed %u, editor never opened: plays what a fresh engine at that seed plays",
             seed);
    if (!(host.events == seeded)) Diff(host.events, seeded);
    Check(host.events == seeded && (seed == EngineRunner::kSeed) == (seeded == want), what);
  }
}

void a_restore_while_playing_releases_held_notes_then_plays_the_restored_patch()
{
  auto runner = NewRunner(gDemo);
  Host host;
  int guard = 0;
  do host.Block(*runner, 512);
  while (runner->Stats().sounding.load() == 0 && ++guard < 400);
  const uint32_t sounding = runner->Stats().sounding.load();
  const double beat = host.ppq;
  const int64_t from = host.samples;
  MidiseqPatch* patch = Prepared(gRandom);
  MidiseqSnapshot* snapshot = nullptr;
  runner->SubmitRestore(patch, snapshot, EngineRunner::kSeed);
  host.Run(*runner, 2 * 24000, {512});
  const std::vector<Ev> slice = Window(host.events, from, host.samples);
  int leading = 0;
  while (leading < static_cast<int>(slice.size()) && IsOff(slice[leading]) && slice[leading].sample == 0)
    leading++;
  Check(sounding > 0 && leading == static_cast<int>(sounding),
        "a restore while playing sends one note-off per sounding note, at the block start");
  const std::vector<Ev> after(slice.begin() + leading, slice.end());
  const auto want = Oracle(gRandom, beat, 2 * 24000, 48000., 120.);
  if (!(after == want)) Diff(after, want);
  Check(after == want && runner->Stats().restoresAdopted.load() == 1,
        "then the restored patch plays on from the host's position, from the seed");
  host.playing = false;
  host.Block(*runner, 512);
  Check(Stuck(host.events) == 0 && runner->Stats().forcedNoteOffs.load() == 0,
        "nothing stuck across the restore");
}

void audition_input_and_transport_still_work_after_a_restore()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.playing = false;
  host.Block(*runner, 512);
  // an audition sounding when the restore lands, and host input arriving
  // with the block that adopts it
  const std::vector<MidiseqEvent> held = {Note(0., true, 0, 62), Note(4., false, 0, 62)};
  runner->SubmitAudition(held.data(), 2, 4.);
  host.Block(*runner, 512);
  MidiseqPatch* patch = Prepared(gRandom);
  MidiseqSnapshot* snapshot = Snapshot(PlayedRuntime(gRandom, 2.));
  runner->SubmitRestore(patch, snapshot, EngineRunner::kSeed);
  runner->QueueInput(10, 0x90, 65, 98);
  const int64_t restoreAt = host.samples;
  host.Block(*runner, 512);
  const std::vector<Ev> cut = {{0, 0x80, 62, 0}};
  Check(Window(host.events, restoreAt, host.samples) == cut && !runner->Stats().auditioning.load() &&
          runner->Stats().forcedNoteOffs.load() == 0 && runner->Stats().restoresAdopted.load() == 1,
        "a restore ends a sounding audition with its own note-off at the block start");
  puncher::InputEvent first{};
  Check(runner->PopInput(first) && first.status == 0x90 && first.data1 == 65,
        "input arriving with the restore's block is still handed on");
  runner->Service();  // frees the replaced engine
  // audition (#428)
  const std::vector<MidiseqEvent> audition = {Note(0., true, 0, 60), Note(0.5, false, 0, 60)};
  const int64_t auditionAt = host.samples;
  runner->SubmitAudition(audition.data(), 2, 1.);
  host.Run(*runner, 24000, {512});
  const std::vector<Ev> heard = Window(host.events, auditionAt, host.samples);
  const std::vector<Ev> wantHeard = {{0, 0x90, 60, 100}, {12000, 0x80, 60, 0}};
  Check(heard == wantHeard, "after a restore an audition plays and ends");
  // host MIDI input, for the recorder (#428)
  runner->QueueInput(10, 0x90, 64, 99);
  host.Block(*runner, 512);
  puncher::InputEvent in{};
  Check(runner->PopInput(in) && in.status == 0x90 && in.data1 == 64 && !in.sequencing,
        "host input is still stamped and handed on");
  // the host transport
  host.playing = true;
  host.ppq = 0.;
  const int64_t playAt = host.samples;
  host.Run(*runner, 2 * 24000, {512});
  const auto want = Oracle(gRandom, 0., 2 * 24000, 48000., 120.);
  const std::vector<Ev> played = Window(host.events, playAt, host.samples);
  if (!(played == want)) Diff(played, want);
  Check(played == want, "and the host's play starts the restored patch from the seed");
}

/** #473: own play with the host stopped plays what the host would from
 *  beat 0, at the patch's tempo when the host reports none. */
void own_play_with_the_host_stopped_plays_what_the_host_would()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.playing = false;
  host.reportTempo = false;  // the patch's tempo (90) plays, not 120
  host.Block(*runner, 512);
  runner->PlayOwn(-1, 90.);
  const int64_t at = host.samples;
  host.Run(*runner, 2 * 24000, {512, 333, 1024});
  const auto want = Oracle(gDemo, 0., 2 * 24000, 48000., 90.);
  const std::vector<Ev> played = Window(host.events, at, host.samples);
  if (!(played == want)) Diff(played, want);
  Check(!want.empty() && played == want, "own play: the host's run from beat 0, sample for sample");
  Check(host.ppq == 0., "own play: the host's position stays put");
  // the host starting: own play's held notes off at its first sample
  // (the demo's notes are short: often none), then the host's run from its
  // position as a fresh start, exactly what the host alone plays there
  const uint32_t held = runner->Stats().sounding.load();
  host.reportTempo = true;
  host.playing = true;
  host.ppq = 16.;
  const int64_t takeAt = host.samples;
  host.Run(*runner, 24000, {512});
  std::vector<Ev> taken = Window(host.events, takeAt, host.samples);
  uint32_t leadingOffs = 0;
  while (leadingOffs < taken.size() && taken[leadingOffs].sample == 0 &&
         (taken[leadingOffs].status & 0xF0) == 0x80)
    leadingOffs++;
  taken.erase(taken.begin(), taken.begin() + leadingOffs);
  const auto hostRun = Oracle(gDemo, 16., 24000, 48000., 120.);
  if (!(taken == hostRun)) Diff(taken, hostRun);
  Check(leadingOffs == held && !hostRun.empty() && taken == hostRun &&
          runner->Stats().ownTakeovers.load() == 1 && !runner->Stats().ownPlaying.load(),
        "own play: the host starting releases its notes, then plays the host's run from its position");
  host.playing = false;
  host.Run(*runner, 24000, {512});
  Check(runner->Stats().sounding.load() == 0 && !runner->Stats().sequencing.load(),
        "own play: the host stopping doesn't bring it back");
  runner->SetArmed(true);
  runner->PlayOwn(-1, 120.);
  host.Run(*runner, 4096, {512});
  Check(!runner->Stats().ownPlaying.load() && runner->Stats().ownRefused.load() == 1,
        "own play: refused while record is armed");
}

/** One export round as OnIdle runs it: request, a block, take. */
std::vector<uint8_t> ExportRuntime(EngineRunner& runner, Host& host)
{
  runner.RequestRuntimeExport();
  host.Block(runner, 512);
  std::vector<uint8_t> out;
  uint64_t generation = 0;
  runner.TakeRuntimeExport(out, generation);
  return out;
}

void the_saved_runtime_is_the_last_stopped_state_and_round_trips_through_a_restore()
{
  auto runner = NewRunner(gRandom);
  Host host;
  host.Run(*runner, 3 * 24000, {512});  // the host plays
  runner->RequestRuntimeExport();
  host.Run(*runner, 4096, {512});
  std::vector<uint8_t> whilePlaying;
  uint64_t generation = 0;
  Check(!runner->TakeRuntimeExport(whilePlaying, generation) && whilePlaying.empty(),
        "while the host plays the engine is never lent: nothing is exported");
  host.playing = false;
  host.Block(*runner, 512);  // the stop; the engine is lent at the block's end
  std::vector<uint8_t> saved;
  Check(runner->TakeRuntimeExport(saved, generation) && !saved.empty() &&
          generation == runner->RuntimeGeneration(),
        "once the host stops the engine is lent and its runtime exported, at the current generation");
  // a project saved with it, reopened in a new instance, saves it again
  auto restored = std::make_unique<EngineRunner>();
  restored->RequestReset(48000.);
  MidiseqPatch* patch = Prepared(gRandom);
  MidiseqSnapshot* snapshot = Snapshot(saved);
  restored->SubmitRestore(patch, snapshot, EngineRunner::kSeed);
  Host other;
  other.playing = false;
  other.Block(*restored, 512);
  Check(ExportRuntime(*restored, other) == saved,
        "save, restore, save through the runner: the same runtime comes back");
}

void a_host_start_while_the_engine_is_lent_takes_it_back_and_keeps_the_downbeat()
{
  // The lend lasts until the next OnIdle (tens of ms). A start in that window
  // used to leave the engine alone for a block and then start it from the
  // host's position, so the first block's notes (the downbeat) never played.
  // The process thread now takes back a loan the control side hasn't begun
  // exporting.
  auto runner = NewRunner(gDemo);
  Host host;
  host.playing = false;
  host.Block(*runner, 512);
  runner->RequestRuntimeExport();
  host.Block(*runner, 512);  // lent at its end; the control side hasn't taken it yet
  host.playing = true;
  host.ppq = 0.;
  const int64_t at = host.samples;
  host.Run(*runner, 24000, {512});
  const auto want = Oracle(gDemo, 0., 24000, 48000., 120.);
  const std::vector<Ev> got = Window(host.events, at, host.samples);
  if (!(got == want)) Diff(got, want);
  Check(got == want && runner->Stats().starts.load() == 1 &&
          runner->Stats().loanDelayedBlocks.load() == 0,
        "a host start while the engine is lent takes it back: every note on time, the downbeat too");
  std::vector<uint8_t> bytes;
  uint64_t generation = 0;
  Check(!runner->TakeRuntimeExport(bytes, generation) && bytes.empty(),
        "and the control side finds no loan to export from");
  host.playing = false;
  host.Block(*runner, 512);  // stopped: lent again (the request stands)
  Check(runner->TakeRuntimeExport(bytes, generation) && !bytes.empty(),
        "the next stopped block lends it again");
  Check(Stuck(host.events) == 0 && runner->Stats().engineErrors.load() == 0,
        "nothing stuck, no engine error");
}

void an_offline_render_never_waits_for_a_loan_the_idle_timer_hasnt_returned()
{
  // A loan made by a stopped real-time block is returned only by OnIdle. An
  // offline render that starts before then (or with the main thread busy
  // driving the render) must still play every note from its first block.
  auto runner = NewRunner(gRandom);
  Host host;
  host.playing = false;
  host.Block(*runner, 512);
  runner->RequestRuntimeExport();
  host.Block(*runner, 512);  // lent; no OnIdle runs from here on
  host.offline = true;
  host.playing = true;
  host.ppq = 0.;
  const int64_t at = host.samples;
  host.Run(*runner, 2 * 24000, {4096});
  const auto want = Oracle(gRandom, 0., 2 * 24000, 48000., 120.);
  const std::vector<Ev> got = Window(host.events, at, host.samples);
  if (!(got == want)) Diff(got, want);
  Check(got == want && runner->Stats().loanDelayedBlocks.load() == 0,
        "an offline render during a loan plays what it plays with none, from its first block");
}

void a_loan_from_the_engine_a_restore_replaced_is_never_exported()
{
  // OnIdle adopts a host restore before servicing the runtime. A loan the
  // process thread made from the old engine just before must not become the
  // restored project's RUNT (the old project's runtime beside the new
  // document, kept until the next stop).
  auto runner = NewRunner(gRandom);
  Host host;
  host.playing = false;
  host.Block(*runner, 512);
  runner->RequestRuntimeExport();
  host.Block(*runner, 512);  // the old engine (seed 1) is lent
  MidiseqPatch* patch = Prepared(gRandom);
  MidiseqSnapshot* snapshot = nullptr;
  runner->SubmitRestore(patch, snapshot, 7);
  std::vector<uint8_t> bytes;
  uint64_t generation = 0;
  Check(!runner->TakeRuntimeExport(bytes, generation) && bytes.empty(),
        "the old engine's loan is returned without an export");
  host.Block(*runner, 512);  // the restored engine is adopted
  Check(runner->Stats().restoresAdopted.load() == 1, "and the restore is adopted");
  // the restored engine's own runtime, as a fresh engine at seed 7 exports it
  MidiseqPatch* fresh = Prepared(gRandom);
  MidiseqEngineConfig config{sizeof(MidiseqEngineConfig), MIDISEQ_ABI_VERSION, 7u,
                             EngineRunner::kEngineEvents, 20.};
  MidiseqEngine* engine = nullptr;
  midiseq_engine_create(&config, &fresh, &engine);
  MidiseqBytes* exported = nullptr;
  midiseq_engine_snapshot_export(engine, &exported, nullptr);
  const uint8_t* data = nullptr;
  size_t size = 0;
  midiseq_bytes_data(exported, &data, &size);
  const std::vector<uint8_t> want(data, data + size);
  midiseq_bytes_destroy(exported);
  midiseq_engine_destroy(engine);
  Check(ExportRuntime(*runner, host) == want && !want.empty(),
        "the next export is the restored engine's runtime");
}

// --- #428: note ownership, panic, audition, host MIDI input -----------------

/** A runner with no patch, the host stopped: only an audition can sound. */
std::vector<Ev> Audition(const std::vector<MidiseqEvent>& events, double length, int64_t samples)
{
  auto owned = std::make_unique<EngineRunner>();  // too big for the stack
  EngineRunner& runner = *owned;
  runner.RequestReset(48000.);
  Host host;
  host.playing = false;
  host.Block(runner, 512);
  host.events.clear();
  const int64_t start = host.samples;
  runner.SubmitAudition(events.data(), static_cast<int>(events.size()), length);
  host.Run(runner, samples, {512});
  return Window(host.events, start, host.samples);
}

void two_voices_on_one_key_send_one_note_on_and_wait_for_the_last_note_off()
{
  // AllOutDedupe: voice 0 and 1 start C4 on channel 1 together; the key's
  // note-off goes out only when voice 1, the last holder, lets go
  const auto got = Audition({Note(0., true, 0, 60), Note(0., true, 1, 60), Note(1., false, 0, 60),
                             Note(2., false, 1, 60)},
                            4., 4 * 24000);
  const std::vector<Ev> want = {{0, 0x90, 60, 100}, {48000, 0x80, 60, 0}};
  Check(got == want, "shared key: one note-on, one note-off when the last voice releases");
  if (!(got == want)) Diff(got, want);
}

// === Voices' own streams, for ports (#516) ==================================

struct PortRun
{
  std::vector<puncher::PortEvent> events;
  std::vector<Ev> host;
};

/** An audition as Audition() plays it, keeping each block's port events. */
PortRun AuditionPorts(const std::vector<MidiseqEvent>& events, double length, int64_t samples, uint32_t channels = 0)
{
  auto owned = std::make_unique<EngineRunner>();
  EngineRunner& runner = *owned;
  runner.EnablePortEvents();
  runner.SetVoiceChannels(channels);
  runner.RequestReset(48000.);
  Host host;
  host.playing = false;
  host.Block(runner, 512);
  host.events.clear();
  runner.SubmitAudition(events.data(), static_cast<int>(events.size()), length);
  PortRun run;
  for (int64_t done = 0; done < samples; done += 512)
  {
    host.Block(runner, 512);
    const puncher::PortEvent* list = nullptr;
    const int count = runner.PortEvents(list);
    run.events.insert(run.events.end(), list, list + count);
  }
  run.host = host.events;
  return run;
}

int PortCount(const PortRun& run, uint8_t kind, uint8_t voices)
{
  int n = 0;
  for (const auto& e : run.events) n += (e.message.status & 0xF0) == kind && e.voices == voices ? 1 : 0;
  return n;
}

void a_voice_sharing_a_key_still_gets_its_own_note_on_and_off_on_its_port()
{
  // The host hears one note-on and one note-off (AllOutDedupe), but voice 1's
  // port would otherwise never hear the note at all.
  const PortRun run = AuditionPorts({Note(0., true, 0, 60), Note(0., true, 1, 60), Note(1., false, 0, 60),
                                     Note(2., false, 1, 60)},
                                    4., 4 * 24000);
  Check(run.host.size() == 2, "shared key: the host still gets one note-on and one note-off");
  Check(PortCount(run, 0x90, 1) == 1 && PortCount(run, 0x90, 2) == 1,
        "shared key: each voice's port gets its own note-on");
  Check(PortCount(run, 0x80, 1) == 1 && PortCount(run, 0x80, 2) == 1,
        "shared key: each voice's port gets its own note-off, when that voice lets go");
}

void another_voices_retrigger_of_a_key_sends_nothing_to_this_voices_port()
{
  // Voice 1 takes voice 0's held key: the host's retrigger is off + on, but
  // voice 0 is still holding, so its port must not lose its note.
  const PortRun run = AuditionPorts({Note(0., true, 0, 62), Note(0.5, true, 1, 62), Note(1., false, 1, 62),
                                     Note(2., false, 0, 62)},
                                    4., 4 * 24000);
  Check(PortCount(run, 0x90, 1) == 1 && PortCount(run, 0x80, 1) == 1,
        "retrigger by another voice: this voice's port has one note, off when this voice lets go");
  Check(PortCount(run, 0x90, 2) == 1 && PortCount(run, 0x80, 2) == 1,
        "retrigger by another voice: that voice's port gets a plain note");
}

void a_cc_reaches_the_ports_of_the_voices_on_its_channel_not_the_others()
{
  // The engine's CCs belong to no voice (MIDISEQ_NO_VOICE). Voices 0 and 2 on
  // channel 1, voice 1 on channel 2, voice 3 on channel 3.
  MidiseqEvent cc{};
  cc.beat = 0.;
  cc.kind = MIDISEQ_EVENT_CC;
  cc.voice = MIDISEQ_NO_VOICE;
  cc.channel = 1;
  cc.number = 74;
  cc.value = 90;
  cc.detail = MIDISEQ_CC_SOURCE_STEP;
  const uint32_t channels = 1u | 2u << 8 | 1u << 16 | 3u << 24;
  const PortRun run = AuditionPorts({cc}, 1., 24000, channels);
  Check(PortCount(run, 0xB0, 0b0101) == 1 && run.events.size() == 1,
        "a CC goes to the voices on its channel, as one event");
}

void an_audition_cut_off_at_its_length_ends_on_the_port_too()
{
  const PortRun run = AuditionPorts({Note(0., true, 3, 64)}, 1., 2 * 24000);
  Check(PortCount(run, 0x90, 8) == 1 && PortCount(run, 0x80, 8) == 1,
        "a step audition reaches the voice's port, and its release does");
}

void a_stop_and_a_bypass_end_each_voices_notes_on_its_port()
{
  for (const bool bypass : {false, true})
  {
    auto runner = NewRunner(gDemo);
    runner->EnablePortEvents();
    Host host;
    int held[4][16][128] = {};
    const auto take = [&] {
      const puncher::PortEvent* list = nullptr;
      const int count = runner->PortEvents(list);
      for (int i = 0; i < count; i++)
      {
        const uint8_t kind = list[i].message.status & 0xF0;
        for (int v = 0; v < 4; v++)
        {
          if (!(list[i].voices & (1u << v))) continue;
          if (kind == 0x90) held[v][list[i].message.status & 15][list[i].message.data1 & 127] = 1;
          if (kind == 0x80) held[v][list[i].message.status & 15][list[i].message.data1 & 127] = 0;
        }
      }
    };
    const auto sounding = [&] {
      int n = 0;
      for (auto& voice : held)
        for (auto& channel : voice)
          for (int key : channel) n += key;
      return n;
    };
    int most = 0;
    for (int i = 0; i < 400 && (i < 20 || most == 0); i++)
    {
      host.Block(*runner, 512);
      take();
      most = sounding();
    }
    Check(most > 0, "a voice holds a note on its port when the transport ends");
    if (bypass)
    {
      MidiOut out[64];
      runner->ReleaseForBypass(out, 64);
    }
    else
    {
      host.playing = false;
      host.Block(*runner, 512);
    }
    take();
    Check(sounding() == 0, bypass ? "a bypass ends every voice's notes on its port"
                                  : "a stop ends every voice's notes on its port");
  }
}

void a_voice_outputs_runner_keeps_no_port_events()
{
  // #464's runner is a copy of a main's: it has no ports, and its notes must
  // not be sent a second time.
  auto runner = NewRunner(gDemo);
  Host host;
  int count = 0;
  for (int i = 0; i < 200; i++)
  {
    host.Block(*runner, 512);
    const puncher::PortEvent* list = nullptr;
    count += runner->PortEvents(list);
  }
  Check(count == 0 && Count(host.events, IsOn) > 0, "a runner without port events keeps none, and still plays");
}

void a_held_key_started_again_sends_its_note_off_first()
{
  // a retrigger by another voice (later sample), or by the same voice: the
  // instrument gets a note-off before the new note-on, and the key's last
  // note-off still comes only once every holder has let go
  const auto got = Audition({Note(0., true, 0, 62), Note(0.5, true, 1, 62), Note(1., true, 1, 62),
                             Note(1.5, false, 1, 62), Note(2., false, 0, 62), Note(2.5, false, 1, 62)},
                            4., 4 * 24000);
  const std::vector<Ev> want = {{0, 0x90, 62, 100},     {12000, 0x80, 62, 0}, {12000, 0x90, 62, 100},
                                {24000, 0x80, 62, 0},   {24000, 0x90, 62, 100},
                                {48000, 0x80, 62, 0}};
  Check(got == want && Stuck(got) == 0,
        "retriggers: note-off then note-on on the same sample; one final note-off");
  if (!(got == want)) Diff(got, want);
}

void a_note_off_sharing_a_sample_with_another_channels_note_on_goes_first()
{
  // #455: Live merges channels when one track records another, so voice 1's
  // G4 on channel 2 ending where voice 0's G4 on channel 1 starts must send
  // its note-off first, whatever the engine order (here on, then off), or
  // the late note-off closes the new note and Live records it zero-length
  const auto got = Audition({Note(0., true, 1, 67, 2), Note(1., true, 0, 67, 1), Note(1., false, 1, 67, 2),
                             Note(2., false, 0, 67, 1)},
                            4., 4 * 24000);
  const std::vector<Ev> want = {{0, 0x91, 67, 100}, {24000, 0x81, 67, 0}, {24000, 0x90, 67, 100},
                                {48000, 0x80, 67, 0}};
  Check(got == want && Stuck(got) == 0, "same sample, two channels: the note-off goes before the note-on");
  if (!(got == want)) Diff(got, want);
}

void a_note_off_passes_a_modulation_cc_on_its_channel_to_reach_another_channels_note_on()
{
  // #455: the engine sends a voice's random-mod CC on channel 1 right after
  // its note-on, before another voice's note-off on that sample. A CC that
  // doesn't hold notes (here 74) must not keep channel 1's note-off of G4
  // behind channel 2's note-on of G4
  MidiseqEvent cc{};
  cc.beat = 1.;
  cc.kind = MIDISEQ_EVENT_CC;
  cc.voice = 1;
  cc.channel = 1;
  cc.number = 74;
  cc.value = 90.;
  const auto got = Audition({Note(0., true, 0, 67, 1), Note(1., true, 1, 67, 2), cc, Note(1., false, 0, 67, 1),
                             Note(2., false, 1, 67, 2)},
                            4., 4 * 24000);
  const std::vector<Ev> want = {{0, 0x90, 67, 100}, {24000, 0x80, 67, 0}, {24000, 0x91, 67, 100},
                                {24000, 0xB0, 74, 90}, {48000, 0x81, 67, 0}};
  Check(got == want && Stuck(got) == 0, "a CC 74 on the note-off's channel: the note-off still goes first");
  if (!(got == want)) Diff(got, want);
}

void a_note_off_never_passes_a_sustain_cc_on_its_channel()
{
  // sustain on, then the note-off: passing it would end the note the pedal
  // holds (and CC 120-127 change what a note-off finds), so it stays
  MidiseqEvent cc{};
  cc.beat = 1.;
  cc.kind = MIDISEQ_EVENT_CC;
  cc.voice = 1;
  cc.channel = 1;
  cc.number = 64;
  cc.value = 127.;
  const auto got = Audition({Note(0., true, 0, 60), cc, Note(1., false, 0, 60)}, 4., 4 * 24000);
  const std::vector<Ev> want = {{0, 0x90, 60, 100}, {24000, 0xB0, 64, 127}, {24000, 0x80, 60, 0}};
  Check(got == want, "sustain then note-off on one sample: the order stays");
  if (!(got == want)) Diff(got, want);
}

void a_zero_length_note_keeps_its_note_on_before_its_own_note_off()
{
  // the note-off reordering (#455) never moves a note-off ahead of the
  // note-on of its own channel and key: that would leave the key stuck
  const auto got = Audition({Note(1., true, 0, 60), Note(1., false, 0, 60)}, 4., 4 * 24000);
  const std::vector<Ev> want = {{24000, 0x90, 60, 100}, {24000, 0x80, 60, 0}};
  Check(got == want && Stuck(got) == 0, "a zero-length note: note-on, then its note-off");
  if (!(got == want)) Diff(got, want);
}

void an_audition_releases_its_notes_at_its_length()
{
  // a note with no note-off in the step (a tie past it) must not hang
  const auto got = Audition({Note(0.25, true, 2, 64, 3)}, 1., 2 * 24000);
  const std::vector<Ev> want = {{6000, 0x92, 64, 100}, {24000, 0x82, 64, 0}};
  Check(got == want, "audition: a note still held at its length is released there");
  if (!(got == want)) Diff(got, want);
}

void an_audition_ends_when_the_host_starts_playing()
{
  auto owned = std::make_unique<EngineRunner>();  // too big for the stack
  EngineRunner& runner = *owned;
  runner.RequestReset(48000.);
  Host host;
  host.playing = false;
  host.Block(runner, 512);
  const std::vector<MidiseqEvent> events = {Note(0., true, 0, 65)};
  runner.SubmitAudition(events.data(), 1, 8.);
  host.Run(runner, 4096, {512});
  host.playing = true;
  const int64_t start = host.samples;
  host.Block(runner, 512);
  const auto after = Window(host.events, start, host.samples);
  Check(after.size() == 1 && after[0].sample == 0 && IsOff(after[0]) && Stuck(host.events) == 0 &&
          runner.Stats().auditionsEnded.load() == 1,
        "audition: cut, note released at the start of the first playing block");
  runner.SubmitAudition(events.data(), 1, 8.);
  host.Run(runner, 4096, {512});
  Check(runner.Stats().auditionsRefused.load() == 1 && Stuck(host.events) == 0,
        "and none starts while the host plays");
}

void stop_preview_releases_the_audition_at_the_next_block()
{
  auto owned = std::make_unique<EngineRunner>();  // too big for the stack
  EngineRunner& runner = *owned;
  runner.RequestReset(48000.);
  Host host;
  host.playing = false;
  const std::vector<MidiseqEvent> events = {Note(0., true, 0, 67), Note(4., false, 0, 67)};
  runner.SubmitAudition(events.data(), 2, 8.);
  host.Run(runner, 2048, {512});
  runner.StopAudition();
  host.Block(runner, 512);
  Check(Count(host.events, IsOn) == 1 && Count(host.events, IsOff) == 1 && Stuck(host.events) == 0 &&
          host.events.back().sample == 2048,
        "stopPreview: the audition's note released at the next block's start");
}

void a_panic_sends_all_notes_off_on_every_used_channel_after_the_note_offs()
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, 24000 + 6100, {512});
  uint16_t used = 0;
  for (const Ev& e : host.events) used = static_cast<uint16_t>(used | (1u << (e.status & 15)));
  runner->RequestPanic();
  const int64_t start = host.samples;
  host.Block(*runner, 512);
  const auto block = Window(host.events, start, host.samples);
  uint16_t cleared = 0;
  bool offsFirst = true, seenCC = false;
  for (const Ev& e : block)
  {
    if ((e.status & 0xF0) == 0xB0 && e.data1 == 123 && e.data2 == 0 && e.sample == 0)
    {
      cleared = static_cast<uint16_t>(cleared | (1u << (e.status & 15)));
      seenCC = true;
    }
    else if (IsOff(e) && seenCC)
      offsFirst = false;
  }
  char what[160];
  snprintf(what, sizeof(what), "panic: CC 123 on exactly the used channels (used %04X, sent %04X), after the note-offs",
           used, cleared);
  Check(used != 0 && cleared == used && offsFirst && Stuck(host.events) == 0, what);
  runner->RequestPanic();
  const int64_t again = host.samples;
  host.Block(*runner, 512);
  Check(Window(host.events, again, host.samples).empty(),
        "a second panic with nothing used since sends nothing");
}

/** The engine alone, from beat 0: every STEP event's (beat, step). */
std::vector<std::pair<double, int>> StepMarks(const std::vector<uint8_t>& bytes, double toBeat)
{
  std::vector<std::pair<double, int>> marks;
  MidiseqPatch* patch = nullptr;
  midiseq_patch_prepare(bytes.data(), bytes.size(), &patch, nullptr);
  MidiseqEngineConfig config{sizeof(MidiseqEngineConfig), MIDISEQ_ABI_VERSION, EngineRunner::kSeed,
                             EngineRunner::kEngineEvents, 20.};
  MidiseqEngine* engine = nullptr;
  midiseq_engine_create(&config, &patch, &engine);
  MidiseqControls c{sizeof(MidiseqControls), 0x0F, 0, 0, 1, 20.};
  midiseq_engine_set_controls(engine, &c);
  midiseq_engine_start(engine, 0., MIDISEQ_NONE);
  std::vector<MidiseqEvent> buf(EngineRunner::kEngineEvents);
  for (;;)
  {
    MidiseqRender r{};
    const MidiseqResult res = midiseq_engine_render(engine, toBeat, 1u << 30, buf.data(),
                                                    static_cast<uint32_t>(buf.size()), &r);
    for (uint32_t i = 0; i < r.written; i++)
      if (buf[i].kind == MIDISEQ_EVENT_STEP) marks.push_back({buf[i].beat, buf[i].number});
    if (res != MIDISEQ_PARTIAL) break;
  }
  midiseq_engine_destroy(engine);
  return marks;
}

void host_input_is_stamped_with_the_step_sounding_at_its_sample()
{
  // the block holds a step's start at offset 100: the message at 50 is on
  // the step before (a mark from an earlier block), the one at 300 on the
  // new one (a mark in this block)
  const auto marks = StepMarks(gDemo, 8.);
  int64_t stepSample = 0;
  for (const auto& m : marks)
  {
    const int64_t s = static_cast<int64_t>(std::floor(m.first * 24000. + 1e-6));
    if (s > 24000)
    {
      stepSample = s;
      break;
    }
  }
  Check(stepSample > 0, "the demo patch starts a step after beat 1 (oracle)");
  auto runner = NewRunner(gDemo);
  Host host;
  host.Run(*runner, stepSample - 100, {512});  // 120 BPM, 48 kHz
  const int64_t blockStart = host.samples;
  // out of order, as iPlug2 delivers CCs (parameters) before notes
  runner->QueueInput(300, 0x90, 60, 100);
  runner->QueueInput(50, 0xB1, 74, 64);
  runner->QueueInput(10, 0xE0, 0, 64);    // pitch bend: not forwarded
  runner->QueueInput(20, 0xB0, 130, 1);   // iPlug2's program-change "CC": not forwarded
  host.Block(*runner, 512);
  bool ok = true;
  std::vector<puncher::InputEvent> got;
  puncher::InputEvent event;
  while (runner->PopInput(event)) got.push_back(event);
  const int offsets[] = {50, 300};
  ok = got.size() == 2 && got[0].status == 0xB1 && got[1].status == 0x90;
  for (size_t i = 0; ok && i < got.size(); i++)
  {
    const int64_t sample = blockStart + offsets[i];
    const double beat = sample / 24000.;
    // the step whose first sample is at or before the message's
    std::pair<double, int> mark = {0., -1};
    for (const auto& m : marks)
      if (static_cast<int64_t>(std::floor(m.first * 24000. + 1e-6)) <= sample) mark = m;
    ok = got[i].sequencing && got[i].step == mark.second && mark.second >= 0 &&
         std::fabs(got[i].beat - beat) < 1e-9 && std::fabs(got[i].beatInStep - (beat - mark.first)) < 1e-9 &&
         got[i].epoch == runner->Epoch();
    if (!ok)
      std::printf("  #%zu: step %d (want %d), beat %.6f (want %.6f), in step %.6f (want %.6f)\n", i,
                  got[i].step, mark.second, got[i].beat, beat, got[i].beatInStep, beat - mark.first);
  }
  Check(ok && got[0].step != got[1].step && runner->Stats().inputIgnored.load() == 2,
        "input: notes and CCs in sample order, stamped with the step and beats into it");
  host.playing = false;
  host.Block(*runner, 512);
  runner->QueueInput(0, 0x80, 60, 0);
  host.Block(*runner, 512);
  Check(runner->PopInput(event) && !event.sequencing && event.step == -1,
        "input while the host is stopped is not on a step (the recorder's target takes it)");
  runner->QueueInput(0, 0x90, 61, 90);
  MidiOut out[64];
  runner->ReleaseForBypass(out, 64);
  host.Block(*runner, 512);
  Check(!runner->PopInput(event) && runner->Stats().inputDiscarded.load() == 1,
        "input in a bypassed block is discarded");
  Check(Count(host.events, [](const Ev& e) { return (e.status & 0xF0) == 0xE0; }) == 0,
        "input is never echoed to the output");
}

void host_input_before_a_loop_wrap_in_its_block_stays_on_the_step_sounding()
{
  // loop brace 0..2 beats (wrap at sample 48000); the block from 47600 wraps
  // at offset 400. A knob at offset 100 is still on the loop's last step
  // (begun in an earlier block), one at 450 on the first step again. The
  // wrap's release used to clear the carried step for the whole block.
  const auto marks = StepMarks(gDemo, 2.);
  auto runner = NewRunner(gDemo);
  Host host;
  host.cycleOn = true;
  host.cycleStart = 0.;
  host.cycleEnd = 2.;
  host.Run(*runner, 47600, {512});
  const int64_t blockStart = host.samples;
  runner->QueueInput(100, 0xB0, 74, 10);
  runner->QueueInput(450, 0xB0, 74, 20);
  host.Block(*runner, 512);
  std::vector<puncher::InputEvent> got;
  puncher::InputEvent event;
  while (runner->PopInput(event)) got.push_back(event);
  std::pair<double, int> before = {0., -1};
  for (const auto& m : marks)
    if (static_cast<int64_t>(std::floor(m.first * 24000. + 1e-6)) <= blockStart + 100) before = m;
  const bool carried = static_cast<int64_t>(std::floor(before.first * 24000. + 1e-6)) < blockStart;
  Check(carried && !marks.empty(), "the loop's last step begins before the wrapping block (oracle)");
  const double beat = (blockStart + 100) / 24000.;
  const bool ok = got.size() == 2 && got[0].sequencing && got[0].step == before.second &&
                  std::fabs(got[0].beatInStep - (beat - before.first)) < 1e-9 && got[1].sequencing &&
                  got[1].step == marks[0].second && std::fabs(got[1].beatInStep - 50. / 24000.) < 1e-9;
  if (got.size() == 2)
    std::printf("  before the wrap: step %d (want %d) seq %d; after: step %d (want %d), in step %.6f\n",
                got[0].step, before.second, got[0].sequencing, got[1].step, marks[0].second,
                got[1].beatInStep);
  Check(ok, "input: a message before a loop wrap in its block is on the step still sounding");
}

std::string ReadFile(const char* path)
{
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

// === Host parameters (#430) =================================================
// The host's parameter queue through QueueParam, as PuncherDev::process
// hands every point over. Granularity: each point applies at its own sample
// (the render is split there), every point of a block applies (the pinned
// iPlug2 alone would apply only the last), and automation drives the same
// fields the editor does.

constexpr int kParamBlock = 512;

/** Demo, playing from beat 0 for `samples`, 512-sample blocks, with `hook`. */
std::vector<Ev> RunDemo(int64_t samples, std::function<void(EngineRunner&, int64_t, int)> hook = {})
{
  auto runner = NewRunner(gDemo);
  Host host;
  host.beforeBlock = std::move(hook);
  host.Run(*runner, samples, {kParamBlock});
  host.playing = false;
  host.Block(*runner, kParamBlock);
  return host.events;
}

/** `events` without the notes starting at `sample`: their note-ons, and the
 *  note-off each would have had (a muted note's note-off is never sent). */
std::vector<Ev> WithoutNotesAt(const std::vector<Ev>& events, int64_t sample)
{
  std::vector<Ev> out;
  bool owed[16][128] = {};
  for (const Ev& e : events)
  {
    if (IsOn(e) && e.sample == sample)
    {
      owed[e.status & 15][e.data1] = true;
      continue;
    }
    if (IsOff(e) && owed[e.status & 15][e.data1] && e.sample > sample)
    {
      owed[e.status & 15][e.data1] = false;
      continue;
    }
    out.push_back(e);
  }
  return out;
}

void MuteAll(EngineRunner& runner, int32_t offset, bool muted)
{
  for (uint32_t v = 0; v < 4; v++) runner.QueueParam(offset, puncher::kParamMute1 + v, muted ? 1. : 0.);
}

void a_mute_point_inside_a_block_takes_effect_at_its_own_sample()
{
  const int64_t length = 4 * 24000;
  const std::vector<Ev> plain = RunDemo(length);
  // a note-on inside a block (not at its first samples), with no note-on on
  // the next two samples
  int64_t at = -1;
  for (const Ev& e : plain)
  {
    if (!IsOn(e) || e.sample < kParamBlock || e.sample % kParamBlock < 4 || e.sample % kParamBlock > 500)
      continue;
    const bool clear = std::none_of(plain.begin(), plain.end(), [&](const Ev& o) {
      return IsOn(o) && (o.sample == e.sample + 1 || o.sample == e.sample + 2);
    });
    if (clear)
    {
      at = e.sample;
      break;
    }
  }
  Check(at > 0, "params: the demo has a note-on inside a block to automate around");
  const int64_t blockStart = at - at % kParamBlock;
  const int32_t k = static_cast<int32_t>(at % kParamBlock);

  // muted on the note's sample, unmuted one sample later: only that note goes
  const std::vector<Ev> onIt = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != blockStart) return;
    MuteAll(r, k, true);
    MuteAll(r, k + 1, false);
  });
  Check(onIt == WithoutNotesAt(plain, at),
        "params: a mute point mutes from its own sample: the note on it, nothing before, nothing after "
        "its unmute in the same block");
  // one sample later: the note was already out, nothing changes
  const std::vector<Ev> after = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != blockStart) return;
    MuteAll(r, k + 1, true);
    MuteAll(r, k + 2, false);
  });
  Check(after == plain, "params: a mute point one sample after a note-on doesn't reach back to it");
}

void every_point_in_a_block_applies_not_only_the_last()
{
  // A lane that turns Mute on and off again inside one block: the pinned
  // iPlug2 hands over only each queue's last point (off), which would play
  // the block unmuted. Every point applies here.
  const int64_t length = 4 * 24000;
  const std::vector<Ev> plain = RunDemo(length);
  int64_t first = -1;
  for (const Ev& e : plain)
    if (IsOn(e) && e.sample >= kParamBlock && e.sample % kParamBlock > 0)
    {
      first = e.sample;
      break;
    }
  const int64_t blockStart = first - first % kParamBlock;
  const auto run = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != blockStart) return;
    MuteAll(r, 0, true);
    MuteAll(r, kParamBlock - 1, false);  // the queue's last point: off
  });
  int onsInBlock = 0;
  for (const Ev& e : run)
    if (IsOn(e) && e.sample >= blockStart && e.sample < blockStart + kParamBlock - 1) onsInBlock++;
  Check(first > 0 && onsInBlock == 0 && run.size() < plain.size() && Stuck(run) == 0,
        "params: two points in one block both apply (muted until the second), not only the last");
}

void an_action_point_on_a_notes_own_sample_reaches_that_note()
{
  // The engine renders events AT its target beat too, so a split that
  // stopped exactly on the point (no kSplitEpsilonBeats) would pick the
  // note on that sample before the change: Transpose would miss it. Mutes
  // can't show this (they filter at emit time); an action decided at
  // render time can.
  const int64_t length = 4 * 24000;
  const std::vector<Ev> plain = RunDemo(length);
  // a note-on inside a block with no event on the two samples before it,
  // so a change one sample earlier is the same change for every note
  int64_t at = -1;
  for (const Ev& e : plain)
  {
    if (!IsOn(e) || e.sample < kParamBlock || e.sample % kParamBlock < 4 || e.sample % kParamBlock > 500)
      continue;
    const bool clear = std::none_of(plain.begin(), plain.end(), [&](const Ev& o) {
      return o.sample == e.sample - 1 || o.sample == e.sample - 2;
    });
    if (clear)
    {
      at = e.sample;
      break;
    }
  }
  const int64_t blockStart = at - at % kParamBlock;
  const int32_t k = static_cast<int32_t>(at % kParamBlock);
  const auto transposeFrom = [&](int32_t offset) {
    return RunDemo(length, [&, offset](EngineRunner& r, int64_t start, int) {
      if (start == blockStart) r.QueueParam(offset, puncher::kParamTranspose, 1.);
    });
  };
  const std::vector<Ev> onIt = transposeFrom(k);
  const std::vector<Ev> before = transposeFrom(k - 1);
  const auto noteOnAt = [&](const std::vector<Ev>& events) {
    for (const Ev& e : events)
      if (IsOn(e) && e.sample == at) return static_cast<int>(e.data1);
    return -1;
  };
  Check(at > 0 && onIt == before && noteOnAt(onIt) != noteOnAt(plain) && Stuck(onIt) == 0,
        "params: an action point on a note's own sample reaches that note (the split stops short of it)");
}

void host_automation_and_the_same_editor_change_play_the_same_notes()
{
  // Automation drives the path the editor does (#430): Transpose and Hold
  // switched on at a block start by the host's queue or by the editor play
  // the same notes, and differently from neither.
  const int64_t length = 8 * 24000;
  const int64_t switchAt = 3 * 24000 - (3 * 24000) % kParamBlock;
  const std::vector<Ev> plain = RunDemo(length);
  const std::vector<Ev> host = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != switchAt) return;
    r.QueueParam(0, puncher::kParamTranspose, 1.);
    r.QueueParam(0, puncher::kParamHold, 1.);
  });
  const std::vector<Ev> editor = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != switchAt) return;
    puncher::LiveControls c;
    c.actions = MIDISEQ_ACTION_TRANSPOSE | MIDISEQ_ACTION_HOLD;
    r.SetLive(c, (1u << puncher::kParamTranspose) | (1u << puncher::kParamHold));
  });
  Check(host == editor && host != plain && Stuck(host) == 0,
        "params: host automation and the same editor change play the same notes (and they change them)");
}

void an_editor_change_never_overwrites_a_host_value_it_did_not_touch()
{
  auto runner = NewRunner(gDemo);
  Host host;
  puncher::LiveControls played;
  uint32_t fields = 0;
  runner->QueueParam(10, puncher::kParamMute1, 1.);  // the host mutes voice 1
  host.Block(*runner, kParamBlock);
  runner->TakeHostChanges(played, fields);
  // the editor, not having seen it yet, mutes voice 2 and restates voice 1
  // as unmuted: only the field it changed may land
  puncher::LiveControls stale;
  stale.mutedMask = 0x02;
  runner->SetLive(stale, 1u << (puncher::kParamMute1 + 1));
  host.Block(*runner, kParamBlock);
  runner->QueueParam(0, puncher::kParamAccent, 0.5);  // publishes the controls as played
  host.Block(*runner, kParamBlock);
  const bool taken = runner->TakeHostChanges(played, fields);
  Check(taken && played.mutedMask == 0x03 && played.accentAmount == 33.,  // 1 + round(0.5 * 63)
        "params: an editor change of one mute keeps the host's other mute (no stale overwrite)");
}

void host_changes_are_published_and_editor_changes_are_not_echoed()
{
  auto runner = NewRunner(gDemo);
  Host host;
  puncher::LiveControls played;
  uint32_t fields = 0;
  puncher::LiveControls edit;
  edit.mutedMask = 0x04;
  runner->SetLive(edit, 1u << (puncher::kParamMute1 + 2));
  host.Block(*runner, kParamBlock);
  const bool editorEcho = runner->TakeHostChanges(played, fields);
  runner->QueueParam(100, puncher::kParamHold, 1.);
  runner->QueueParam(200, puncher::kParamSolo, 0.5);  // Voice 2 (plain 2)
  host.Block(*runner, kParamBlock);
  const bool hostTaken = runner->TakeHostChanges(played, fields);
  const bool again = runner->TakeHostChanges(played, fields);
  Check(!editorEcho && hostTaken &&
          fields == ((1u << puncher::kParamHold) | (1u << puncher::kParamSolo)) &&
          (played.actions & MIDISEQ_ACTION_HOLD) && played.solo == 1 && played.mutedMask == 0x04 && !again,
        "params: host changes are published once with their fields; an editor change is never echoed");
  // a 0-sample flush call (VST3 sends parameters that way while stopped)
  runner->QueueParam(0, puncher::kParamAccent, 1.);
  runner->FlushParams();
  Check(runner->TakeHostChanges(played, fields) && played.accentAmount == 64.,
        "params: points in a 0-sample flush call apply at once");
  // the lane at its lowest: the editor's settings clamp below 1, so a lower
  // value would play an accent the editor can't show
  runner->QueueParam(0, puncher::kParamAccent, 0.);
  runner->FlushParams();
  Check(runner->TakeHostChanges(played, fields) && played.accentAmount == 1.,
        "params: the host's lowest accent is the browser's lowest (1)");
}

// === CC bindings (#570) =====================================================
// A CC from the host's track bound to a host parameter moves it as a host
// point would (CcBindings.h RouteHostCC, as PuncherDev::ProcessMidiMsg calls it).

void a_bound_cc_mutes_at_its_own_sample_and_allocates_nothing()
{
  const int64_t length = 4 * 24000;
  const std::vector<Ev> plain = RunDemo(length);
  int64_t at = -1;
  for (const Ev& e : plain)
  {
    if (!IsOn(e) || e.sample < kParamBlock || e.sample % kParamBlock < 4 || e.sample % kParamBlock > 500)
      continue;
    if (std::none_of(plain.begin(), plain.end(), [&](const Ev& o) {
          return IsOn(o) && (o.sample == e.sample + 1 || o.sample == e.sample + 2);
        }))
    {
      at = e.sample;
      break;
    }
  }
  const int64_t blockStart = at - at % kParamBlock;
  const int32_t k = static_cast<int32_t>(at % kParamBlock);
  // Mute 1-4 on CC 20-23 of channel 3: up (127) on the note's sample, down
  // (0) one sample later, so only that note goes, as with host points
  puncher::CcBindings bindings;
  for (uint8_t v = 0; v < 4; v++) bindings.Bind(puncher::kParamMute1 + v, 2, static_cast<uint8_t>(20 + v));
  uint32_t moved = 0;
  long heap = 0;
  const std::vector<Ev> bound = RunDemo(length, [&](EngineRunner& r, int64_t start, int) {
    if (start != blockStart) return;
    gCounting = true;
    const long before = gHeapCalls;
    for (uint8_t v = 0; v < 4; v++)
      moved |= puncher::RouteHostCC(bindings, r, k, 0xB2, static_cast<uint8_t>(20 + v), 127);
    for (uint8_t v = 0; v < 4; v++) puncher::RouteHostCC(bindings, r, k + 1, 0xB2, static_cast<uint8_t>(20 + v), 0);
    // another channel's CC 20 and a note are bound to nothing
    puncher::RouteHostCC(bindings, r, k, 0xB0, 20, 127);
    puncher::RouteHostCC(bindings, r, k, 0x92, 20, 127);
    heap = gHeapCalls - before;
    gCounting = false;
  });
  Check(at > 0 && bound == WithoutNotesAt(plain, at),
        "cc bindings: a bound CC mutes from its own sample, and only its channel's CC does");
  int last[puncher::kHostParamCount] = {};
  Check(moved == 0xF0u && bindings.TakeMoved(last) == 0xF0u && last[puncher::kParamMute1] == 0 &&
          bindings.TakeMoved(last) == 0,
        "cc bindings: the moves are reported once for the host, with the last value");
  Check(heap == 0, "cc bindings: routing a CC allocates nothing on the process thread");

  // learning: the next CC binds and moves nothing; binding it again moves it
  puncher::CcBindings learn;
  learn.Learn(puncher::kParamPace);
  const uint32_t whileLearning = learn.OnCC(5, 74, 64);
  puncher::CcBinding learned;
  const bool took = learn.TakeLearned(learned);
  const uint32_t after = learn.OnCC(5, 74, 127);
  learn.Bind(puncher::kParamAccent, 5, 74);
  Check(whileLearning == 0 && took && learned.param == puncher::kParamPace && learned.channel == 5 &&
          learned.cc == 74 && after == (1u << puncher::kParamPace) && learn.TakeMoved(last) &&
          last[puncher::kParamPace] == 23 && learn.List().size() == 1 &&
          learn.List()[0].param == puncher::kParamAccent,
        "cc bindings: a learn binds the next CC; a CC binds one parameter, the last bound");
}

// === main ===================================================================

int main(int argc, char** argv)
{
  setvbuf(stdout, nullptr, _IONBF, 0);
  if (argc < 2)
  {
    std::printf("usage: EngineRunnerTest <native-events-v1.json>\n");
    return 2;
  }
  const Json fixture = Json::parse(ReadFile(argv[1]), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases") || fixture["cases"].size() < 2)
  {
    std::printf("FAIL fixture %s not readable\n", argv[1]);
    return 1;
  }
  gDemo = Base64(fixture["cases"][0].value("message", ""));
  gRandom = Base64(fixture["cases"][1].value("message", ""));
  for (const Json& c : fixture["cases"])
    if (c.value("name", "") == "time signatures and bar paces")
      gSignatures = Base64(c.value("message", ""));
  Check(!gSignatures.empty(), "the fixture holds the time signatures case");
  Check(HookHeap() >= 2, "heap imports hooked for the allocation check");

  events_land_on_the_same_samples_whatever_the_block_size();
  events_follow_the_sample_rate_without_drift();
  an_event_on_a_block_boundary_is_never_pulled_into_the_previous_block();
  starting_again_from_the_same_place_plays_the_same_notes();
  a_looped_offline_render_plays_every_pass_from_the_seed();
  restarts_with_no_idle_tick_reset_in_place_from_the_seed_without_allocating();
  stopping_releases_every_held_note_at_the_stop();
  a_seek_while_playing_releases_notes_then_plays_the_new_place();
  a_loop_wrap_restarts_at_the_cycle_start_with_no_stuck_note();
  a_hosts_signature_changes_play_the_bars_the_patch_would();
  a_host_with_bar_positions_numbers_the_bars_after_a_change_as_it_counts_them();
  a_tempo_change_keeps_playing_without_a_restart_or_a_doubled_note();
  a_sample_rate_change_releases_notes_and_plays_on_cleanly();
  a_reactivation_with_the_host_stopped_still_releases_held_notes();
  nothing_is_sequenced_before_beat_zero_in_a_count_in();
  the_process_thread_never_allocates_or_frees();
  a_block_renders_well_inside_its_real_time_period();
  a_patch_handed_over_mid_play_takes_effect_without_a_restart();
  a_muted_voice_sends_no_note_and_no_orphan_note_off();
  a_panic_releases_everything_and_waits_for_the_next_host_start();
  bypass_releases_held_notes();
  a_step_queued_in_an_old_epoch_is_dropped();
  a_restored_project_plays_from_its_seed_not_from_its_saved_runtime();
  a_restore_while_playing_releases_held_notes_then_plays_the_restored_patch();
  audition_input_and_transport_still_work_after_a_restore();
  own_play_with_the_host_stopped_plays_what_the_host_would();
  the_saved_runtime_is_the_last_stopped_state_and_round_trips_through_a_restore();
  a_host_start_while_the_engine_is_lent_takes_it_back_and_keeps_the_downbeat();
  an_offline_render_never_waits_for_a_loan_the_idle_timer_hasnt_returned();
  a_loan_from_the_engine_a_restore_replaced_is_never_exported();
  two_voices_on_one_key_send_one_note_on_and_wait_for_the_last_note_off();
  a_voice_sharing_a_key_still_gets_its_own_note_on_and_off_on_its_port();
  another_voices_retrigger_of_a_key_sends_nothing_to_this_voices_port();
  a_cc_reaches_the_ports_of_the_voices_on_its_channel_not_the_others();
  an_audition_cut_off_at_its_length_ends_on_the_port_too();
  a_stop_and_a_bypass_end_each_voices_notes_on_its_port();
  a_voice_outputs_runner_keeps_no_port_events();
  a_held_key_started_again_sends_its_note_off_first();
  a_note_off_sharing_a_sample_with_another_channels_note_on_goes_first();
  a_note_off_passes_a_modulation_cc_on_its_channel_to_reach_another_channels_note_on();
  a_note_off_never_passes_a_sustain_cc_on_its_channel();
  a_zero_length_note_keeps_its_note_on_before_its_own_note_off();
  an_audition_releases_its_notes_at_its_length();
  an_audition_ends_when_the_host_starts_playing();
  stop_preview_releases_the_audition_at_the_next_block();
  a_panic_sends_all_notes_off_on_every_used_channel_after_the_note_offs();
  host_input_is_stamped_with_the_step_sounding_at_its_sample();
  host_input_before_a_loop_wrap_in_its_block_stays_on_the_step_sounding();
  a_mute_point_inside_a_block_takes_effect_at_its_own_sample();
  every_point_in_a_block_applies_not_only_the_last();
  an_action_point_on_a_notes_own_sample_reaches_that_note();
  host_automation_and_the_same_editor_change_play_the_same_notes();
  an_editor_change_never_overwrites_a_host_value_it_did_not_touch();
  host_changes_are_published_and_editor_changes_are_not_echoed();
  a_bound_cc_mutes_at_its_own_sample_and_allocates_nothing();

  std::printf("%s: %d failure(s)\n", gFailures ? "FAILED" : "PASSED", gFailures);
  return gFailures ? 1 : 0;
}
