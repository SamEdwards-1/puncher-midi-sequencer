#pragma once
// Voice buses: one VST3 event output bus per voice, after the combined one.
//
// Bus 0 ("MIDI Output") is every voice, as before; buses 1..kVoices
// ("Voice 1".."Voice 4") each carry one voice's own stream, the same
// messages a voice port gets (PortEvent, EngineRunner.h). A host that shows
// a plug-in's event outputs apart (FL Studio's Patcher: Outputs > Events)
// can then wire each voice to its own instrument from one Puncher. Live 11
// lists only bus 0 and never activates the others (README "Voice outputs"),
// so there this changes nothing.
//
// Invariants:
// - A voice bus gets events only while the host has it active (activateBus):
//   the VST3 rule for an inactive bus, and what keeps a host that reads every
//   event as one stream from playing each note twice.
// - The host's list stays in sample order across all buses. iPlug2 writes
//   bus 0 from its own queue inside IPlugVST3::process, so PuncherDev::process
//   hands it a Collector in place of the host's list, then Merge() writes
//   both streams to the host in one pass (bus 0 first on a shared sample).
// - Process thread only, fixed storage, no heap: what doesn't fit is dropped
//   and counted, except that a full Collector passes events straight through.
//
// README "Voice buses" has the set-up and what was measured.

#include <atomic>
#include <cstdint>
#include <cstring>

#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"

#include "EngineRunner.h"

namespace puncher {

constexpr int kVoiceBuses = 4;  // == VoicePorts::kVoices: the engine's voices

/** What the host did with the voice buses; read by the host report. */
struct VoiceBusStats
{
  std::atomic<bool> active[kVoiceBuses] = {};
  std::atomic<uint64_t> activations[kVoiceBuses] = {};
  std::atomic<uint64_t> events[kVoiceBuses] = {};
  std::atomic<uint64_t> dropped{0};  // a block's voice events past kMaxEvents

  bool AnyActive() const
  {
    for (const auto& each : active)
      if (each.load(std::memory_order_relaxed)) return true;
    return false;
  }
};

/** One block's voice-bus events, in sample order. */
class VoiceBusBlock
{
public:
  // two PushPortEvents a block at most (a role change's release, then the run)
  static constexpr int kMaxEvents = 2 * EngineRunner::kMaxPortEvents;

  void Clear() { mCount = 0; }
  int Count() const { return mCount; }
  const PortEvent& At(int i) const { return mEvents[i]; }

  /** Appends a batch that is itself in sample order, keeping the whole in
   *  order (a later batch may start before the earlier one ended). */
  void Add(const PortEvent* events, int count, VoiceBusStats& stats)
  {
    for (int i = 0; i < count; i++)
    {
      if (mCount >= kMaxEvents)
      {
        stats.dropped.fetch_add(static_cast<uint64_t>(count - i), std::memory_order_relaxed);
        return;
      }
      int j = mCount++;
      // stable: an equal offset stays behind what is already there
      while (j > 0 && mEvents[j - 1].message.offset > events[i].message.offset)
      {
        mEvents[j] = mEvents[j - 1];
        j--;
      }
      mEvents[j] = events[i];
    }
  }

private:
  PortEvent mEvents[kMaxEvents] = {};
  int mCount = 0;
};

/** Stands in for the host's output list while iPlug2 writes bus 0. Lives on
 *  a member of the plug-in, never deleted through release(). */
class EventCollector final : public Steinberg::Vst::IEventList
{
public:
  static constexpr int kCapacity = 2048;

  /** Empties it for a block whose real list is `host`. */
  void Reset(Steinberg::Vst::IEventList* host)
  {
    mHost = host;
    mCount = 0;
  }

  Steinberg::tresult PLUGIN_API queryInterface(const Steinberg::TUID iid, void** obj) override
  {
    if (Steinberg::FUnknownPrivate::iidEqual(iid, Steinberg::Vst::IEventList::iid) ||
        Steinberg::FUnknownPrivate::iidEqual(iid, Steinberg::FUnknown::iid))
    {
      *obj = this;
      return Steinberg::kResultOk;
    }
    *obj = nullptr;
    return Steinberg::kNoInterface;
  }
  Steinberg::uint32 PLUGIN_API addRef() override { return 1; }
  Steinberg::uint32 PLUGIN_API release() override { return 1; }

  Steinberg::int32 PLUGIN_API getEventCount() override { return mCount; }
  Steinberg::tresult PLUGIN_API getEvent(Steinberg::int32 index, Steinberg::Vst::Event& e) override
  {
    if (index < 0 || index >= mCount) return Steinberg::kResultFalse;
    e = mEvents[index];
    return Steinberg::kResultOk;
  }
  Steinberg::tresult PLUGIN_API addEvent(Steinberg::Vst::Event& e) override
  {
    // full: straight to the host, in the order given, rather than lost
    if (mCount >= kCapacity) return mHost ? mHost->addEvent(e) : Steinberg::kResultFalse;
    mEvents[mCount++] = e;
    return Steinberg::kResultOk;
  }

  int Count() const { return mCount; }
  Steinberg::Vst::Event& At(int i) { return mEvents[i]; }

private:
  Steinberg::Vst::IEventList* mHost = nullptr;
  Steinberg::Vst::Event mEvents[kCapacity];
  int mCount = 0;
};

/** One MIDI message as a VST3 event on `bus`, as iPlug2 writes bus 0's
 *  (IPlugVST3ProcessorBase::ProcessMidiOut): notes as note events, the rest
 *  as LegacyMIDICCOutEvent. False for a status that has no event. */
inline bool VoiceBusEvent(const MidiOut& m, int bus, Steinberg::Vst::Event& e)
{
  using namespace Steinberg::Vst;
  std::memset(&e, 0, sizeof(e));
  e.busIndex = bus;
  e.sampleOffset = m.offset;
  const Steinberg::int8 channel = static_cast<Steinberg::int8>(m.status & 0x0F);
  const auto cc = [&](Steinberg::uint8 number, uint8_t value, uint8_t value2) {
    e.type = Event::kLegacyMIDICCOutEvent;
    e.midiCCOut.channel = channel;
    e.midiCCOut.controlNumber = number;
    e.midiCCOut.value = static_cast<Steinberg::int8>(value & 0x7F);
    e.midiCCOut.value2 = static_cast<Steinberg::int8>(value2 & 0x7F);
  };
  switch (m.status & 0xF0)
  {
    case 0x90:
      e.type = Event::kNoteOnEvent;
      e.noteOn.channel = channel;
      e.noteOn.pitch = static_cast<Steinberg::int16>(m.data1 & 0x7F);
      e.noteOn.velocity = static_cast<float>(m.data2 & 0x7F) * (1.f / 127.f);
      e.noteOn.noteId = -1;
      return true;
    case 0x80:
      e.type = Event::kNoteOffEvent;
      e.noteOff.channel = channel;
      e.noteOff.pitch = static_cast<Steinberg::int16>(m.data1 & 0x7F);
      e.noteOff.velocity = static_cast<float>(m.data2 & 0x7F) * (1.f / 127.f);
      e.noteOff.noteId = -1;
      return true;
    case 0xA0: cc(kCtrlPolyPressure, m.data1, m.data2); return true;
    case 0xB0: cc(m.data1 & 0x7F, m.data2, 0); return true;
    case 0xC0: cc(kCtrlProgramChange, m.data1, 0); return true;
    case 0xD0: cc(kAfterTouch, m.data1, 0); return true;
    case 0xE0: cc(kPitchBend, m.data1, m.data2); return true;  // LSB, MSB
    default: return false;
  }
}

/** Writes bus 0's collected events and the block's voice events to the host
 *  in sample order; a voice event goes to each active bus of its voices. */
inline void MergeVoiceBuses(EventCollector& main, const VoiceBusBlock& voices, VoiceBusStats& stats,
                            Steinberg::Vst::IEventList* host)
{
  if (!host) return;
  bool active[kVoiceBuses];
  for (int v = 0; v < kVoiceBuses; v++) active[v] = stats.active[v].load(std::memory_order_relaxed);
  int m = 0;
  int p = 0;
  while (m < main.Count() || p < voices.Count())
  {
    const bool takeMain =
      p >= voices.Count() ||
      (m < main.Count() && main.At(m).sampleOffset <= voices.At(p).message.offset);
    if (takeMain)
    {
      host->addEvent(main.At(m++));
      continue;
    }
    const PortEvent& item = voices.At(p++);
    for (int v = 0; v < kVoiceBuses; v++)
    {
      if (!active[v] || !(item.voices & (1u << v))) continue;
      Steinberg::Vst::Event e;
      if (!VoiceBusEvent(item.message, v + 1, e)) continue;
      host->addEvent(e);
      stats.events[v].fetch_add(1, std::memory_order_relaxed);
    }
  }
}

}  // namespace puncher
