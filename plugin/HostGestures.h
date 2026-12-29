// Host gesture spans (#570): when the plug-in tells the host a parameter
// edit begins and ends (VST3 beginEdit / performEdit / endEdit), so a DAW
// recording automation writes a smooth lane and one undo step per move.
//
// Rules (plugin/README.md, "Host parameters"):
// - An editor edit made while the editor's pointer is held (a drag, from
//   press to release; the editor sends `pointer`) is one gesture: begin at
//   the first change, a perform per value, end at the release. An edit with
//   no pointer held (a key, a click whose press came first) is begin,
//   perform, end at once, as #430 did.
// - A bound CC moving a parameter (CcBindings.h) opens a gesture that stays
//   open while the CC keeps moving it and ends kCcQuietMs after its last
//   move: a knob turn is one gesture. The host can't see the knob's press.
// - A parameter has at most one gesture open, whoever moves it; it ends when
//   neither the pointer nor a CC holds it. The editor going away ends every
//   pointer-held one (Release), so none is left open in the host.
// Main thread only, allocation-free; PuncherDev turns the calls into
// iPlug2's Begin/EndInformHostOfParamChange and SendParameterValueFromUI.
#pragma once

#include "HostParams.h"

#include <cstdint>

namespace puncher {

class HostGestures
{
public:
  static constexpr uint64_t kCcQuietMs = 300;

  enum class Kind : uint8_t { Begin, Perform, End };
  struct Call
  {
    Kind kind;
    uint32_t id;
  };
  /** Room for the calls one method makes: a begin, perform and end per parameter. */
  static constexpr int kMaxCalls = 3 * kHostParamCount;
  struct Calls
  {
    Call list[kMaxCalls];
    int count = 0;
    void Add(Kind kind, uint32_t id)
    {
      if (count < kMaxCalls) list[count++] = {kind, id};
    }
  };

  /** The editor's pointer went down or up (`pointer`); up ends what it held. */
  void Pointer(bool down, Calls& out)
  {
    mPointerDown = down;
    if (!down) EndHeld(mPointerHeld, out, true);
  }
  /** The editor changed the parameters in `edited` (bit i = ID i). */
  void EditorEdits(uint32_t edited, Calls& out)
  {
    for (uint32_t id = 0; id < kHostParamCount; id++)
    {
      if (!(edited & (1u << id))) continue;
      Open(id, out);
      out.Add(Kind::Perform, id);
      if (mPointerDown) mPointerHeld |= 1u << id;
      else if (!(mCcHeld & (1u << id))) Close(id, out);
    }
  }
  /** A bound CC moved the parameters in `moved` at `nowMs`. */
  void CcMoves(uint32_t moved, uint64_t nowMs, Calls& out)
  {
    for (uint32_t id = 0; id < kHostParamCount; id++)
    {
      if (!(moved & (1u << id))) continue;
      Open(id, out);
      out.Add(Kind::Perform, id);
      mCcHeld |= 1u << id;
      mCcLastMs[id] = nowMs;
    }
  }
  /** Ends CC gestures quiet for kCcQuietMs (OnIdle). */
  void Tick(uint64_t nowMs, Calls& out)
  {
    uint32_t quiet = 0;
    for (uint32_t id = 0; mCcHeld && id < kHostParamCount; id++)
      if ((mCcHeld & (1u << id)) && nowMs - mCcLastMs[id] >= kCcQuietMs) quiet |= 1u << id;
    EndHeld(quiet, out, false);
  }
  /** The editor went away: ends what its pointer held, as a release would. */
  void Release(Calls& out) { Pointer(false, out); }

  uint32_t Open() const { return mOpen; }
  bool PointerDown() const { return mPointerDown; }

private:
  void Open(uint32_t id, Calls& out)
  {
    if (mOpen & (1u << id)) return;
    mOpen |= 1u << id;
    out.Add(Kind::Begin, id);
  }
  void Close(uint32_t id, Calls& out)
  {
    if (!(mOpen & (1u << id))) return;
    mOpen &= ~(1u << id);
    out.Add(Kind::End, id);
  }
  // `pointer`: let go of the pointer's hold, else of the CC's
  void EndHeld(uint32_t ids, Calls& out, bool pointer)
  {
    for (uint32_t id = 0; ids && id < kHostParamCount; id++)
    {
      if (!(ids & (1u << id))) continue;
      ids &= ~(1u << id);
      (pointer ? mPointerHeld : mCcHeld) &= ~(1u << id);
      if (!((mPointerHeld | mCcHeld) & (1u << id))) Close(id, out);
    }
  }

  bool mPointerDown = false;
  uint32_t mOpen = 0;         // begun, not yet ended
  uint32_t mPointerHeld = 0;  // edited while the pointer was down
  uint32_t mCcHeld = 0;       // moved by a CC, not yet quiet
  uint64_t mCcLastMs[kHostParamCount] = {};
};

}  // namespace puncher
