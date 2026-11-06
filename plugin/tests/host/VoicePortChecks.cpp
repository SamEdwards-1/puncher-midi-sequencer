// HostSmokeTest's voice port checks (#516, plugin/VoicePorts.h).
//
// Always, with no port needed: `ready` carries the choices, a refresh lists the
// computer's ports, a missing port is kept by name and sent nothing, and the
// choice survives getState and setState.
//
// With a loopback port, read back through WinMM as another app would: a voice
// mapped to it delivers that voice's notes and no other voice's, the plug-in's
// own output still carries every voice, a stop and a removed plug-in end what
// was held, an offline render sends nothing, and two Punchers can share it.
//
// The port is only ever the one named by PUNCHER_TEST_PORT, default "Puncher
// Test", made for this in loopMIDI. Never the first port found: these checks send
// real notes, and a port may be feeding a control surface or Puncher's own track.
// With none, the checks say they were skipped. A silent port with sends counted
// isn't necessarily this code: MIDI delivery on the test PC has stopped with no
// plug-in loaded (plugin/README.md "Voice ports"), so check it with a separate
// process first; an elevated Restart-Service midisrv has brought it back.
#include "HostSim.h"
#include "WinmmCapture.h"

#include "public.sdk/source/common/memorystream.h"

using namespace Steinberg;
using namespace Steinberg::Vst;
using namespace hostsim;

namespace {

constexpr const char* kMissingPort = "Puncher no such port";

std::string Hello(HostApplication& host, Sim& sim)
{
  const auto replies = ProbePost(host, *sim.connection, R"({"msg":"PNCH","body":{"type":"hello","protocol":1}})");
  return replies.empty() ? std::string() : replies[0];
}

std::vector<std::string> Post(HostApplication& host, Sim& sim, const std::string& session, int requestId, Json body)
{
  body["session"] = session;
  body["requestId"] = requestId;
  return ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
}

bool Choose(HostApplication& host, Sim& sim, const std::string& session, int requestId, int voice, const Json& port)
{
  const auto replies = Post(host, sim, session, requestId, {{"type", "voicePort"}, {"voice", voice}, {"port", port}});
  return replies.size() == 2 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack" &&
         Json::parse(replies[1], nullptr, false).value("type", "") == "voicePorts";
}

/** The worker and the sender are other threads: polls until `done`. */
template <typename F>
bool WaitFor(F done, int timeoutMs = 3000)
{
  const ULONGLONG end = GetTickCount64() + timeoutMs;
  while (!done())
  {
    if (GetTickCount64() >= end) return false;
    PumpFor(10);
  }
  return true;
}

int NoteOnsOn(const std::vector<winmmcapture::Message>& messages, int channel)
{
  int n = 0;
  for (const auto& m : messages) n += m.status == (0x90 | channel) ? 1 : 0;
  return n;
}

int NoteOnsOn(const std::vector<Ev>& events, int channel)
{
  int n = 0;
  for (const Ev& e : events) n += e.type == Event::kNoteOnEvent && e.channel == channel ? 1 : 0;
  return n;
}

int StuckOn(const std::vector<winmmcapture::Message>& messages)
{
  int held[16][128] = {};
  for (const auto& m : messages)
  {
    if ((m.status & 0xF0) == 0x90) held[m.status & 15][m.data1 & 127] = 1;
    if ((m.status & 0xF0) == 0x80) held[m.status & 15][m.data1 & 127] = 0;
  }
  int stuck = 0;
  for (auto& channel : held)
    for (int n : channel) stuck += n;
  return stuck;
}

/** Plays until a note of voice `voice` (on its channel) is sounding. */
bool PlayUntilHeld(Sim& sim, int channel)
{
  SetPlaying(sim, true);
  int held[128] = {};
  size_t seen = sim.events.size();
  for (int i = 0; i < 800; i++)
  {
    Block(sim);
    for (; seen < sim.events.size(); seen++)
    {
      const Ev& e = sim.events[seen];
      if (e.channel != channel) continue;
      if (e.type == Event::kNoteOnEvent) held[e.data1 & 127] = 1;
      if (e.type == Event::kNoteOffEvent) held[e.data1 & 127] = 0;
    }
    for (int n : held)
      if (n) return true;
  }
  return false;
}

void CloseInstance(Sim& sim)
{
  StopInstance(sim);
  sim.component = nullptr;
}

void RunWithPort(VST3::Hosting::Module& module, HostApplication& host, const std::string& engine,
                 const Json& demo, const std::string& name)
{
  winmmcapture::Port reader;
  if (!reader.Open(winmmcapture::Wide(name)))
  {
    std::printf("voice ports: SKIPPED the delivery checks, can't read \"%s\" back\n", name.c_str());
    return;
  }

  std::string session;
  Sim sim;
  if (!StartInstance(module, host, sim, engine, demo, "voice ports, delivery", &session)) return;
  int request = 2;
  Check(Choose(host, sim, session, request++, 0, name), "voice ports: voice 1 takes the port");
  Check(WaitFor([&] { return ProbeStatus(host, *sim.connection)["voicePortOpen0"] == 1; }),
        "voice ports: the port opens without the bridge waiting for it");

  // --- one voice's notes, and no other's ------------------------------------
  SetPlaying(sim, true);
  Blocks(sim, 400);
  SetPlaying(sim, false);
  Blocks(sim, 2);
  const int wantOn = NoteOnsOn(sim.events, 0);
  Check(wantOn > 0, "voice ports: voice 1 plays notes in the demo (oracle)");
  Check(NoteOnsOn(sim.events, 1) > 0, "voice ports: the plug-in's own output still carries voice 2");
  const bool arrived = WaitFor([&] {
    auto m = reader.Taken();
    return NoteOnsOn(m, 0) >= wantOn && StuckOn(m) == 0;
  });
  auto got = reader.Taken();
  // after the wait: the sender paces by due time, so the count lags the blocks
  auto status = ProbeStatus(host, *sim.connection);
  std::printf("voice ports: voice 1 note-ons: host %d, port %d; events sent %lld; drops %lld; failures %lld\n", wantOn,
              NoteOnsOn(got, 0), static_cast<long long>(status["voicePortSent0"]),
              static_cast<long long>(status["voicePortDrops"]), static_cast<long long>(status["voicePortFailures"]));
  if (status["voicePortSent0"] > 0 && got.empty())
  {
    // WinMM took every send and nothing came back: the delivery fault this PC
    // has shown with no plug-in loaded. Say so rather than failing this code.
    std::printf("voice ports: SKIPPED the delivery checks, sends were accepted and nothing arrived: "
                "check \"%s\" with a separate process, and try restarting midisrv\n", name.c_str());
    CloseInstance(sim);
    return;
  }
  Check(arrived, "voice ports: every note of voice 1 reaches its port, and a note-off on stop ends each");
  Check(NoteOnsOn(got, 0) == wantOn, "voice ports: one note-on on the port per note-on of voice 1");
  bool others = false;
  for (const auto& m : got) others = others || (m.status & 0x0F) != 0;
  Check(!others, "voice ports: no other voice's channel reaches the port");

  // --- a panic and a removal end what's held ----------------------------------
  reader.Clear();
  Check(PlayUntilHeld(sim, 0), "voice ports: voice 1 holds a note");
  Check(WaitFor([&] { return StuckOn(reader.Taken()) > 0; }), "voice ports: the port has the held note");
  const int64 releasedBefore = ProbeStatus(host, *sim.connection)["voicePortReleased"];
  Post(host, sim, session, request++, {{"type", "panic"}});
  Blocks(sim, 2);
  // the engine's note-off, not the sender's own release after a process gap
  Check(WaitFor([&] { return StuckOn(reader.Taken()) == 0; }) &&
          ProbeStatus(host, *sim.connection)["voicePortReleased"] == releasedBefore,
        "voice ports: a panic's note-off reaches the port");
  SetPlaying(sim, false);
  Blocks(sim, 2);

  // --- an offline render sends nothing ---------------------------------------
  PumpFor(50);
  reader.Clear();
  const int64 sentBefore = ProbeStatus(host, *sim.connection)["voicePortSent0"];
  Deactivate(sim);
  Check(Setup(sim, 48000., kOffline), "voice ports: the instance renders offline");
  sim.data.processMode = kOffline;
  const size_t notesBefore = sim.events.size();
  SetPlaying(sim, true);
  Blocks(sim, 200);
  SetPlaying(sim, false);
  Blocks(sim, 2);
  PumpFor(100);
  Check(sim.events.size() > notesBefore, "voice ports: the render plays to the host (oracle)");
  Check(reader.Taken().empty() && ProbeStatus(host, *sim.connection)["voicePortSent0"] == sentBefore,
        "voice ports: an offline render sends nothing to a port");
  Deactivate(sim);
  sim.data.processMode = kRealtime;
  Setup(sim, 48000., kRealtime);

  // --- process() stops with a note held ---------------------------------------
  reader.Clear();
  Check(PlayUntilHeld(sim, 0), "voice ports: voice 1 holds a note again");
  Check(WaitFor([&] { return StuckOn(reader.Taken()) > 0; }), "voice ports: the port has that note");
  Check(WaitFor([&] { return StuckOn(reader.Taken()) == 0; }),
        "voice ports: a host that stops calling process lets go of the port's notes");
  SetPlaying(sim, false);
  Blocks(sim, 2);

  // --- two Punchers on one port ----------------------------------------------
  std::string otherSession;
  Sim other;
  if (StartInstance(module, host, other, engine, demo, "voice ports, second Puncher", &otherSession))
  {
    Check(Choose(host, other, otherSession, 2, 1, name), "voice ports: a second Puncher's voice 2 takes the same port");
    Check(WaitFor([&] { return ProbeStatus(host, *other.connection)["voicePortOpen1"] == 1; }),
          "voice ports: two Punchers can hold one port");
    reader.Clear();
    SetPlaying(other, true);
    Blocks(other, 300);
    SetPlaying(other, false);
    Blocks(other, 2);
    Check(WaitFor([&] { return NoteOnsOn(reader.Taken(), 1) == NoteOnsOn(other.events, 1); }),
          "voice ports: the second Puncher's voice reaches the shared port");
    CloseInstance(other);
  }

  // --- removed mid-note ------------------------------------------------------
  reader.Clear();
  Check(PlayUntilHeld(sim, 0), "voice ports: voice 1 holds a note before the plug-in is removed");
  Check(WaitFor([&] { return StuckOn(reader.Taken()) > 0; }), "voice ports: the port has it");
  const ULONGLONG before = GetTickCount64();
  CloseInstance(sim);
  std::printf("voice ports: removing the plug-in took %llu ms\n", GetTickCount64() - before);
  const bool ended = WaitFor([&] { return StuckOn(reader.Taken()) == 0; });
  const ULONGLONG endedAfter = GetTickCount64() - before;
  std::printf("voice ports: the note ended %llu ms after removal began\n", endedAfter);
  // under the sender's 250 ms process-gap release, which would otherwise pass this
  // with a destructor that did nothing
  Check(ended && endedAfter < 150, "voice ports: removing the plug-in ends the port's note");
}

}  // namespace

void RunVoicePortChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixture,
                        const char* documents)
{
  std::printf("--- voice ports (#516) ---\n");
  const Json cases = Json::parse(ReadFile(fixture), nullptr, false);
  if (!cases.is_object() || !cases.contains("cases"))
  {
    Check(false, "voice ports: engine fixture read");
    return;
  }
  const std::string engine = cases["cases"][0].value("message", "");
  const Json demo = DemoDocument(documents);

  // --- no port needed --------------------------------------------------------
  {
    Sim sim;
    std::string session;
    if (!StartInstance(module, host, sim, engine, demo, "voice ports", &session)) return;
    const Json ready = Json::parse(Hello(host, sim), nullptr, false);
    session = ready.value("session", "");
    Check(ready.contains("voicePorts") && ready["voicePorts"]["voices"].size() == 4 &&
            ready["voicePorts"]["voices"][0].is_null(),
          "voice ports: ready carries four voices, None by default");
    bool has = false;
    for (const auto& each : ready["capabilities"]) has = has || each == "voicePorts";
    Check(has, "voice ports: native advertises them");

    int request = 1;
    const auto refresh = Post(host, sim, session, request++, {{"type", "refreshVoicePorts"}});
    Check(refresh.size() == 1 && Json::parse(refresh[0], nullptr, false).value("type", "") == "ack",
          "voice ports: a refresh is acked");
    const int64 devices = static_cast<int64>(midiOutGetNumDevs());
    Check(devices == 0 || WaitFor([&] { return ProbeStatus(host, *sim.connection)["voicePortsAvailable"] > 0; }),
          "voice ports: a refresh lists the computer's output ports");

    const auto refused = Post(host, sim, session, request++, {{"type", "voicePort"}, {"voice", 4}, {"port", "x"}});
    Check(refused.size() == 1 && Json::parse(refused[0], nullptr, false).value("code", "") == "malformed",
          "voice ports: a voice past the last is refused");

    Check(Choose(host, sim, session, request++, 2, kMissingPort), "voice ports: a port that isn't there is kept by name");
    SetPlaying(sim, true);
    Blocks(sim, 100);
    SetPlaying(sim, false);
    Blocks(sim, 2);
    PumpFor(100);
    auto status = ProbeStatus(host, *sim.connection);
    Check(status["voicePortOpen2"] == 0 && status["voicePortSent2"] == 0 && status["voicePortFailures"] == 0,
          "voice ports: nothing is sent to a missing port");
    Check(NoteOns(sim.events) > 0 && Stuck(sim.events) == 0, "voice ports: the plug-in's own MIDI still plays");

    // saved by name: a fresh instance opens with the choice, with no editor
    MemoryStream saved;
    Check(sim.component->getState(&saved) == kResultOk, "voice ports: getState saves");
    Sim restored;
    if (OpenInstance(module, host, restored, "voice ports, restored"))
    {
      saved.seek(0, IBStream::kIBSeekSet, nullptr);
      Check(restored.component->setState(&saved) == kResultOk, "voice ports: setState restores");
      const Json back = Json::parse(Hello(host, restored), nullptr, false);
      Check(back.contains("voicePorts") && back["voicePorts"]["voices"][2] == kMissingPort &&
              back["voicePorts"]["voices"][0].is_null(),
            "voice ports: the choice comes back by name with the plug-in's state");
      CloseInstance(restored);
    }
    CloseInstance(sim);
  }

  // --- a loopback port -------------------------------------------------------
  char configured[128] = {};
  const std::string name = GetEnvironmentVariableA("PUNCHER_TEST_PORT", configured, sizeof(configured)) > 0
                             ? configured
                             : "Puncher Test";
  const std::wstring wide = winmmcapture::Wide(name);
  if (winmmcapture::FindInput(wide) < 0 || !winmmcapture::IsOutput(wide))
  {
    std::printf("voice ports: SKIPPED the delivery checks, no loopback port named \"%s\" "
                "(make one in loopMIDI, or set PUNCHER_TEST_PORT)\n", name.c_str());
    return;
  }
  RunWithPort(module, host, engine, demo, name);
}
