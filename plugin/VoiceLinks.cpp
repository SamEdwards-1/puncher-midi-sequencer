// Voice outputs (#464); the contract is in VoiceLinks.h.
#include "VoiceLinks.h"

#include "StateChunk.h"

#include <algorithm>
#include <mutex>

namespace puncher {
namespace voicelinks {

namespace {

constexpr int kSlots = static_cast<int>(kMaxInstanceNumber);

// Process side: one per instance number, never freed (VoiceLinks.h).
struct Mirror
{
  std::atomic<uint64_t> owner{0};
  std::atomic<uint32_t> sequence{0};  // seqlock over the fields below: odd while writing
  std::atomic<uint32_t> word{0};      // PackLive
  std::atomic<double> accent{20.};
  std::atomic<bool> sendModulation{false};
  std::atomic<uint64_t> panics{0};
  std::atomic<uint64_t> queued{0};
  std::atomic<bool> bypassed{false};
  std::atomic<bool> playing{false};
  std::atomic<bool> armed{false};
  std::atomic<bool> ownPlaying{false};  // #473
  std::atomic<uint64_t> ownRuns{0};
  std::atomic<int> ownFrom{-1};
  std::atomic<double> ownTempo{120.};
  std::atomic<uint64_t> blocks{0};
  // BlockPosition: the main runner's transport, not the host's play flag
  // (a bypassed main follows none)
  std::atomic<bool> positionPlaying{false};
  std::atomic<bool> restarted{false};
  std::atomic<double> startBeat{0.};
  std::atomic<double> endBeat{0.};
};
Mirror gMirrors[kSlots];

// Control side, under gMutex.
struct MainDocument
{
  uint64_t owner = 0;
  std::string document;
  uint32_t seed = EngineRunner::kSeed;
  uint64_t revision = 0;
};
std::mutex gMutex;
MainDocument gMains[kSlots];
std::vector<OutputLink*> gOutputs;
std::atomic<uint64_t> gOwners{0};

bool Valid(int number) { return number >= 1 && number <= kSlots; }

// The MIDI channel (1..16) of `voice` in a prepared patch object.
int VoiceChannel(const Json& patch, int voice)
{
  const auto voices = patch.find("voices");
  if (voices != patch.end() && voices->is_array() && voice < static_cast<int>(voices->size()))
  {
    const Json& v = (*voices)[static_cast<size_t>(voice)];
    const auto channel = v.find("channel");
    if (channel != v.end() && channel->is_number_integer())
    {
      const int c = channel->get<int>();
      if (c >= 1 && c <= 16) return c;
    }
  }
  return voice + 1;
}

// Under gMutex. Brings `link`'s runner to its main's document; does nothing
// while there is none, so the output stays detached (fedOwner differs).
void Feed(OutputLink& link)
{
  if (!link.runner) return;
  if (!Valid(link.main))
  {
    link.fedOwner.store(0, std::memory_order_release);
    return;
  }
  const MainDocument& main = gMains[link.main - 1];
  if (main.owner == 0 || main.document.empty()) return;
  if (main.owner == link.deliveredOwner && main.revision == link.deliveredRevision &&
      link.voice == link.deliveredVoice)
    return;
  MidiseqPatch* patch = nullptr;
  Json canonical;
  uint32_t savedVersion = 0;
  std::string error;
  // the main accepted this document, so it prepares here too
  if (!PrepareDocument(main.document, patch, canonical, savedVersion, error)) return;
  const bool newEngine = main.owner != link.deliveredOwner || main.seed != link.deliveredSeed ||
                         !link.runner->HasEngine();
  MidiseqResult result;
  if (newEngine)
  {
    MidiseqSnapshot* none = nullptr;  // every start resets to the seed anyway
    result = link.runner->SubmitRestore(patch, none, main.seed);
  }
  else
  {
    result = link.runner->SubmitPrepared(patch);
  }
  midiseq_patch_destroy(patch);  // NULL once taken
  if (result != MIDISEQ_OK) return;
  link.runner->SetVoiceFilter(link.voice, VoiceChannel(canonical, link.voice));
  link.deliveredOwner = main.owner;
  link.deliveredRevision = main.revision;
  link.deliveredSeed = main.seed;
  link.deliveredVoice = link.voice;
  link.fedOwner.store(main.owner, std::memory_order_release);
}

}  // namespace

// === Control side ===========================================================

uint64_t ClaimMain(int number)
{
  if (!Valid(number)) return 0;
  std::lock_guard<std::mutex> lock(gMutex);
  const uint64_t owner = gOwners.fetch_add(1) + 1;
  gMains[number - 1] = MainDocument{owner, {}, EngineRunner::kSeed, 0};
  Mirror& m = gMirrors[number - 1];
  m.bypassed.store(false, std::memory_order_relaxed);
  m.playing.store(false, std::memory_order_relaxed);
  m.owner.store(owner, std::memory_order_release);
  return owner;
}

void ReleaseMain(int number, uint64_t owner)
{
  if (!Valid(number) || owner == 0) return;
  std::lock_guard<std::mutex> lock(gMutex);
  if (gMains[number - 1].owner != owner) return;
  gMains[number - 1] = MainDocument{};
  gMirrors[number - 1].owner.store(0, std::memory_order_release);
}

void PublishDocument(int number, uint64_t owner, const std::string& document, uint32_t seed)
{
  if (!Valid(number) || owner == 0) return;
  std::lock_guard<std::mutex> lock(gMutex);
  MainDocument& main = gMains[number - 1];
  if (main.owner != owner || (main.document == document && main.seed == seed)) return;
  main.document = document;
  main.seed = seed;
  main.revision++;
  for (OutputLink* link : gOutputs)
    if (link->main == number) Feed(*link);
}

void AddOutput(OutputLink* link)
{
  std::lock_guard<std::mutex> lock(gMutex);
  if (std::find(gOutputs.begin(), gOutputs.end(), link) == gOutputs.end()) gOutputs.push_back(link);
}

void RemoveOutput(OutputLink* link)
{
  std::lock_guard<std::mutex> lock(gMutex);
  gOutputs.erase(std::remove(gOutputs.begin(), gOutputs.end(), link), gOutputs.end());
}

void Link(OutputLink* link, int main, int voice)
{
  std::lock_guard<std::mutex> lock(gMutex);
  link->main = Valid(main) ? main : 0;
  link->voice = voice >= 0 && voice < 4 ? voice : 0;
  // a new main (or none) is fed from scratch; a new voice of the same main
  // keeps the engine and changes the filter
  if (link->main == 0 || link->deliveredOwner != gMains[link->main - 1].owner)
    link->fedOwner.store(0, std::memory_order_release);
  Feed(*link);
}

void ServiceOutput(OutputLink* link)
{
  std::lock_guard<std::mutex> lock(gMutex);
  if (link->runner) link->runner->Service();
  Feed(*link);
}

uint8_t LinkedVoices(int number)
{
  std::lock_guard<std::mutex> lock(gMutex);
  uint8_t mask = 0;
  for (const OutputLink* link : gOutputs)
    if (link->main == number) mask = static_cast<uint8_t>(mask | (1u << link->voice));
  return mask;
}

std::vector<int> Mains()
{
  std::vector<int> numbers;
  for (int i = 0; i < kSlots; i++)
    if (gMirrors[i].owner.load(std::memory_order_acquire) != 0) numbers.push_back(i + 1);
  return numbers;
}

// === Process side ===========================================================

void PublishMain(int number, uint64_t owner, const LiveControls& live, bool sendModulation,
                 uint64_t panics, uint64_t queued, bool bypassed, bool playing, bool armed,
                 const BlockPosition& position, bool ownPlaying, uint64_t ownRuns, int ownFrom,
                 double ownTempo)
{
  if (!Valid(number) || owner == 0) return;
  Mirror& m = gMirrors[number - 1];
  if (m.owner.load(std::memory_order_acquire) != owner) return;
  // one writer per number (the main's process thread), so a plain seqlock
  const uint32_t sequence = m.sequence.load(std::memory_order_relaxed);
  m.sequence.store(sequence + 1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  m.word.store(PackLive(live), std::memory_order_relaxed);
  m.accent.store(live.accentAmount, std::memory_order_relaxed);
  m.sendModulation.store(sendModulation, std::memory_order_relaxed);
  m.panics.store(panics, std::memory_order_relaxed);
  m.queued.store(queued, std::memory_order_relaxed);
  m.bypassed.store(bypassed, std::memory_order_relaxed);
  m.playing.store(playing, std::memory_order_relaxed);
  m.armed.store(armed, std::memory_order_relaxed);
  m.ownPlaying.store(ownPlaying, std::memory_order_relaxed);
  m.ownRuns.store(ownRuns, std::memory_order_relaxed);
  m.ownFrom.store(ownFrom, std::memory_order_relaxed);
  m.ownTempo.store(ownTempo, std::memory_order_relaxed);
  m.positionPlaying.store(position.playing, std::memory_order_relaxed);
  m.restarted.store(position.restarted, std::memory_order_relaxed);
  m.startBeat.store(position.startBeat, std::memory_order_relaxed);
  m.endBeat.store(position.endBeat, std::memory_order_relaxed);
  m.blocks.store(m.blocks.load(std::memory_order_relaxed) + 1, std::memory_order_relaxed);
  m.sequence.store(sequence + 2, std::memory_order_release);
}

bool ReadMain(int number, MainView& out)
{
  if (!Valid(number)) return false;
  const Mirror& m = gMirrors[number - 1];
  // A reader never waits: a few tries, then the fields as read (a torn read
  // is at most one block of the main's controls mixed with the last's).
  for (int attempt = 0; attempt < 4; attempt++)
  {
    const uint32_t sequence = m.sequence.load(std::memory_order_acquire);
    out.owner = m.owner.load(std::memory_order_acquire);
    out.live = UnpackLive(m.word.load(std::memory_order_relaxed), m.accent.load(std::memory_order_relaxed));
    out.sendModulation = m.sendModulation.load(std::memory_order_relaxed);
    out.panics = m.panics.load(std::memory_order_relaxed);
    out.queued = m.queued.load(std::memory_order_relaxed);
    out.bypassed = m.bypassed.load(std::memory_order_relaxed);
    out.playing = m.playing.load(std::memory_order_relaxed);
    out.armed = m.armed.load(std::memory_order_relaxed);
    out.ownPlaying = m.ownPlaying.load(std::memory_order_relaxed);
    out.ownRuns = m.ownRuns.load(std::memory_order_relaxed);
    out.ownFrom = m.ownFrom.load(std::memory_order_relaxed);
    out.ownTempo = m.ownTempo.load(std::memory_order_relaxed);
    out.blocks = m.blocks.load(std::memory_order_relaxed);
    out.position.playing = m.positionPlaying.load(std::memory_order_relaxed);
    out.position.restarted = m.restarted.load(std::memory_order_relaxed);
    out.position.startBeat = m.startBeat.load(std::memory_order_relaxed);
    out.position.endBeat = m.endBeat.load(std::memory_order_relaxed);
    std::atomic_thread_fence(std::memory_order_acquire);
    if (!(sequence & 1u) && m.sequence.load(std::memory_order_relaxed) == sequence) break;
  }
  return out.owner != 0;
}

LinkState StateOf(int main, uint64_t fedOwner, bool live)
{
  MainView view;
  if (!ReadMain(main, view)) return LinkState::MainMissing;
  if (!live || view.bypassed || !view.playing || view.owner != fedOwner) return LinkState::MainStopped;
  return LinkState::Linked;
}

}  // namespace voicelinks
}  // namespace puncher
