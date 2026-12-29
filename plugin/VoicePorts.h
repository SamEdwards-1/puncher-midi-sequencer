// A main instance's voices sent to MIDI output ports already on the computer
// (#516), so each voice of one Puncher can reach its own Live track through
// ports the user made (loopMIDI, say). Puncher creates no port and ships no
// driver: this is plain WinMM. The plug-in's normal output to the host doesn't
// change; it still carries every voice.
//
// Windows only, by dependency: this file pair is the one place that talks to the
// OS's MIDI (WinMM: midiOut*, plus QueryPerformanceCounter, CreateThread and the
// DLL pinning below), and the plug-in links winmm for it. A macOS build has to
// replace VoicePorts.cpp with CoreMIDI behind this same interface (plugin/PLAN.md,
// "Platform dependencies"). The ring, pacing and held-note rules should carry
// over; port names, the 31-character limit and the exit hang below are WinMM's.
//
// Threads:
// - Process thread: BeginBlock, Push. No WinMM call, lock, wait or allocation:
//   QueryPerformanceCounter and a fixed single-producer single-consumer ring. A
//   full ring drops the event and counts it.
// - Sender thread (one per instance, from its first chosen port until it is
//   destroyed; parked at 20 wakes a second with no port chosen): every
//   midiOutShortMsg of this instance, paced as below.
// - Port worker (one per loaded DLL, alive only while it has jobs): the device
//   list and every midiOutOpen. Each midiOutClose runs on a thread of its own.
// - Main thread: ChoosePort, Refresh, Service, which only queue jobs, so a slow
//   driver can't stall the editor's message handling.
//
// Why closing can't hang the host on unload: the destructor waits at most
// kStopWaitMs for the sender and never waits for a close. Every thread here
// pins this DLL (GetModuleHandleEx) and owns what it uses through a shared_ptr,
// so one stuck in a driver for ever keeps the DLL loaded and harms nothing.
// Don't "simplify" these to a joined std::thread or a midiOutClose in a
// destructor: a stuck WinMM call was seen on this path (3 of 13 runs when ports
// changed around an exit, plugin/README.md "Voice ports"), and a join would make
// that the host's hang.
//
// A port is shared by name across this DLL (two voices, or two Punchers in one
// host, hold one handle and take turns on its lock): many drivers refuse a
// second open of a device. Names are WinMM's, at most 31 characters; of two
// devices with one name, the first in WinMM's order is the one used.
//
// Pacing, from the virtual-ports test (about 1.5 ms latency, 1.3 ms worst
// variation outside Live): an event is due at its block's process() entry +
// offset / rate + 1 ms, so a block's events keep their spacing rather than all
// arriving at its start. The 1 ms lead is how long the sender may take to see an
// event at offset 0. FIFO: a late event delays those behind it.
//
// Notes can't hang on a port. The engine's note-offs for a stop, a bypass and a
// panic come through Push like any other event; the sender also tracks which
// voices hold which key on each port, and sends the note-offs itself when a
// voice moves off a port, when this instance is destroyed, and when process()
// stops being called (kStaleHeartbeatMs: Live's device off, or an offline render,
// which pushes nothing), which no host cleans up for an OS port. Only exact
// note-offs, never CC 123: another Puncher may be playing on the port.
#pragma once

#include <array>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace puncher {

class VoicePorts
{
public:
  static constexpr int kVoices = 4;
  using Names = std::array<std::string, kVoices>;

  struct VoiceStatus
  {
    bool open = false;
    uint64_t sent = 0;
    // 0 none; else the last midiOutOpen's MMRESULT, or kNotOnComputer
    uint32_t openError = 0;
  };
  static constexpr uint32_t kNotOnComputer = 0xFFFFFFFFu;

  struct Status
  {
    std::array<VoiceStatus, kVoices> voices{};
    uint64_t drops = 0;         // the ring was full
    uint64_t sendFailures = 0;  // midiOutShortMsg failed; the port is then reopened
    uint64_t notesReleased = 0;  // note-offs the sender made itself (see the header)
  };

  VoicePorts();
  ~VoicePorts();
  VoicePorts(const VoicePorts&) = delete;
  VoicePorts& operator=(const VoicePorts&) = delete;

  /** Voice `voice`'s port by name; empty for none. Main thread. */
  void ChoosePort(int voice, const std::string& name);
  void ChoosePorts(const Names& names);
  const Names& Ports() const { return mNames; }
  /** Asks for a new list of the computer's output ports. Main thread. */
  void Refresh();
  /**
   * OnIdle: takes a new list, opens a chosen port that came back, drops one
   * that went away or failed, and every kRescanMs while a voice has a port
   * asks for a new list. True when Available() changed.
   */
  bool Service(uint64_t nowMs);
  /** The computer's output ports at the last list; empty before the first. */
  const std::vector<std::string>& Available() const { return mAvailable; }

  /** Stamps this block's start. Process thread, once per real-time process(). */
  void BeginBlock(double sampleRate);
  /** One event for the ports of `voices` (bit v = voice v). Process thread. */
  void Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voices);

  Status GetStatus() const;
  /** "key: value" lines for the host report. */
  std::string ReportLines() const;

  struct Shared;  // VoicePorts.cpp: what the threads share with this object

private:
  void Start();
  void Reconcile();

  std::shared_ptr<Shared> mShared;
  bool mStarted = false;
  Names mNames;
  std::vector<std::string> mAvailable;
  bool mListAsked = false;
  uint64_t mSeenList = 0;
  uint64_t mLastScanMs = 0;

  // process thread
  int64_t mBlockStart = 0;
  double mTicksPerSample = 0.;
};

}  // namespace puncher
