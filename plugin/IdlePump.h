#pragma once
// IdlePump: an idle tick on the editor's thread, for a host where iPlug2's
// own timer never fires.
//
// iPlug2 makes its idle timer in the plug-in's constructor with
// SetTimer(NULL, ...), a thread timer: it only fires on the thread that made
// it, and only if that thread runs a message loop. In FL Studio 21 it never
// fired (2026-12-13: an instance in Patcher wrote no host report, which
// OnIdle writes within a second), so nothing OnIdle does happened: no
// transport or host MIDI to the editor, no automation of patch settings, no
// saved runtime. This is a timer on a message-only window instead, made on
// the thread the host opens the editor on, which does pump.
//
// Invariants:
// - Start() and the ticks are on one thread (the editor's). Stop() may come
//   from any thread: the destructor's.
// - A tick never runs after Stop() returns, and Stop() never waits on the
//   editor's thread for longer than a tick takes (it shares a mutex with the
//   tick, nothing else), so a host that deletes the plug-in off that thread
//   while it waits there can't deadlock.
// - The window is destroyed on its own thread. When Stop() is on another, it
//   asks the window to close and pins this DLL, since the window procedure
//   must outlive a window that hasn't processed that yet.
// - It lives from the first editor opening to the instance's end, not just
//   while the editor is open: what OnIdle does is needed with it closed too.

#include <functional>
#include <memory>

namespace puncher {

class IdlePump
{
public:
  IdlePump() = default;
  ~IdlePump() { Stop(); }
  IdlePump(const IdlePump&) = delete;
  IdlePump& operator=(const IdlePump&) = delete;

  /** Starts ticking `tick` every `intervalMs` on the calling thread, which
   *  must run a message loop. False when the window couldn't be made. */
  bool Start(std::function<void()> tick, unsigned intervalMs);
  void Stop();
  bool Running() const { return mState != nullptr; }
  /** True when Start() was called on the calling thread. */
  bool OnOwnThread() const;

private:
  struct State;
  std::shared_ptr<State> mState;
};

}  // namespace puncher
