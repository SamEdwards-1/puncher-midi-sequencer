// The virtual-port experiment (plugin/VirtualPorts.h: not a feature, must not be
// distributed). Two things live here:
//
// RunVirtualPortChecks, in HostSmokeTest: reads the ports through WinMM as another
// app would and compares them with the plug-in's own VST3 output, event by event.
// Needs the driver, so on a PC without it only the missing-driver check runs; and
// it skips when another process already holds the names (Live with this build).
//
// HostSmokeTest --port-read / --port-drive: the timing measurement. `--port-read`
// is an app reading all five ports and logging arrival times; `--port-drive` plays
// the demo patch in real time at a block size, like an audio thread would, and logs
// where each event was meant to be. Joining the two logs gives the jitter. Separate processes
// because that is how Live would receive them.
#include "HostSim.h"
#include "WinmmCapture.h"

#include <algorithm>
#include <cstdlib>
#include <random>
#include <thread>

using namespace Steinberg;
using namespace Steinberg::Vst;
using namespace hostsim;
using winmmcapture::kPortNames;
using winmmcapture::Port;

namespace {

std::vector<winmmcapture::Message> Expected(const std::vector<Ev>& events)
{
  std::vector<winmmcapture::Message> out;
  for (const Ev& e : events)
  {
    const int kind = e.type == Event::kNoteOnEvent ? 0x90 : e.type == Event::kNoteOffEvent ? 0x80 : 0xB0;
    // a note-off goes out with velocity 0 (EngineRunner::Push)
    out.push_back({0, static_cast<uint8_t>(kind | e.channel), static_cast<uint8_t>(e.data1), static_cast<uint8_t>(e.data2)});
  }
  return out;
}

bool Same(const std::vector<winmmcapture::Message>& a, const std::vector<winmmcapture::Message>& b)
{
  if (a.size() != b.size()) return false;
  for (size_t i = 0; i < a.size(); i++)
    if (a[i].status != b[i].status || a[i].data1 != b[i].data1 || a[i].data2 != b[i].data2) return false;
  return true;
}

int Held(const std::vector<winmmcapture::Message>& messages)
{
  int held[16][128] = {};
  for (const auto& m : messages)
  {
    if ((m.status & 0xF0) == 0x90) held[m.status & 15][m.data1 & 127]++;
    if ((m.status & 0xF0) == 0x80) held[m.status & 15][m.data1 & 127]--;
  }
  int stuck = 0;
  for (auto& channel : held)
    for (int n : channel) stuck += std::abs(n);
  return stuck;
}

int NoteOnCount(const std::vector<winmmcapture::Message>& messages)
{
  int n = 0;
  for (const auto& m : messages) n += (m.status & 0xF0) == 0x90 ? 1 : 0;
  return n;
}

int CcCount(const std::vector<winmmcapture::Message>& messages)
{
  int n = 0;
  for (const auto& m : messages) n += (m.status & 0xF0) == 0xB0 ? 1 : 0;
  return n;
}

/** What the ports should have got, once WinMM has delivered it: the sender paces
 *  by due time, so a run far faster than real time still takes a moment. */
bool WaitForCount(const Port& port, size_t count, int timeoutMs)
{
  const ULONGLONG end = GetTickCount64() + timeoutMs;
  while (port.Taken().size() < count && GetTickCount64() < end) Sleep(10);
  Sleep(30);  // anything past `count` is a failure the comparison should see
  return port.Taken().size() >= count;
}

bool DriverPresent()
{
  HMODULE dll = LoadLibraryExW(L"teVirtualMIDI64.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  if (dll) FreeLibrary(dll);
  return dll != nullptr;
}

std::vector<Ev> OnChannelOf(const std::vector<Ev>& events, int channel)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.channel == channel) out.push_back(e);
  return out;
}

/** The demo plays; a panic sends a CC 123 on every channel it used. */
void PlayAndPanic(HostApplication& host, Sim& sim, const std::string& session, int requestId)
{
  SetPlaying(sim, true);
  Blocks(sim, 400);
  // mid-note: the panic's note-offs and CC 123s go through the same routing
  ProbePost(host, *sim.connection,
            Json({{"msg", "PNCH"}, {"body", {{"type", "panic"}, {"session", session}, {"requestId", requestId}}}}).dump());
  Blocks(sim, 2);
  // the engine rejoins at a restart
  SetPlaying(sim, false);
  Blocks(sim, 2);
  SetPlaying(sim, true);
  Blocks(sim, 200);
  SetPlaying(sim, false);
  Blocks(sim, 2);
}

}  // namespace

void RunVirtualPortChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                          const char* documentsPath)
{
  std::printf("--- virtual ports (experiment) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "virtual ports: engine fixture read");
    return;
  }
  const std::string engine = fixture["cases"][0].value("message", "");

  // No driver: exactly today's plug-in, and the report says why
  SetEnvironmentVariableA("PUNCHER_VIRTUAL_PORTS", nullptr);
  SetEnvironmentVariableA("PUNCHER_VPORTS_DLL", "puncher-no-such-driver.dll");
  {
    Sim sim;
    if (StartInstance(module, host, sim, engine, DemoDocument(documentsPath), "virtual ports, no driver"))
    {
      SetPlaying(sim, true);
      Blocks(sim, 100);
      SetPlaying(sim, false);
      Blocks(sim, 2);
      auto status = ProbeStatus(host, *sim.connection);
      Check(status["vportsDriverMissing"] == 1 && status["vportsDriverFound"] == 0,
            "virtual ports: a missing driver is reported as missing");
      Check(status["vportsOpened"] == 0, "virtual ports: no driver, no ports");
      Check(NoteOns(sim.events) > 0 && Stuck(sim.events) == 0,
            "virtual ports: no driver, the plug-in's own MIDI still plays");
      StopInstance(sim);
    }
  }
  SetEnvironmentVariableA("PUNCHER_VPORTS_DLL", nullptr);

  if (!DriverPresent())
  {
    std::printf("virtual ports: no teVirtualMIDI64.dll on this PC, nothing more to check\n");
    SetEnvironmentVariableA("PUNCHER_VIRTUAL_PORTS", "0");
    return;
  }
  bool held = false;
  for (const wchar_t* name : kPortNames) held = held || winmmcapture::FindInput(name) >= 0;
  if (held)
  {
    std::printf("virtual ports: another process holds the port names (Live?), skipping the port checks\n");
    SetEnvironmentVariableA("PUNCHER_VIRTUAL_PORTS", "0");
    return;
  }

  Sim first, second;
  std::string session;
  if (!StartInstance(module, host, first, engine, DemoDocument(documentsPath), "virtual ports", &session)) return;
  if (!StartInstance(module, host, second, engine, DemoDocument(documentsPath), "virtual ports, second main")) return;

  auto status = ProbeStatus(host, *first.connection);
  Check(status["vportsDriverFound"] == 1 && status["vportsOpened"] == 5 && status["vportsHeldHere"] == 1,
        "virtual ports: the first main opens five ports");
  auto otherStatus = ProbeStatus(host, *second.connection);
  Check(otherStatus["vportsOpened"] == 0 && otherStatus["vportsHeldElsewhere"] == 1,
        "virtual ports: a second main opens none and says so");

  Check(winmmcapture::WaitForPorts(true, 5000), "virtual ports: all five names are WinMM input devices");
  bool anyOutput = false;
  for (const wchar_t* name : kPortNames) anyOutput = anyOutput || winmmcapture::IsOutput(name);
  Check(!anyOutput, "virtual ports: none is a WinMM output device");

  Port ports[5];
  bool opened = true;
  for (int p = 0; p < 5; p++) opened = ports[p].Open(kPortNames[p]) && opened;
  Check(opened, "virtual ports: WinMM opens all five");

  PlayAndPanic(host, first, session, 9000);

  // All carries the plug-in's whole VST3 output; a voice's port that voice's channel
  // (the demo patch gives voice v channel v + 1), in order
  const auto all = Expected(first.events);
  Check(WaitForCount(ports[0], all.size(), 10000), "virtual ports: every event arrives on All");
  Check(Same(ports[0].Taken(), all), "virtual ports: All is the plug-in's whole output, in order");
  int playedVoices = 0;
  int withCc = 0;
  for (int voice = 0; voice < 4; voice++)
  {
    const auto expected = Expected(OnChannelOf(first.events, voice));
    WaitForCount(ports[voice + 1], expected.size(), 3000);
    const auto got = ports[voice + 1].Taken();
    std::printf("virtual ports: voice %d: %zu events on its port (%d CCs), %zu on its channel of the VST3 output\n",
                voice + 1, got.size(), CcCount(got), expected.size());
    char what[160];
    snprintf(what, sizeof(what), "virtual ports: voice %d's port is its channel of the output, in order", voice + 1);
    Check(Same(got, expected), what);
    snprintf(what, sizeof(what), "virtual ports: no note left held on voice %d's port", voice + 1);
    Check(Held(got) == 0, what);
    playedVoices += NoteOnCount(got) >= 4 ? 1 : 0;
    withCc += CcCount(got) > 0 ? 1 : 0;
  }
  Check(playedVoices >= 3, "virtual ports: the demo patch played at least three voices");
  Check(withCc >= 3, "virtual ports: a channel's CCs reach its voice's port");
  status = ProbeStatus(host, *first.connection);
  Check(status["vportsSent0"] == static_cast<int64>(all.size()) && status["vportsDrops"] == 0,
        "virtual ports: the status counts every event sent to All, and no drops");
  otherStatus = ProbeStatus(host, *second.connection);
  Check(otherStatus["vportsSent0"] == 0, "virtual ports: the second main sends nothing");

  for (Port& port : ports) port.Close();
  StopInstance(second);

  // Two voices on one channel: the channel can't tell them apart, the tag must.
  // Each voice's notes on its own port; a CC on the channel on both.
  {
    Json document = DemoDocument(documentsPath);
    document["voices"][1]["channel"] = 1;
    Port shared[3];  // All, voice 1, voice 2
    for (int p = 0; p < 3; p++) shared[p].Open(kPortNames[p]);
    const int64 from = first.timeline;
    Json patch = {{"type", "patch"},   {"session", session},   {"requestId", 9001},
                  {"baseRevision", ProbeStatus(host, *first.connection)["revision"]},
                  {"patch", document}, {"engine", engine}};
    auto replies = ProbePost(host, *first.connection, Json({{"msg", "PNCH"}, {"body", patch}}).dump());
    Check(replies.size() >= 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack",
          "virtual ports: the shared-channel patch is acked");
    // a request id once only: the bridge refuses a repeat, and no panic means no CC
    PlayAndPanic(host, first, session, 9002);
    std::vector<Ev> played;
    for (const Ev& e : first.events)
      if (e.sample >= from) played.push_back(e);
    const auto onShared = Expected(OnChannelOf(played, 0));
    WaitForCount(shared[0], Expected(played).size(), 10000);
    size_t notes = 0;
    for (const auto& m : onShared) notes += (m.status & 0xF0) != 0xB0 ? 1 : 0;
    const ULONGLONG end = GetTickCount64() + 3000;
    auto sumNotes = [&] {
      size_t n = 0;
      for (int p = 1; p < 3; p++)
        for (const auto& m : shared[p].Taken()) n += (m.status & 0xF0) != 0xB0 ? 1 : 0;
      return n;
    };
    while (sumNotes() < notes && GetTickCount64() < end) Sleep(10);
    Sleep(30);
    const auto one = shared[1].Taken(), two = shared[2].Taken();
    std::printf("virtual ports: shared channel: %zu notes/offs on the output's channel 1; ports %d note-ons, %d CCs / %d note-ons, %d CCs\n",
                notes, NoteOnCount(one), CcCount(one), NoteOnCount(two), CcCount(two));
    Check(NoteOnCount(one) >= 4 && NoteOnCount(two) >= 4, "virtual ports: shared channel: each voice's notes on its own port");
    Check(sumNotes() == notes, "virtual ports: shared channel: each note on exactly one voice port");
    Check(Held(one) == 0 && Held(two) == 0, "virtual ports: shared channel: each note-off on its note-on's port");
    Check(CcCount(one) > 0 && CcCount(one) == CcCount(two),
          "virtual ports: shared channel: the channel's CCs on both voices' ports");
  }

  StopInstance(first);
  first.component = nullptr;  // the last reference: the destructor closes the ports
  Check(winmmcapture::WaitForPorts(false, 5000), "virtual ports: the instance going away closes its ports");

  SetEnvironmentVariableA("PUNCHER_VIRTUAL_PORTS", "0");
}

// === Timing measurement ======================================================

namespace {

void BeAudioThread()
{
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
  if (HMODULE avrt = LoadLibraryExW(L"avrt.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32))
  {
    using SetMm = HANDLE(WINAPI*)(LPCWSTR, LPDWORD);
    if (auto set = reinterpret_cast<SetMm>(GetProcAddress(avrt, "AvSetMmThreadCharacteristicsW")))
    {
      DWORD index = 0;
      set(L"Pro Audio", &index);
    }
  }
}

int64_t Now()
{
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return t.QuadPart;
}

bool Exists(const std::string& path) { return GetFileAttributesA(path.c_str()) != INVALID_FILE_ATTRIBUTES; }

}  // namespace

// HostSmokeTest --port-read <out.csv> [limitSeconds]: waits for the ports, opens them,
// touches <out.csv>.reader and logs arrivals until <out.csv>.done appears or the limit
// passes (default 300 s; exit 3, with what arrived still written).
//
// Guard: this ends by TerminateProcess, never by returning. A normal exit runs
// wdmaud2's atexit (CMidiPorts::~CMidiPorts -> CM_Unregister_Notification), which can
// wait forever if a device notification is in flight, and the driver closes its ports
// just as this exits. One run hung that way for ten hours with its CSV complete (stack
// read with cdb, 2026-11-06). The watchdog covers midiInClose hanging the same way.
int PortRead(int argc, char** argv)
{
  if (argc < 3) return 2;
  const std::string out = argv[2];
  const ULONGLONG limitSeconds = argc >= 4 ? std::strtoull(argv[3], nullptr, 10) : 300;
  const ULONGLONG giveUp = GetTickCount64() + limitSeconds * 1000;
  const auto finish = [](int code) {
    std::fflush(stdout);
    TerminateProcess(GetCurrentProcess(), static_cast<UINT>(code));
    return code;
  };
  std::thread([limitSeconds, finish] {
    Sleep(static_cast<DWORD>((limitSeconds + 15) * 1000));
    std::printf("reader: stuck past the limit, nothing written\n");
    finish(4);
  }).detach();

  if (!winmmcapture::WaitForPorts(true, static_cast<int>(std::min<ULONGLONG>(60, limitSeconds) * 1000)))
  {
    std::printf("the ports never appeared\n");
    return finish(1);
  }
  static Port ports[5];  // static: never destroyed, the process ends by TerminateProcess
  for (int p = 0; p < 5; p++)
    if (!ports[p].Open(kPortNames[p]))
    {
      std::printf("cannot open port %d\n", p);
      return finish(1);
    }
  std::ofstream(out + ".reader") << "ready\n";
  while (!Exists(out + ".done") && GetTickCount64() < giveUp) Sleep(50);
  const bool timedOut = !Exists(out + ".done");
  for (Port& port : ports) port.Close();
  {
    std::ofstream csv(out);
    csv << "port,qpc,status,data1,data2\n";
    for (int p = 0; p < 5; p++)
      for (const auto& m : ports[p].Taken())
        csv << p << ',' << m.qpc << ',' << int(m.status) << ',' << int(m.data1) << ',' << int(m.data2) << '\n';
  }
  if (timedOut) std::printf("reader: no .done within %llu s\n", limitSeconds);
  return finish(timedOut ? 3 : 0);
}

// HostSmokeTest --port-drive <bundle> <engine fixture> <documents> <block> <seconds>
//   <out.csv> [startJitterPercent]
// Plays the demo patch with blocks due on an ideal sample clock; startJitterPercent
// delays each block's process() by a random 0..n% of a block, as a busy host's graph
// would. Writes where every event was meant to be on that ideal clock.
int PortDrive(int argc, char** argv)
{
  if (argc < 8) return 2;
  const int block = std::atoi(argv[5]);
  const double seconds = std::atof(argv[6]);
  const std::string out = argv[7];
  const int jitterPercent = argc >= 9 ? std::atoi(argv[8]) : 0;
  std::string error;
  auto module = VST3::Hosting::Module::create(argv[2], error);
  if (!module)
  {
    std::printf("load: %s\n", error.c_str());
    return 1;
  }
  HostApplication host;
  const Json fixture = Json::parse(ReadFile(argv[3]), nullptr, false);
  Sim sim;
  sim.block = block;
  if (!StartInstance(*module, host, sim, fixture["cases"][0].value("message", ""), DemoDocument(argv[4]), "timing"))
    return 1;
  // the reader opens what appears
  const ULONGLONG giveUp = GetTickCount64() + 60000;
  while (!Exists(out + ".reader"))
  {
    if (GetTickCount64() > giveUp)
    {
      std::printf("no reader appeared\n");
      return 1;
    }
    Sleep(50);
  }
  Sleep(200);

  LARGE_INTEGER frequency;
  QueryPerformanceFrequency(&frequency);
  const double rate = sim.ctx.sampleRate;
  const double ticksPerSample = static_cast<double>(frequency.QuadPart) / rate;
  const int blocks = static_cast<int>(seconds * rate / block);
  std::mt19937 random(12345);
  std::uniform_real_distribution<double> delay(0., jitterPercent / 100. * block * ticksPerSample);

  double worstLag = 0.;
  std::thread audio([&] {
    BeAudioThread();
    const int64_t start = Now() + frequency.QuadPart / 10;
    SetPlaying(sim, true);
    for (int k = 0; k < blocks; k++)
    {
      const int64_t due = start + static_cast<int64_t>(k * block * ticksPerSample);
      const int64_t target = due + (jitterPercent > 0 ? static_cast<int64_t>(delay(random)) : 0);
      int64_t now;
      while ((now = Now()) < target)
      {
        if (target - now > frequency.QuadPart / 500) Sleep(1);
        else YieldProcessor();
      }
      worstLag = std::max(worstLag, static_cast<double>(now - target) / static_cast<double>(frequency.QuadPart));
      Block(sim);
    }
    SetPlaying(sim, false);
    Block(sim);
    Block(sim);
    std::ofstream csv(out + ".sent");
    csv << "start," << start << "\nticksPerSample," << ticksPerSample << "\nblock," << block << '\n';
    csv << "sample,status,data1,data2\n";
    for (const Ev& e : sim.events)
    {
      const int kind = e.type == Event::kNoteOnEvent ? 0x90 : e.type == Event::kNoteOffEvent ? 0x80 : 0xB0;
      csv << e.sample << ',' << (kind | e.channel) << ',' << e.data1 << ',' << e.data2 << '\n';
    }
  });
  audio.join();
  Sleep(300);
  auto status = ProbeStatus(host, *sim.connection);
  std::printf("block %d, %d blocks; worst driver wake lag %.3f ms; %zu events; sent", block, blocks, worstLag * 1000.,
              sim.events.size());
  for (int p = 0; p < 5; p++) std::printf(" %lld", static_cast<long long>(status["vportsSent" + std::to_string(p)]));
  std::printf("; drops %lld; opened %lld\n", static_cast<long long>(status["vportsDrops"]),
              static_cast<long long>(status["vportsOpened"]));
  PumpFor(1100);  // OnIdle writes the host report, where the timer runs at all
  std::ofstream(out + ".done") << "done\n";
  StopInstance(sim);
  sim.component = nullptr;
  module.reset();
  return 0;
}
