// CC bindings (#570): a host parameter (HostParams.h) that follows a MIDI CC
// arriving on the plug-in's own track, per instance.
//
// - Learn: the editor's "Bind to CC" (`bindCC`) arms parameter p; the next
//   CC from the host binds to it (channel and number, as the knob or clip
//   sends it). A CC binds to one parameter: binding it again moves it.
// - A bound CC sets its parameter to value / 127 normalized (the stepped
//   mapping, HostParams.h ParamPlain). A control (ID < kLiveParamCount) is
//   queued to EngineRunner at the CC's sample like a host point, so it plays
//   there and reaches the editor as host automation does; every move is
//   also reported (TakeMoved) for the main thread to tell the host
//   (HostGestures.h) and to edit the patch for a patch setting.
// - The CC always reaches the recorder as well (PuncherDev::ProcessMidiMsg
//   queues the input first): a binding adds a destination, it takes none.
// Threads: OnCC / RouteHostCC run on the process thread and only load and
// store atomics (no allocation, no lock); everything else is the control
// (main) thread's. Saved in the state chunk's 'CCBD' section (StateChunk.h).
#pragma once

#include "EngineRunner.h"
#include "HostParams.h"

#include <atomic>
#include <cstdint>
#include <vector>

namespace puncher {

struct CcBinding
{
  uint32_t param = 0;   // host parameter ID
  uint8_t channel = 0;  // 0..15 (MIDI channel 1..16)
  uint8_t cc = 0;       // 0..127
  bool operator==(const CcBinding& o) const
  {
    return param == o.param && channel == o.channel && cc == o.cc;
  }
};

class CcBindings
{
public:
  // A slot holds channel << 7 | cc, or kNone.
  static constexpr uint16_t kNone = 0xFFFF;
  static constexpr uint32_t kNoLearned = 0xFFFFFFFFu;

  CcBindings()
  {
    for (auto& slot : mSlots) slot.store(kNone, std::memory_order_relaxed);
  }

  // === Control side ===

  /** Binds `param` to (channel, cc), unbinding that CC from any other. */
  bool Bind(uint32_t param, uint8_t channel, uint8_t cc)
  {
    if (param >= kHostParamCount || channel > 15 || cc > 127) return false;
    const uint16_t key = static_cast<uint16_t>(channel << 7 | cc);
    bool changed = false;
    for (uint32_t id = 0; id < kHostParamCount; id++)
    {
      const uint16_t now = mSlots[id].load(std::memory_order_relaxed);
      const uint16_t want = id == param ? key : now == key ? kNone : now;
      if (mSlots[id].exchange(want, std::memory_order_release) != want) changed = true;
    }
    return changed;
  }
  bool Unbind(uint32_t param)
  {
    return param < kHostParamCount && mSlots[param].exchange(kNone, std::memory_order_release) != kNone;
  }
  /** Every binding, by parameter ID. */
  std::vector<CcBinding> List() const
  {
    std::vector<CcBinding> out;
    for (uint32_t id = 0; id < kHostParamCount; id++)
    {
      const uint16_t key = mSlots[id].load(std::memory_order_acquire);
      if (key != kNone)
        out.push_back({id, static_cast<uint8_t>(key >> 7), static_cast<uint8_t>(key & 0x7F)});
    }
    return out;
  }
  /** A restore's bindings in place of these (an unknown ID is skipped). */
  void Replace(const std::vector<CcBinding>& bindings)
  {
    for (auto& slot : mSlots) slot.store(kNone, std::memory_order_release);
    for (const CcBinding& b : bindings) Bind(b.param, b.channel, b.cc);
  }
  /** Arms `param` to bind the next CC; -1 stops learning. */
  void Learn(int32_t param)
  {
    mLearning.store(param >= 0 && param < static_cast<int32_t>(kHostParamCount) ? param : -1,
                    std::memory_order_release);
  }
  int32_t Learning() const { return mLearning.load(std::memory_order_acquire); }
  /** A CC the process thread learned: binds it and says which. */
  bool TakeLearned(CcBinding& out)
  {
    const uint32_t learned = mLearned.exchange(kNoLearned, std::memory_order_acq_rel);
    if (learned == kNoLearned) return false;
    out = {learned >> 16, static_cast<uint8_t>((learned >> 7) & 0x0F), static_cast<uint8_t>(learned & 0x7F)};
    Bind(out.param, out.channel, out.cc);
    return true;
  }
  /** The parameters a bound CC moved since the last call, and each one's
   *  last plain value in `plain` (indexed by ID). */
  uint32_t TakeMoved(int (&plain)[kHostParamCount])
  {
    const uint32_t moved = mMovedMask.exchange(0, std::memory_order_acq_rel);
    for (uint32_t id = 0; id < kHostParamCount; id++)
      if (moved & (1u << id)) plain[id] = mMovedPlain[id].load(std::memory_order_relaxed);
    return moved;
  }

  // === Process thread ===

  /**
   * A CC from the host track (channel 0..15). While learning, it is the
   * learned CC and moves nothing; else every parameter bound to it is moved
   * and its mask returned.
   */
  uint32_t OnCC(uint8_t channel, uint8_t cc, uint8_t value)
  {
    const uint16_t key = static_cast<uint16_t>((channel & 0x0F) << 7 | (cc & 0x7F));
    int32_t learning = mLearning.load(std::memory_order_acquire);
    if (learning >= 0 &&
        mLearning.compare_exchange_strong(learning, -1, std::memory_order_acq_rel))
    {
      mLearned.store(static_cast<uint32_t>(learning) << 16 | key, std::memory_order_release);
      return 0;
    }
    uint32_t moved = 0;
    for (uint32_t id = 0; id < kHostParamCount; id++)
    {
      if (mSlots[id].load(std::memory_order_acquire) != key) continue;
      mMovedPlain[id].store(ParamPlain(id, value / 127.), std::memory_order_relaxed);
      moved |= 1u << id;
    }
    if (moved) mMovedMask.fetch_or(moved, std::memory_order_release);
    return moved;
  }

private:
  std::atomic<uint16_t> mSlots[kHostParamCount];
  std::atomic<int32_t> mLearning{-1};
  std::atomic<uint32_t> mLearned{kNoLearned};  // param << 16 | channel << 7 | cc
  std::atomic<int32_t> mMovedPlain[kHostParamCount] = {};
  std::atomic<uint32_t> mMovedMask{0};
};

/**
 * Process thread: one host MIDI message (iPlug2's IMidiMsg fields) through
 * the bindings. A bound control is queued to `runner` at `offset`, as a
 * host automation point is (EngineRunner::QueueParam). Returns the moved
 * parameters' mask. The caller has already queued the message as input.
 */
inline uint32_t RouteHostCC(CcBindings& bindings, EngineRunner& runner, int32_t offset, uint8_t status,
                            uint8_t data1, uint8_t data2)
{
  if ((status & 0xF0) != 0xB0) return 0;
  const uint32_t moved = bindings.OnCC(status & 0x0F, data1, data2);
  for (uint32_t id = 0; moved && id < kLiveParamCount; id++)
    if (moved & (1u << id)) runner.QueueParam(offset, id, (data2 & 0x7F) / 127.);
  return moved;
}

}  // namespace puncher
