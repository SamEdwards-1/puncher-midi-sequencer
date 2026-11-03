// Voice outputs (#464): the DLL-wide links between a main instance and the
// instances that play one of its voices on their own DAW tracks.
//
// Why a voice output runs its own engine (a refinement of #464's design,
// which handed the main's events through a queue rendered a block ahead):
// every start resets the engine to its seed, so the same patch, seed,
// controls and host transport give the same notes on the same samples
// (EngineRunner.h, "Deterministic"). A voice output therefore runs its own
// EngineRunner over the main's document and seed, follows the host
// transport from its own ProcessContext, and filters to its voice
// (EngineRunner::SetVoiceFilter). It matches the main's output sample for
// sample in either process order, starts, seeks and loops included, with
// no lookahead and no latency; hosts process tracks in parallel in no
// promised order, and a queue fed by the main is a block late whenever the
// output runs first after a start, seek or loop (every Live loop: L7).
//
// What crosses between instances:
// - Control side, under one mutex: each main's document (DocumentText) and
//   engine seed, published on every change (PuncherDev::PublishSavedState);
//   each linked output prepares its own engine patch from it (PrepareDocument)
//   and hands it to its runner: SubmitRestore when the main or its seed is
//   new to it (a new engine, at the main's seed), else SubmitPrepared. Every
//   control-side call on an output's runner happens under the mutex
//   (delivery from either instance's thread, and the output's Service), so
//   the runner's single control side holds.
// - Process side, lock-free, in static storage that is never freed (an
//   output may read it while the main's instance is being destroyed): the
//   main's controls as played (seqlock), its modulation-CC switch, panic and
//   queued-step counters, bypass and play state, where its last block
//   played (an output starts only at a restart its main makes too:
//   EngineRunner::SetJoinGate), a heartbeat (+1 a block), and `owner`, a
//   generation
//   naming which instance holds the number (0 none). Main writes after each
//   block; outputs read before theirs, so in "output first" order a control
//   change, queued step or panic reaches the output one block late, and a
//   step boundary inside that block can then differ (README "Voice outputs").
//
// Links are by the main's host-report instance number (PuncherDev.cpp,
// ClaimReportNumber), 1..kMaxInstanceNumber; an overflow instance (65)
// can't be a main to link to. A host that recreates instances in another
// order after reloading a set can renumber them (the README says so).
//
// Invariants:
// - The process side allocates, locks and waits for nothing here.
// - An output plays only while its main is live: the number has a main, it
//   is the main whose document the output's runner holds (`fedOwner`), it
//   isn't bypassed, and its heartbeat moved within kStaleBlocks of the
//   output's blocks. A DAW may keep a deleted device alive, unprocessed (Live
//   keeps it for undo), so a main that stops being processed lets go of its
//   outputs too. kStaleBlocks is generous because a host may process tracks
//   ahead in bursts (REAPER's anticipative FX). Otherwise the runner is detached (all notes off,
//   EngineRunner::SetDetached). Two mains never cross: each output reads
//   only its own main's number, and checks the owner.
#pragma once

#include "EngineRunner.h"

#include <atomic>
#include <cstdint>
#include <string>
#include <vector>

namespace puncher {

/** An output's link, owned by its PuncherDev; the registry holds a pointer
 *  between AddOutput and RemoveOutput. Fields are control side (mutex)
 *  unless atomic. */
struct OutputLink
{
  EngineRunner* runner = nullptr;
  int main = 0;   // 0: not linked
  int voice = 0;  // 0..3
  // what the runner holds: the main (owner generation) whose document it
  // was fed, that document's revision and the seed its engine was made at
  uint64_t deliveredOwner = 0;
  uint64_t deliveredRevision = 0;
  uint32_t deliveredSeed = 0;
  int deliveredVoice = -1;
  // read by the output's process thread: the owner its runner plays
  std::atomic<uint64_t> fedOwner{0};
};

/** Output blocks with no main block before the main counts as gone. */
constexpr int kStaleBlocks = 64;

/** One main's state as an output's process thread reads it. */
struct MainView
{
  uint64_t owner = 0;
  LiveControls live;
  bool sendModulation = false;
  uint64_t panics = 0;
  uint64_t queued = 0;  // count << 8 | the last queued step
  bool bypassed = false;
  bool playing = false;
  bool armed = false;  // record armed: outputs go quiet too (#472)
  uint64_t blocks = 0;  // the heartbeat
  BlockPosition position;  // where its last block played (the join gate)
  // own play (#473): whether it plays on its own clock, +1 a start, the
  // run's first step (-1 the first playable) and tempo
  bool ownPlaying = false;
  uint64_t ownRuns = 0;
  int ownFrom = -1;
  double ownTempo = 120.;
};

/** Link states the editor shows (and the probe reports). */
enum class LinkState : int
{
  Linked = 0,
  MainMissing = 1,
  MainStopped = 2,
};

namespace voicelinks {

// === Control side (any thread but the process thread; one mutex) ===========

/** Instance `number` is a main from now on; returns its owner generation
 *  (0 for a number that can't be a main). */
uint64_t ClaimMain(int number);
/** Main `number` (claimed as `owner`) is gone or became an output: its
 *  outputs detach at their next block. */
void ReleaseMain(int number, uint64_t owner);
/** Main `number`'s document (midiseq file text; empty: none yet) and seed;
 *  linked outputs get it at once if it changed. */
void PublishDocument(int number, uint64_t owner, const std::string& document, uint32_t seed);

void AddOutput(OutputLink* link);
/** Before the link (and its runner) is destroyed. */
void RemoveOutput(OutputLink* link);
/** Links `link` to `main`'s `voice` (main 0: unlinked), and feeds it. */
void Link(OutputLink* link, int main, int voice);
/** The output's OnIdle: frees what its runner retired, feeds it if its
 *  main's document changed since. */
void ServiceOutput(OutputLink* link);

/** Bit v: some output is linked to main `number`'s voice v. */
uint8_t LinkedVoices(int number);
/** The numbers that have a main, ascending. */
std::vector<int> Mains();

// === Process side (lock-free) ===============================================

/** Main `number`, after each block (and each bypassed one). */
void PublishMain(int number, uint64_t owner, const LiveControls& live, bool sendModulation,
                 uint64_t panics, uint64_t queued, bool bypassed, bool playing, bool armed,
                 const BlockPosition& position, bool ownPlaying, uint64_t ownRuns, int ownFrom,
                 double ownTempo);
/** Main `number`'s state; false when no main holds the number. Any thread. */
bool ReadMain(int number, MainView& out);

/** The link state an output linked to `main` shows, with `fedOwner` the
 *  main its runner holds and `live` its process thread's last verdict
 *  (false: detached). Any thread. */
LinkState StateOf(int main, uint64_t fedOwner, bool live);

}  // namespace voicelinks
}  // namespace puncher
