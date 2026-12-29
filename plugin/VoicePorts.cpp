// Voices to existing MIDI ports (#516): the threads, the pacing and why closing
// can't hang the host are in VoicePorts.h.
//
// Sections: === Pinned threads === · === Open ports === · === Port worker === ·
// === Sender thread === · === Main thread === · === Process thread === ·
// === Any thread ===
#include "VoicePorts.h"

#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>

#include <algorithm>
#include <atomic>
#include <deque>
#include <map>
#include <mutex>

namespace puncher {

namespace {

constexpr DWORD kStopWaitMs = 1000;        // the sender's note-offs, at most this long
constexpr uint64_t kRescanMs = 2000;       // a voice's port coming back within this
constexpr int64_t kStaleHeartbeatMs = 250;  // as PuncherDev's process-gap rule (#466)

// Holds several hundred ms of the busiest block (kMaxPortEvents is 1024), never a
// reason to allocate on the process thread.
constexpr uint32_t kRingSize = 8192;
static_assert((kRingSize & (kRingSize - 1)) == 0, "the ring masks its indices");

struct Item
{
  int64_t due;  // QueryPerformanceCounter ticks
  uint8_t status, data1, data2, voices;
};

int64_t Qpc()
{
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return t.QuadPart;
}

int64_t TicksPerSecond()
{
  LARGE_INTEGER f;
  QueryPerformanceFrequency(&f);
  return f.QuadPart;
}

std::string ToUtf8(const wchar_t* text)
{
  const int size = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
  std::string out(size > 0 ? size - 1 : 0, '\0');
  if (size > 1) WideCharToMultiByte(CP_UTF8, 0, text, -1, out.data(), size, nullptr, nullptr);
  return out;
}

// === Pinned threads =========================================================

// A thread that can outlive the instance, and the host unloading this DLL: it
// holds a reference to the module and drops it in the same call that ends the
// thread, so its code is never unmapped under it (VoicePorts.h).
struct PinnedStart
{
  HMODULE module;
  void (*run)(void*);
  void* arg;
};

DWORD WINAPI PinnedThread(void* raw)
{
  const PinnedStart start = *static_cast<PinnedStart*>(raw);
  delete static_cast<PinnedStart*>(raw);
  start.run(start.arg);
  FreeLibraryAndExitThread(start.module, 0);
}

bool StartPinned(void (*run)(void*), void* arg)
{
  HMODULE module = nullptr;
  if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
                          reinterpret_cast<LPCWSTR>(&PinnedThread), &module))
    return false;
  auto* start = new PinnedStart{module, run, arg};
  HANDLE thread = CreateThread(nullptr, 0, &PinnedThread, start, 0, nullptr);
  if (!thread)
  {
    delete start;
    FreeLibrary(module);
    return false;
  }
  CloseHandle(thread);
  return true;
}

// === Open ports =============================================================

/** One open output port, shared by name. Destroying it closes the device on a
 *  thread of its own, so the last holder never waits for the driver. */
struct OpenPort
{
  std::string name;
  HMIDIOUT handle = nullptr;
  std::mutex sendLock;  // sender threads only, never the process thread
  std::atomic<bool> failed{false};

  ~OpenPort()
  {
    // if no thread can start, the handle leaks until the host exits: better
    // than a close here, which is what this type exists to avoid
    StartPinned([](void* h) { midiOutClose(static_cast<HMIDIOUT>(h)); }, handle);
  }

  bool Send(DWORD message)
  {
    std::lock_guard<std::mutex> lock(sendLock);
    const bool ok = midiOutShortMsg(handle, message) == MMSYSERR_NOERROR;
    if (!ok) failed.store(true, std::memory_order_relaxed);
    return ok;
  }
};

}  // namespace

// What an instance's threads share. The instance, its sender and any open job
// each hold a reference, so a stuck thread can't outlive what it reads.
struct VoicePorts::Shared
{
  Shared() : ticksPerSecond(TicksPerSecond()), done(CreateEventW(nullptr, TRUE, FALSE, nullptr)) {}
  ~Shared()
  {
    if (done) CloseHandle(done);
  }

  const int64_t ticksPerSecond;
  HANDLE done;  // the sender finished its note-offs

  std::unique_ptr<Item[]> ring;  // made before `mapped` first has a bit set
  std::atomic<uint32_t> head{0};  // written by the process thread
  std::atomic<uint32_t> tail{0};  // written by the sender thread
  std::atomic<uint8_t> mapped{0};  // bit v = voice v has a port chosen
  std::atomic<bool> stop{false};
  std::atomic<int64_t> heartbeat{0};

  // The port each voice sends to. The worker and the main thread write it,
  // the sender takes a copy when `portsChanged` says so. `wanted` is +1 for every
  // new choice, so an open that finishes after the choice moved on is dropped.
  std::mutex portsLock;
  std::array<std::shared_ptr<OpenPort>, kVoices> ports;
  std::array<uint64_t, kVoices> wanted{};
  std::array<bool, kVoices> opening{};
  std::atomic<bool> portsChanged{false};

  std::array<std::atomic<uint32_t>, kVoices> openError{};
  std::array<std::atomic<uint64_t>, kVoices> sent{};
  std::atomic<uint64_t> drops{0};
  std::atomic<uint64_t> sendFailures{0};
  std::atomic<uint64_t> notesReleased{0};
};

namespace {

// === Port worker ============================================================

// Lives for the whole process once made, deliberately never destroyed: a static
// destructor could run at DLL unload with a pinned close thread still going, and
// a process exit frees it anyway. Not a leak that grows: one per DLL load.
class PortWorker
{
public:
  static PortWorker& Get()
  {
    static PortWorker* worker = new PortWorker;
    return *worker;
  }

  void RequestList()
  {
    std::lock_guard<std::mutex> lock(mLock);
    mListWanted = true;
    KickLocked();
  }

  void RequestOpen(std::shared_ptr<VoicePorts::Shared> shared, int voice, std::string name, uint64_t wanted)
  {
    std::lock_guard<std::mutex> lock(mLock);
    mOpens.push_back({std::move(shared), voice, std::move(name), wanted});
    KickLocked();
  }

  uint64_t ListGeneration() const { return mListGeneration.load(std::memory_order_acquire); }

  std::vector<std::string> List() const
  {
    std::lock_guard<std::mutex> lock(mLock);
    return mList;
  }

private:
  struct OpenJob
  {
    std::shared_ptr<VoicePorts::Shared> shared;
    int voice;
    std::string name;
    uint64_t wanted;
  };

  void KickLocked()
  {
    if (mRunning) return;
    mRunning = StartPinned([](void* self) { static_cast<PortWorker*>(self)->Run(); }, this);
  }

  // Ends when there is nothing to do, so an idle set holds no thread here and
  // the DLL no extra reference; the next job starts another.
  void Run()
  {
    for (;;)
    {
      bool list = false;
      OpenJob job{};
      {
        std::lock_guard<std::mutex> lock(mLock);
        list = mListWanted;
        mListWanted = false;
        if (!list)
        {
          if (mOpens.empty())
          {
            mRunning = false;
            return;
          }
          job = std::move(mOpens.front());
          mOpens.pop_front();
        }
      }
      if (list)
        ReadList();
      else
        Open(job);
    }
  }

  void ReadList()
  {
    std::vector<std::string> names;
    const UINT count = midiOutGetNumDevs();
    for (UINT id = 0; id < count; id++)
    {
      MIDIOUTCAPSW caps{};
      if (midiOutGetDevCapsW(id, &caps, sizeof(caps)) != MMSYSERR_NOERROR) continue;
      std::string name = ToUtf8(caps.szPname);
      // of two devices with one name, Open uses the first
      if (!name.empty() && std::find(names.begin(), names.end(), name) == names.end())
        names.push_back(std::move(name));
    }
    {
      std::lock_guard<std::mutex> lock(mLock);
      mList = std::move(names);
    }
    mListGeneration.fetch_add(1, std::memory_order_acq_rel);
  }

  void Open(const OpenJob& job)
  {
    uint32_t error = 0;
    std::shared_ptr<OpenPort> port = Find(job.name, error);
    VoicePorts::Shared& shared = *job.shared;
    shared.openError[job.voice].store(error, std::memory_order_relaxed);
    std::lock_guard<std::mutex> lock(shared.portsLock);
    if (shared.wanted[job.voice] != job.wanted) return;  // the choice moved on
    shared.opening[job.voice] = false;
    shared.ports[job.voice] = std::move(port);
    shared.portsChanged.store(true, std::memory_order_release);
  }

  // Worker thread only, so mOpen needs no lock. A failed port is left to go out
  // of use, and a new handle made for whoever asks next.
  std::shared_ptr<OpenPort> Find(const std::string& name, uint32_t& error)
  {
    auto known = mOpen.find(name);
    if (known != mOpen.end())
    {
      if (auto port = known->second.lock())
        if (!port->failed.load(std::memory_order_relaxed)) return port;
    }
    // WinMM's IDs shift when a port comes or goes: looked up afresh every time
    const UINT count = midiOutGetNumDevs();
    for (UINT id = 0; id < count; id++)
    {
      MIDIOUTCAPSW caps{};
      if (midiOutGetDevCapsW(id, &caps, sizeof(caps)) != MMSYSERR_NOERROR || ToUtf8(caps.szPname) != name)
        continue;
      HMIDIOUT handle = nullptr;
      const MMRESULT result = midiOutOpen(&handle, id, 0, 0, CALLBACK_NULL);
      if (result != MMSYSERR_NOERROR)
      {
        error = result;
        return nullptr;
      }
      auto port = std::make_shared<OpenPort>();
      port->name = name;
      port->handle = handle;
      mOpen[name] = port;
      return port;
    }
    error = VoicePorts::kNotOnComputer;
    return nullptr;
  }

  mutable std::mutex mLock;
  bool mRunning = false;
  bool mListWanted = false;
  std::deque<OpenJob> mOpens;
  std::vector<std::string> mList;
  std::atomic<uint64_t> mListGeneration{0};
  std::map<std::string, std::weak_ptr<OpenPort>> mOpen;
};

// === Sender thread ==========================================================

/** One port the sender holds, and which voices hold which key on it. */
struct Slot
{
  std::shared_ptr<OpenPort> port;
  uint8_t holders[16][128] = {};  // bit v = voice v holds the key
  int64_t onDue[16][128] = {};    // the last note-on's due time
};

class Sender
{
public:
  explicit Sender(std::shared_ptr<VoicePorts::Shared> shared) : mShared(std::move(shared)) {}

  void Run()
  {
    VoicePorts::Shared& s = *mShared;
    JoinPriority();
    // A 500 us poll rather than a wake from Push: SetEvent from the process
    // thread is a system call, and that thread makes none. Costs ~2000 wakes a
    // second while this instance has a port chosen.
    HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
    const int64_t spinTicks = s.ticksPerSecond / 5000;  // 200 us
    const int64_t staleTicks = s.ticksPerSecond * kStaleHeartbeatMs / 1000;

    while (!s.stop.load(std::memory_order_acquire))
    {
      if (s.portsChanged.exchange(false, std::memory_order_acq_rel)) TakePorts();
      const uint32_t tail = s.tail.load(std::memory_order_relaxed);
      if (tail != s.head.load(std::memory_order_acquire))
      {
        const Item item = s.ring[tail & (kRingSize - 1)];
        int64_t now = Qpc();
        if (item.due - now <= spinTicks)
        {
          while (now < item.due)
          {
            YieldProcessor();
            now = Qpc();
          }
          SendItem(item);
          s.tail.store(tail + 1, std::memory_order_release);
          continue;
        }
      }
      else if (mAnyHeld && Qpc() - s.heartbeat.load(std::memory_order_relaxed) > staleTicks)
      {
        ReleaseAll();
      }
      if (s.mapped.load(std::memory_order_relaxed) == 0)
      {
        Sleep(50);  // parked: no port chosen
      }
      else if (timer)
      {
        LARGE_INTEGER due;
        due.QuadPart = -5000;  // 500 us, in 100 ns units
        SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE);
        WaitForSingleObject(timer, 5);
      }
      else
      {
        Sleep(1);
      }
    }
    if (timer) CloseHandle(timer);

    // The instance is going: what's queued goes now, not on its due time, then
    // the note-offs for whatever is still held.
    if (s.portsChanged.exchange(false, std::memory_order_acq_rel)) TakePorts();
    uint32_t tail = s.tail.load(std::memory_order_relaxed);
    const uint32_t head = s.head.load(std::memory_order_acquire);
    while (tail != head)
    {
      SendItem(s.ring[tail & (kRingSize - 1)]);
      s.tail.store(++tail, std::memory_order_release);
    }
    ReleaseAll();
    for (auto& slot : mSlots) slot.port.reset();
    {
      std::lock_guard<std::mutex> lock(s.portsLock);
      for (auto& port : s.ports) port.reset();
    }
    SetEvent(s.done);
  }

private:
  // Pacing is the point of this thread, and a late wake is jitter. avrt is
  // resolved at runtime so that its absence costs only the MMCSS class.
  static void JoinPriority()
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
      // left loaded with the thread's MMCSS task: the thread's end releases it
    }
  }

  void Send(int voice, Slot& slot, DWORD message)
  {
    VoicePorts::Shared& s = *mShared;
    if (slot.port->Send(message))
      s.sent[voice].fetch_add(1, std::memory_order_relaxed);
    else
      s.sendFailures.fetch_add(1, std::memory_order_relaxed);
  }

  static DWORD Message(uint8_t status, uint8_t data1, uint8_t data2)
  {
    return static_cast<DWORD>(status) | static_cast<DWORD>(data1) << 8 | static_cast<DWORD>(data2) << 16;
  }

  // A voice's stream is per voice (EngineRunner::PortEvent): where two voices
  // share a port, a key they share is one note on it, as the host's output
  // dedupes it, and a CC for both goes once.
  void SendItem(const Item& item)
  {
    const uint8_t kind = item.status & 0xF0;
    const int channel = item.status & 0x0F;
    const int key = item.data1 & 0x7F;
    uint8_t slotsDone = 0;
    for (int v = 0; v < VoicePorts::kVoices; v++)
    {
      if (!(item.voices & (1u << v)) || mVoiceSlot[v] < 0) continue;
      Slot& slot = mSlots[mVoiceSlot[v]];
      const uint8_t bit = static_cast<uint8_t>(1u << v);
      uint8_t& holders = slot.holders[channel][key];
      if (kind == 0x90)
      {
        if (holders == 0)
        {
          Send(v, slot, Message(item.status, item.data1, item.data2));
        }
        else if (slot.onDue[channel][key] != item.due || (holders & bit))
        {
          // a held key started again: off first, so the instrument sees a new
          // note and the key's one note-off later still matches
          Send(v, slot, Message(static_cast<uint8_t>(0x80 | channel), item.data1, 0));
          Send(v, slot, Message(item.status, item.data1, item.data2));
        }
        holders = static_cast<uint8_t>(holders | bit);
        slot.onDue[channel][key] = item.due;
        mAnyHeld = true;
      }
      else if (kind == 0x80)
      {
        holders = static_cast<uint8_t>(holders & ~bit);
        if (holders == 0) Send(v, slot, Message(item.status, item.data1, item.data2));
      }
      else
      {
        const uint8_t slotBit = static_cast<uint8_t>(1u << mVoiceSlot[v]);
        if (slotsDone & slotBit) continue;
        slotsDone = static_cast<uint8_t>(slotsDone | slotBit);
        Send(v, slot, Message(item.status, item.data1, item.data2));
      }
    }
  }

  /** Note-offs for the keys of `voices` on `slot`, sent once no voice holds them. */
  void Release(Slot& slot, uint8_t voices)
  {
    VoicePorts::Shared& s = *mShared;
    if (!slot.port) return;
    for (int channel = 0; channel < 16; channel++)
    {
      for (int key = 0; key < 128; key++)
      {
        uint8_t& holders = slot.holders[channel][key];
        if (!(holders & voices)) continue;
        holders = static_cast<uint8_t>(holders & ~voices);
        if (holders != 0) continue;
        slot.port->Send(Message(static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(key), 0));
        s.notesReleased.fetch_add(1, std::memory_order_relaxed);
      }
    }
  }

  void ReleaseAll()
  {
    for (auto& slot : mSlots) Release(slot, 0x0F);
    mAnyHeld = false;
  }

  bool SlotUsed(int slot) const
  {
    for (int voice : mVoiceSlot)
      if (voice == slot) return true;
    return false;
  }

  void TakePorts()
  {
    std::array<std::shared_ptr<OpenPort>, VoicePorts::kVoices> ports;
    {
      std::lock_guard<std::mutex> lock(mShared->portsLock);
      ports = mShared->ports;
    }
    // moved off a port: its notes end there, not on the new one
    for (int v = 0; v < VoicePorts::kVoices; v++)
    {
      const int current = mVoiceSlot[v];
      if (current < 0 || mSlots[current].port == ports[v]) continue;
      Release(mSlots[current], static_cast<uint8_t>(1u << v));
      mVoiceSlot[v] = -1;
    }
    // what no voice uses is let go, which closes it if this was the last holder
    // (OpenPort: on a thread of its own)
    for (int i = 0; i < VoicePorts::kVoices; i++)
      if (mSlots[i].port && !SlotUsed(i)) mSlots[i] = Slot{};
    // a slot per voice, so a free one always exists
    for (int v = 0; v < VoicePorts::kVoices; v++)
    {
      if (!ports[v] || mVoiceSlot[v] >= 0) continue;
      int slot = -1;
      for (int i = 0; i < VoicePorts::kVoices && slot < 0; i++)
        if (mSlots[i].port == ports[v]) slot = i;
      for (int i = 0; i < VoicePorts::kVoices && slot < 0; i++)
        if (!mSlots[i].port) slot = i;
      mSlots[slot].port = ports[v];
      mVoiceSlot[v] = slot;
    }
  }

  std::shared_ptr<VoicePorts::Shared> mShared;
  std::array<Slot, VoicePorts::kVoices> mSlots;
  std::array<int, VoicePorts::kVoices> mVoiceSlot{-1, -1, -1, -1};
  bool mAnyHeld = false;
};

}  // namespace

// === Main thread ============================================================

VoicePorts::VoicePorts() : mShared(std::make_shared<Shared>()) {}

VoicePorts::~VoicePorts()
{
  if (!mStarted) return;
  mShared->stop.store(true, std::memory_order_release);
  // Bounded: a sender stuck in a driver is abandoned, not waited for (VoicePorts.h).
  WaitForSingleObject(mShared->done, kStopWaitMs);
}

void VoicePorts::Start()
{
  if (mStarted) return;
  mShared->ring = std::make_unique<Item[]>(kRingSize);
  // here, not per instance at construction: a host's scan makes instances that
  // choose no port and should cost no thread
  auto* sender = new Sender(mShared);
  mStarted = StartPinned(
    [](void* raw) {
      std::unique_ptr<Sender> owned(static_cast<Sender*>(raw));
      owned->Run();
    },
    sender);
  if (!mStarted) delete sender;
}

void VoicePorts::ChoosePort(int voice, const std::string& name)
{
  if (voice < 0 || voice >= kVoices || mNames[voice] == name) return;
  mNames[voice] = name;
  if (!name.empty()) Start();
  uint64_t wanted = 0;
  {
    std::lock_guard<std::mutex> lock(mShared->portsLock);
    wanted = ++mShared->wanted[voice];
    mShared->ports[voice] = nullptr;
    mShared->opening[voice] = !name.empty() && mStarted;
    mShared->portsChanged.store(true, std::memory_order_release);
  }
  mShared->openError[voice].store(0, std::memory_order_relaxed);
  uint8_t mapped = 0;
  for (int v = 0; v < kVoices; v++)
    if (!mNames[v].empty() && mStarted) mapped = static_cast<uint8_t>(mapped | 1u << v);
  mShared->mapped.store(mapped, std::memory_order_release);
  if (!name.empty() && mStarted) PortWorker::Get().RequestOpen(mShared, voice, name, wanted);
}

void VoicePorts::ChoosePorts(const Names& names)
{
  for (int v = 0; v < kVoices; v++) ChoosePort(v, names[v]);
}

void VoicePorts::Refresh()
{
  mListAsked = true;
  PortWorker::Get().RequestList();
}

bool VoicePorts::Service(uint64_t nowMs)
{
  if (mShared->mapped.load(std::memory_order_relaxed) != 0 && nowMs - mLastScanMs >= kRescanMs)
  {
    mLastScanMs = nowMs;
    Refresh();
  }
  // nothing asked for yet: no worker, and no WinMM in a host's scan
  if (!mListAsked) return false;
  PortWorker& worker = PortWorker::Get();
  const uint64_t generation = worker.ListGeneration();
  if (generation == mSeenList) return false;
  mSeenList = generation;
  std::vector<std::string> list = worker.List();
  const bool changed = list != mAvailable;
  mAvailable = std::move(list);
  Reconcile();
  return changed;
}

// A chosen port that left the list (or stopped taking messages) is dropped, and
// one that is on it but not open is tried again: at most once per list.
void VoicePorts::Reconcile()
{
  for (int v = 0; v < kVoices; v++)
  {
    if (mNames[v].empty()) continue;
    const bool listed = std::find(mAvailable.begin(), mAvailable.end(), mNames[v]) != mAvailable.end();
    uint64_t wanted = 0;
    bool open = false;
    {
      std::lock_guard<std::mutex> lock(mShared->portsLock);
      auto& port = mShared->ports[v];
      if (port && (!listed || port->failed.load(std::memory_order_relaxed)))
      {
        port = nullptr;
        mShared->portsChanged.store(true, std::memory_order_release);
      }
      open = port != nullptr || mShared->opening[v];
      if (!open && listed)
      {
        wanted = ++mShared->wanted[v];
        mShared->opening[v] = true;
      }
    }
    if (!open && listed) PortWorker::Get().RequestOpen(mShared, v, mNames[v], wanted);
    if (!open && !listed) mShared->openError[v].store(kNotOnComputer, std::memory_order_relaxed);
  }
}

// === Process thread =========================================================

void VoicePorts::BeginBlock(double sampleRate)
{
  Shared& s = *mShared;
  if (s.mapped.load(std::memory_order_relaxed) == 0) return;
  mBlockStart = Qpc();
  mTicksPerSample = sampleRate > 0. ? static_cast<double>(s.ticksPerSecond) / sampleRate : 0.;
  s.heartbeat.store(mBlockStart, std::memory_order_relaxed);
}

void VoicePorts::Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voices)
{
  Shared& s = *mShared;
  voices = static_cast<uint8_t>(voices & s.mapped.load(std::memory_order_acquire));
  if (voices == 0) return;
  const uint32_t head = s.head.load(std::memory_order_relaxed);
  if (head - s.tail.load(std::memory_order_acquire) >= kRingSize)
  {
    s.drops.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  // the 1 ms lead in VoicePorts.h "Pacing"
  const int64_t due = mBlockStart + s.ticksPerSecond / 1000 + static_cast<int64_t>(offset * mTicksPerSample);
  s.ring[head & (kRingSize - 1)] = {due, status, data1, data2, voices};
  s.head.store(head + 1, std::memory_order_release);
}

// === Any thread =============================================================

VoicePorts::Status VoicePorts::GetStatus() const
{
  Status status;
  Shared& s = *mShared;
  {
    std::lock_guard<std::mutex> lock(s.portsLock);
    for (int v = 0; v < kVoices; v++) status.voices[v].open = s.ports[v] != nullptr;
  }
  for (int v = 0; v < kVoices; v++)
  {
    status.voices[v].sent = s.sent[v].load(std::memory_order_relaxed);
    status.voices[v].openError = s.openError[v].load(std::memory_order_relaxed);
  }
  status.drops = s.drops.load(std::memory_order_relaxed);
  status.sendFailures = s.sendFailures.load(std::memory_order_relaxed);
  status.notesReleased = s.notesReleased.load(std::memory_order_relaxed);
  return status;
}

std::string VoicePorts::ReportLines() const
{
  const Status status = GetStatus();
  std::string out;
  for (int v = 0; v < kVoices; v++)
  {
    const VoiceStatus& voice = status.voices[v];
    out += "voicePort" + std::to_string(v + 1) + ": ";
    if (mNames[v].empty())
    {
      out += "none\n";
      continue;
    }
    out += mNames[v] + (voice.open ? ", open" : ", closed");
    out += ", events sent " + std::to_string(voice.sent);
    if (voice.openError == kNotOnComputer) out += ", not on this computer";
    else if (voice.openError != 0) out += ", midiOutOpen error " + std::to_string(voice.openError);
    out += "\n";
  }
  out += "voicePortDrops: " + std::to_string(status.drops) + "\n";
  out += "voicePortSendFailures: " + std::to_string(status.sendFailures) + "\n";
  out += "voicePortNotesReleased: " + std::to_string(status.notesReleased) + "\n";
  return out;
}

}  // namespace puncher
