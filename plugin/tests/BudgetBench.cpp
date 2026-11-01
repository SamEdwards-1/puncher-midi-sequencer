// Callback-time and memory budgets for the plug-in's process thread (#431):
// EngineRunner + HostTransport playing the dense and maximum patches of
// native-host-parity-v1.json for a sustained simulated run, offline-fast
// (blocks back to back, no waiting) but processed as real-time blocks, so
// the real-time work budget and its overload counters are what a DAW gets.
//
//   BudgetBench <native-host-parity-v1.json> [--seconds S] [--quick] [--baseline]
//
// Full run (plugin/qualification/budgets.md, S = 600: ten minutes of audio
// per configuration): every patch x sample rate (44.1/48/96 kHz) x block
// size (32/128/512/2048) on one instance, then 8 instances processed one
// after another in each block (a DAW's audio thread with 8 tracks) at the
// smallest and largest blocks. It prints markdown table rows; raw output
// stays out of git (performance/ has a 1 MB guard and this is not a fixture).
//
// --quick (CTest, ~20 s of audio a configuration, a few configurations):
// fails if a block's mean time passes 25% of its period, if any block
// overloaded or placed an event late, or if private memory grew by more
// than 1 MiB over the run. Means and counters, never the worst block, gate
// it: the worst block on a shared CI machine measures the OS scheduler.
//
// --baseline first prints a "no-op" row per single-instance configuration:
// the same loop and timer around an empty interval instead of Process. Its
// worst block is what the OS and the timer alone cost on this machine, the
// reference for reading the plug-in rows' worst column.
//
// Tempo is 180 BPM throughout: more events a second than any slower tempo.
// Timing is QueryPerformanceCounter around each Process call; memory is the
// process's private bytes (GetProcessMemoryInfo), sampled before creating
// the instances, after their first block, and at the end.
#include "EngineRunner.h"
#include "json.hpp"

#define NOMINMAX  // std::min/std::max below, not windows.h's macros
#include <windows.h>
#include <psapi.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

using namespace puncher;
using Json = nlohmann::json;

namespace {

int gFailures = 0;

void Check(bool ok, const std::string& what)
{
  std::printf("%s %s\n", ok ? "ok  " : "FAIL", what.c_str());
  if (!ok) gFailures++;
}

std::vector<uint8_t> Base64(const std::string& text)
{
  auto digit = [](char c) -> int {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    return c == '+' ? 62 : c == '/' ? 63 : -1;
  };
  std::vector<uint8_t> out;
  uint32_t bits = 0;
  int count = 0;
  for (char c : text)
  {
    const int d = digit(c);
    if (d < 0) continue;
    bits = (bits << 6) | static_cast<uint32_t>(d);
    if ((count += 6) >= 8)
    {
      count -= 8;
      out.push_back(static_cast<uint8_t>(bits >> count));
    }
  }
  return out;
}

size_t PrivateBytes()
{
  PROCESS_MEMORY_COUNTERS_EX pmc{};
  GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS*>(&pmc), sizeof(pmc));
  return pmc.PrivateUsage;
}

double Now()
{
  static const double freq = [] {
    LARGE_INTEGER f;
    QueryPerformanceFrequency(&f);
    return static_cast<double>(f.QuadPart);
  }();
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return static_cast<double>(t.QuadPart) / freq;
}

constexpr double kTempo = 180.;

struct Result
{
  double meanUs = 0., p99Us = 0., worstUs = 0., periodUs = 0.;
  double firstUs = 0.;          // the first block: adoption, controls, the start
  int64_t worstBlock = 0;       // where the worst block fell
  uint64_t overHalf = 0;        // blocks that took more than half their period
  uint64_t blocks = 0, events = 0, overload = 0, late = 0, forced = 0, errors = 0;
  double perInstanceKiB = 0., growthKiB = 0.;
};

/**
 * `instances` runners on `message`, each block processed by every runner in
 * turn (the times summed per block, as one audio thread spends them).
 * 0 instances: the no-op baseline, an empty interval timed once a block.
 */
Result Measure(const std::vector<uint8_t>& message, double rate, int frames, int instances, double seconds)
{
  Result r;
  const size_t before = PrivateBytes();
  std::vector<std::unique_ptr<EngineRunner>> runners;
  for (int i = 0; i < instances; i++)
  {
    auto runner = std::make_unique<EngineRunner>();
    MidiseqError error{};
    if (runner->SubmitPatch(message.data(), message.size(), &error) != MIDISEQ_OK)
      std::printf("SubmitPatch failed: %s\n", error.message);
    runner->SetSendModulationCCs(true);
    runner->RequestReset(rate);
    runners.push_back(std::move(runner));
  }
  const double bps = kTempo / 60. / rate;
  const int64_t blocks = static_cast<int64_t>(seconds * rate / frames);
  r.periodUs = frames / rate * 1e6;
  // a histogram in 0.1 us buckets up to 20 ms covers every block here
  std::vector<uint32_t> histogram(200000, 0);
  double total = 0.;
  size_t afterFirst = 0;
  std::vector<MidiOut> out(EngineRunner::kMaxBlockEvents);
  HostTime t;
  t.hasContext = true;
  t.state = HostTime::kPlaying | HostTime::kTempoValid | HostTime::kProjectTimeMusicValid;
  t.sampleRate = rate;
  t.tempo = kTempo;
  for (int64_t b = 0; b < blocks; b++)
  {
    t.ppq = b * frames * bps;
    t.projectTimeSamples = b * frames;
    double spent = 0.;
    if (instances == 0)
    {
      const double start = Now();
      spent = Now() - start;
    }
    for (auto& runner : runners)
    {
      const double start = Now();
      const int n = runner->Process(t, frames, false, out.data(), EngineRunner::kMaxBlockEvents);
      spent += Now() - start;
      r.events += static_cast<uint64_t>(n);
    }
    // the main thread's housekeeping, as OnIdle does it (not timed)
    if (b % 64 == 0)
      for (auto& runner : runners) runner->Service();
    const double us = spent * 1e6;
    total += us;
    if (b == 0) r.firstUs = us;
    if (us > 0.5 * r.periodUs) r.overHalf++;
    if (us > r.worstUs)
    {
      r.worstUs = us;
      r.worstBlock = b;
    }
    histogram[std::min<size_t>(histogram.size() - 1, static_cast<size_t>(us * 10.))]++;
    if (b == 0) afterFirst = PrivateBytes();
  }
  const size_t after = PrivateBytes();
  r.blocks = static_cast<uint64_t>(blocks);
  r.meanUs = total / static_cast<double>(blocks);
  uint64_t seen = 0;
  for (size_t i = 0; i < histogram.size(); i++)
  {
    seen += histogram[i];
    if (seen >= static_cast<uint64_t>(blocks) * 99 / 100)
    {
      r.p99Us = i / 10.;
      break;
    }
  }
  for (auto& runner : runners)
  {
    const RunnerStats& s = runner->Stats();
    r.overload += s.overloadBlocks.load();
    r.late += s.lateEvents.load();
    r.forced += s.forcedNoteOffs.load();
    r.errors += s.engineErrors.load();
  }
  r.perInstanceKiB =
    instances ? (static_cast<double>(afterFirst) - static_cast<double>(before)) / 1024. / instances : 0.;
  r.growthKiB = (static_cast<double>(after) - static_cast<double>(afterFirst)) / 1024.;
  return r;
}

void Row(const char* patch, double rate, int frames, int instances, double seconds, const Result& r)
{
  std::printf("| %s | %.1f | %d | %d | %.0f | %.2f | %.2f | %.1f | %.1f (%.1f%%) at block %lld | %llu | %.1f | %.3f%% | %.0f | "
              "%+.0f | %llu | %llu |\n",
              patch, rate / 1000., frames, instances,
              instances ? static_cast<double>(r.events) / seconds / instances : 0.,
              r.periodUs / 1000., r.meanUs, r.p99Us, r.worstUs, 100. * r.worstUs / r.periodUs,
              static_cast<long long>(r.worstBlock), static_cast<unsigned long long>(r.overHalf), r.firstUs, 100. * r.meanUs / r.periodUs, r.perInstanceKiB,
              r.growthKiB, static_cast<unsigned long long>(r.overload), static_cast<unsigned long long>(r.late));
  std::fflush(stdout);
}

}  // namespace

int main(int argc, char** argv)
{
  if (argc < 2)
  {
    std::printf("usage: BudgetBench <native-host-parity-v1.json> [--seconds S] [--quick]\n");
    return 2;
  }
  bool quick = false, baseline = false;
  double seconds = 600.;
  for (int i = 2; i < argc; i++)
  {
    const std::string a = argv[i];
    if (a == "--quick") quick = true;
    else if (a == "--baseline") baseline = true;
    else if (a == "--seconds" && i + 1 < argc) seconds = std::atof(argv[++i]);
  }
  if (quick) seconds = std::min(seconds, 20.);
  // A DAW's audio thread runs above normal priority (MMCSS "Pro Audio");
  // without this the worst block measures other processes preempting a
  // normal thread (150-250 us spikes at random blocks), not the plug-in.
  // This process and thread only; nothing system-wide changes.
  SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);

  std::ifstream file(argv[1], std::ios::binary);
  std::stringstream text;
  text << file.rdbuf();
  const Json root = Json::parse(text.str());
  struct Patch
  {
    const char* label;
    const char* name;
    std::vector<uint8_t> message;
  };
  std::vector<Patch> patches = {{"dense", "ties, duplicate times and CCs", {}}, {"maximum", "maximum", {}}};
  for (Patch& p : patches)
    for (const Json& c : root.at("cases"))
      if (c.at("name").get<std::string>() == p.name) p.message = Base64(c.at("message").get<std::string>());
  for (const Patch& p : patches) Check(!p.message.empty(), std::string("the fixture has the ") + p.label + " patch");
  if (gFailures) return 1;

  char cpu[256] = "unknown CPU";
  DWORD size = sizeof(cpu);
  RegGetValueA(HKEY_LOCAL_MACHINE, "HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0", "ProcessorNameString",
               RRF_RT_REG_SZ, nullptr, cpu, &size);
  std::printf("# BudgetBench: %.0f s of audio per row at %.0f BPM, real-time blocks run back to back; %s\n", seconds,
              kTempo, cpu);
  std::printf("| Patch | kHz | Block | Instances | MIDI out/s each | Period (ms) | Mean (us) | p99 (us) | Worst (us, of period) | Blocks over half the period | First block (us) | "
              "Mean of period | KiB per instance | Growth (KiB) | Overload blocks | Late events |\n");
  std::printf("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n");

  struct Run
  {
    double rate;
    int frames;
    int instances;
  };
  std::vector<Run> runs;
  if (quick)
    runs = {{48000., 32, 1}, {96000., 2048, 1}, {48000., 128, 8}};
  else
  {
    for (double rate : {44100., 48000., 96000.})
      for (int frames : {32, 128, 512, 2048}) runs.push_back({rate, frames, 1});
    for (double rate : {44100., 96000.})
      for (int frames : {32, 2048}) runs.push_back({rate, frames, 8});
  }
  if (baseline)
    for (const Run& run : runs)
      if (run.instances == 1) Row("no-op", run.rate, run.frames, 0, seconds, Measure({}, run.rate, run.frames, 0, seconds));
  for (const Patch& p : patches)
    for (const Run& run : runs)
    {
      const Result r = Measure(p.message, run.rate, run.frames, run.instances, seconds);
      Row(p.label, run.rate, run.frames, run.instances, seconds, r);
      if (quick)
      {
        char what[200];
        snprintf(what, sizeof(what), "%s, %.0f Hz, %d-sample blocks, %d instance(s): mean %.1f%% of the period",
                 p.label, run.rate, run.frames, run.instances, 100. * r.meanUs / r.periodUs);
        Check(r.meanUs < 0.25 * r.periodUs, what);
        Check(r.overload == 0 && r.late == 0 && r.forced == 0 && r.errors == 0,
              "  no overloaded block, late event, forced note-off or engine error");
        Check(r.growthKiB < 1024., "  private memory does not grow over the run");
      }
    }
  if (quick) std::printf("%s\n", gFailures ? "BudgetBench FAILED" : "BudgetBench PASSED");
  return gFailures ? 1 : 0;
}
