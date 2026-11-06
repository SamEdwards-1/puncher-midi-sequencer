// Headless host smoke test for the built "Puncher (dev)" bundle (#422).
//
// Loads the .vst3 the way a DAW does (VST 3 SDK hosting classes), drives
// process() with and without a ProcessContext and captures the MIDI the
// plug-in emits. It proves the plug-in side of L1/L3/L4/L6/L7 before the
// user's Live and REAPER passes; it does NOT prove any DAW routes that MIDI.
//
//   HostSmokeTest <path to PuncherDev.vst3> <expected audio outputs (always 2)>
//                 [<native-events-v1.json> <editor open/close cycles>
//                  [<native-engine-patches-v1.json> <native-files-v1.json>]]
//   HostSmokeTest <path to the release PuncherDev.vst3> 2 --release
//
// Audio: every build has one stereo output, silent but for step auditions
// (plugin/PLAN.md: the bus since Live 11 refused the zero-bus build, the
// audition sound since #466). Run() fills the output buffers with a non-zero
// value before every process() call and counts any sample still non-zero
// afterwards, so a block the plug-in skipped zeroing fails as surely as one
// it wrote sound into; sequencing never makes a sound. AuditionChecks.cpp
// checks the audition sound itself.
//
// --release (validate.mjs --release): the release DLL has no #422 test
// generator (PuncherDev.cpp, #ifndef PUNCHER_RELEASE_BUILD) and no bridge
// probe, so the L3/L4/L6 measurements below, which play the generator, are
// replaced by checks that PUNCHER_TEST_GENERATOR=1 makes it emit nothing.
// The bus, category and state checks run the same; the dev run measures L3-L7.
//
// With the last two it also runs the saved-state checks (BridgeChecks.cpp
// "Saved state", #429): getState/setState round trip with the editor never
// opened, an older file version, corrupt, truncated and future chunks, and
// duplicated instances.
//
// With the last two arguments it also runs the host-transport checks
// (TransportChecks.cpp, #427: the engine sequencing from a simulated host's
// ProcessContext) and the editor-bridge checks (BridgeChecks.cpp, #426):
// handshake, malformed, oversized and stale messages through the bridge
// probe, playback unchanged by the editor, and real WebView2 editor
// open/close cycles (0 cycles skips the webview).
//
// Built and run by scripts/vst3/validate.mjs; its output is saved beside the
// validator's in plugin/qualification/validator/. Exit 0 = every check passed.
#include "BridgeChecks.h"
#include "public.sdk/source/common/memorystream.h"
#include "public.sdk/source/vst/hosting/eventlist.h"
#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/processdata.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"
#include "pluginterfaces/vst/ivstprocesscontext.h"

#include <windows.h>

#include <cstdio>
#include <cstdlib>
#include <map>
#include <string>

using namespace Steinberg;
using namespace Steinberg::Vst;

static int gFailures = 0;

void Check(bool ok, const char* what)
{
  std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
  if (!ok) gFailures++;
}

struct Capture
{
  int noteOns = 0;
  int noteOffs = 0;
  int minPitch = 128;
  int maxPitch = -1;
  int maxChannel = -1;
  bool offsetsInBlock = true;
  long nonZeroSamples = 0;  // output samples that were not 0.0 after process()
  std::map<int, int> ccOut;  // controlNumber -> count (128 aftertouch, 129 bend)
};

static Capture Run(IAudioProcessor& processor, HostProcessData& data, int blocks,
                   int blockSize, ProcessContext* ctx)
{
  Capture cap;
  EventList out(1024);
  EventList in(16);
  data.numSamples = blockSize;
  data.inputEvents = &in;
  data.outputEvents = &out;
  data.processContext = ctx;
  for (int b = 0; b < blocks; b++)
  {
    out.clear();
    // stale non-zero data, so an output the plug-in leaves untouched fails too
    for (int32 bus = 0; bus < data.numOutputs; bus++)
      for (int32 c = 0; c < data.outputs[bus].numChannels; c++)
        for (int s = 0; s < blockSize; s++) data.outputs[bus].channelBuffers32[c][s] = 1.f;
    processor.process(data);
    for (int32 bus = 0; bus < data.numOutputs; bus++)
      for (int32 c = 0; c < data.outputs[bus].numChannels; c++)
        for (int s = 0; s < blockSize; s++)
          if (data.outputs[bus].channelBuffers32[c][s] != 0.f) cap.nonZeroSamples++;
    for (int32 i = 0; i < out.getEventCount(); i++)
    {
      Event e{};
      out.getEvent(i, e);
      if (e.sampleOffset < 0 || e.sampleOffset >= blockSize) cap.offsetsInBlock = false;
      switch (e.type)
      {
        case Event::kNoteOnEvent:
          cap.noteOns++;
          cap.minPitch = std::min<int>(cap.minPitch, e.noteOn.pitch);
          cap.maxPitch = std::max<int>(cap.maxPitch, e.noteOn.pitch);
          cap.maxChannel = std::max<int>(cap.maxChannel, e.noteOn.channel);
          break;
        case Event::kNoteOffEvent:
          cap.noteOffs++;
          break;
        case Event::kLegacyMIDICCOutEvent:
          cap.ccOut[e.midiCCOut.controlNumber]++;
          cap.maxChannel = std::max<int>(cap.maxChannel, e.midiCCOut.channel);
          break;
        default:
          break;
      }
    }
    if (ctx)
    {
      ctx->projectTimeSamples += blockSize;
      ctx->projectTimeMusic += blockSize * ctx->tempo / 60. / ctx->sampleRate;
    }
  }
  return cap;
}

int main(int argc, char** argv)
{
  if (argc < 3)
  {
    std::printf("usage: HostSmokeTest <PuncherDev.vst3> <expected audio outputs>\n");
    return 2;
  }
  setvbuf(stdout, nullptr, _IONBF, 0);
  // The virtual-port experiment's timing tools (VirtualPortChecks.cpp)
  if (std::string(argv[1]) == "--port-read") return PortRead(argc, argv);
  if (std::string(argv[1]) == "--port-drive")
  {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    return PortDrive(argc, argv);
  }
  // Off for every check but RunVirtualPortChecks: an instance that opens ports
  // changes the OS device list under whatever else is running (Live, say).
  SetEnvironmentVariableA("PUNCHER_VIRTUAL_PORTS", "0");
  // WebView2 (the editor cycles) needs an STA thread with a message pump
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  // The #422 test generator is a dev switch since #427 (PuncherDev.h); the
  // L1-L7 checks below measure it, so this first instance turns it on. The
  // bridge and transport checks create theirs with it off.
  SetEnvironmentVariableA("PUNCHER_TEST_GENERATOR", "1");
  const int expectedAudioOuts = std::atoi(argv[2]);
  const bool release = argc == 4 && std::string(argv[3]) == "--release";
  std::string error;
  auto module = VST3::Hosting::Module::create(argv[1], error);
  if (!module)
  {
    std::printf("FAIL load module: %s\n", error.c_str());
    return 1;
  }
  HostApplication host;
  IPtr<IComponent> component;
  for (auto& info : module->getFactory().classInfos())
  {
    if (info.category() == kVstAudioEffectClass)
    {
      std::printf("class \"%s\" subCategories \"%s\"\n", info.name().c_str(),
                  info.subCategoriesString().c_str());
      Check(info.name() == "Puncher (dev)", "class name is Puncher (dev)");
      Check(info.subCategoriesString() == "Instrument", "subcategory is Instrument (L2)");
      component = module->getFactory().createInstance<IComponent>(info.ID());
      break;
    }
  }
  if (!component || component->initialize(&host) != kResultOk)
  {
    std::printf("FAIL create/initialize component\n");
    return 1;
  }
  FUnknownPtr<IAudioProcessor> processor(component);
  if (!processor)
  {
    std::printf("FAIL no IAudioProcessor\n");
    return 1;
  }

  // --- buses (L1) ------------------------------------------------------------
  const int32 audioIn = component->getBusCount(kAudio, kInput);
  const int32 audioOut = component->getBusCount(kAudio, kOutput);
  const int32 eventIn = component->getBusCount(kEvent, kInput);
  const int32 eventOut = component->getBusCount(kEvent, kOutput);
  std::printf("buses: audio %d in / %d out, event %d in / %d out\n", audioIn, audioOut,
              eventIn, eventOut);
  int32 audioOutChannels = 0;
  for (int32 i = 0; i < audioOut; i++)
  {
    BusInfo bus{};
    component->getBusInfo(kAudio, kOutput, i, bus);
    audioOutChannels += bus.channelCount;
  }
  Check(audioIn == 0, "no audio input bus");
  Check(audioOut == 1 && audioOutChannels == 2 && expectedAudioOuts == 2,
        "exactly one stereo audio output bus (L1: Live 11 refuses zero buses)");
  BusInfo ev{};
  Check(eventIn == 1 && eventOut == 1, "one event input and one event output bus");
  component->getBusInfo(kEvent, kOutput, 0, ev);
  Check(ev.channelCount == 16, "event output bus carries 16 channels");
  component->activateBus(kEvent, kInput, 0, true);
  component->activateBus(kEvent, kOutput, 0, true);
  for (int32 i = 0; i < audioOut; i++) component->activateBus(kAudio, kOutput, i, true);

  // --- processing -------------------------------------------------------------
  const double sampleRate = 48000.;
  const int blockSize = 512;
  ProcessSetup setup{kRealtime, kSample32, blockSize, sampleRate};
  Check(processor->setupProcessing(setup) == kResultOk, "setupProcessing");
  Check(component->setActive(true) == kResultOk, "setActive(true)");
  processor->setProcessing(true);
  HostProcessData data;
  data.prepare(*component, blockSize, kSample32);

  ProcessContext ctx{};
  ctx.state = ProcessContext::kPlaying | ProcessContext::kTempoValid |
              ProcessContext::kTimeSigValid | ProcessContext::kProjectTimeMusicValid;
  ctx.sampleRate = sampleRate;
  ctx.tempo = 120.;
  ctx.timeSigNumerator = 4;
  ctx.timeSigDenominator = 4;

  // 4 s playing at 120 BPM: 16 eighth-note steps
  Capture playing = Run(*processor, data, 375, blockSize, &ctx);
  std::printf("playing: %d note-on, %d note-off, pitches %d..%d, max channel %d\n",
              playing.noteOns, playing.noteOffs, playing.minPitch, playing.maxPitch,
              playing.maxChannel + 1);
  // offline (Live's export): a short run with processMode kOffline
  data.processMode = kOffline;
  Capture offline = Run(*processor, data, 20, blockSize, &ctx);
  data.processMode = kRealtime;
  long nonZero = playing.nonZeroSamples + offline.nonZeroSamples;
  if (release)
  {
    // no patch and no generator: a release instance stays silent until the
    // editor or a restored project gives it a patch
    ctx.state &= ~ProcessContext::kPlaying;
    Capture stopped = Run(*processor, data, 94, blockSize, &ctx);
    Capture noContext = Run(*processor, data, 94, blockSize, nullptr);
    Check(playing.noteOns == 0 && playing.ccOut.empty(),
          "release: PUNCHER_TEST_GENERATOR=1 plays nothing (generator compiled out)");
    Check(stopped.noteOns == 0 && noContext.noteOns == 0 && stopped.ccOut.empty() &&
              noContext.ccOut.empty(),
          "release: nothing while stopped or with no ProcessContext either");
    nonZero += stopped.nonZeroSamples + noContext.nonZeroSamples;
  }
  else
  {
    Check(playing.noteOns >= 15, "notes while playing (L3, plug-in side)");
    Check(playing.noteOns - playing.noteOffs <= 1 && playing.noteOffs <= playing.noteOns,
          "every note-on has its note-off");
    Check(playing.minPitch >= 60, "playing notes in the playing octave");
    Check(playing.maxChannel == 3, "channels 1-4 used");
    Check(playing.offsetsInBlock, "event offsets inside the block");
    const struct { int cc; const char* what; } wanted[] = {
      {1, "CC 1 sent as LegacyMIDICCOutEvent"},
      {11, "CC 11 sent as LegacyMIDICCOutEvent"},
      {74, "CC 74 sent as LegacyMIDICCOutEvent"},
      {20, "CC 20 (undefined) sent as LegacyMIDICCOutEvent"},
      {ControllerNumbers::kPitchBend, "pitch bend sent as LegacyMIDICCOutEvent kPitchBend"},
      {ControllerNumbers::kAfterTouch, "channel aftertouch sent as LegacyMIDICCOutEvent kAfterTouch"},
    };
    for (auto& w : wanted)
    {
      std::printf("  controlNumber %3d: %d events\n", w.cc, playing.ccOut[w.cc]);
      Check(playing.ccOut[w.cc] >= 15, w.what);
    }

    // stopped transport: the plug-in keeps generating, an octave lower (L6)
    ctx.state &= ~ProcessContext::kPlaying;
    Capture stopped = Run(*processor, data, 94, blockSize, &ctx);
    std::printf("stopped: %d note-on, pitches %d..%d\n", stopped.noteOns, stopped.minPitch,
                stopped.maxPitch);
    Check(stopped.noteOns >= 3, "notes while the transport is stopped");
    Check(stopped.minPitch == playing.minPitch - 12 && stopped.maxPitch == playing.maxPitch - 12,
          "stopped notes are an octave lower");

    // no ProcessContext at all: default 120 BPM, treated as stopped
    Capture noContext = Run(*processor, data, 94, blockSize, nullptr);
    Check(noContext.noteOns >= 3, "notes with no ProcessContext");
    nonZero += stopped.nonZeroSamples + noContext.nonZeroSamples;
  }
  std::printf("non-zero output samples: %ld\n", nonZero);
  Check(nonZero == 0,
        "every output sample is 0.0 (playing, offline, stopped, no ProcessContext)");

  processor->setProcessing(false);
  component->setActive(false);

  // --- state chunk -------------------------------------------------------------
  MemoryStream saved;
  Check(component->getState(&saved) == kResultOk, "getState");
  saved.seek(0, IBStream::kIBSeekSet, nullptr);
  Check(component->setState(&saved) == kResultOk, "setState round trip");
  char junk[16] = {'J', 'U', 'N', 'K'};
  MemoryStream foreign(junk, sizeof(junk));
  Check(component->setState(&foreign) != kResultOk, "foreign state chunk rejected");

  data.unprepare();
  component->terminate();

  SetEnvironmentVariableA("PUNCHER_TEST_GENERATOR", nullptr);
  if (argc >= 5)
  {
    const char* documents = argc >= 6 ? argv[5] : nullptr;
    RunTransportChecks(*module, host, argv[3], documents);
    RunHostMidiChecks(*module, host, argv[3], documents);
    RunOwnPlayChecks(*module, host, argv[3], documents);
    RunParameterChecks(*module, host, argv[3], documents);
    RunVoiceOutputChecks(*module, host, argv[3], documents);
    RunVirtualPortChecks(*module, host, argv[3], documents);
    RunAuditionChecks(*module, host, argv[3], documents);
    RunBridgeChecks(*module, host, argv[3], std::atoi(argv[4]), argc >= 6 ? argv[5] : nullptr);
  }
  if (argc >= 7) RunStateChecks(*module, host, argv[5], argv[6]);
  if (argc >= 6)
  {
    const std::vector<uint8_t> saved = RunStressChecks(*module, host, argv[5], std::atoi(argv[4]) > 0);
    // last, with this file's module released, so each reload really unloads.
    // The first instance's interfaces go first: released after the DLL
    // unloads, they would call into unmapped code.
    processor = nullptr;
    component = nullptr;
    module.reset();
    RunReloadChecks(host, argv[1], saved);
  }

  std::printf("%s: %d failure(s)\n", gFailures ? "FAILED" : "PASSED", gFailures);
  return gFailures ? 1 : 0;
}
