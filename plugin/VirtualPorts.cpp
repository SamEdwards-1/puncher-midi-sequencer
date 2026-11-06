// EXPERIMENT, MUST NOT BE DISTRIBUTED: see VirtualPorts.h for why, for the
// threads and for the pacing.
#include "VirtualPorts.h"

#define NOMINMAX
#include <windows.h>

#include <algorithm>
#include <cstdio>

namespace puncher {

namespace {

constexpr const wchar_t* kPortNames[VirtualPorts::kPorts] = {
  L"Puncher All", L"Puncher Voice 1", L"Puncher Voice 2", L"Puncher Voice 3", L"Puncher Voice 4"};
constexpr const char* kPortLabels[VirtualPorts::kPorts] = {
  "Puncher All", "Puncher Voice 1", "Puncher Voice 2", "Puncher Voice 3", "Puncher Voice 4"};

// From the SDK's teVirtualMIDI.h, confirmed on driver 1.3.0.43 with a WinMM
// probe: 8 (TE_VM_FLAGS_INSTANTIATE_TX_ONLY) is the one that gives other apps
// only a MIDI In to read from. 4 gives a MIDI Out; 12 gives both, and a MIDI Out
// here would invite a track to send into a port nothing reads.
constexpr unsigned long kFlagsTxOnly = 8;
constexpr unsigned long kMaxSysex = 65535;  // the SDK's default; nothing here sends sysex

// One claim per loaded plug-in DLL, the first main instance's: the driver refuses
// a second port of the same name anyway (error 1379).
std::atomic<bool> gClaimed{false};

constexpr int64_t kStaleHeartbeatMs = 250;  // as PuncherDev's process-gap rule (#466)

int64_t Qpc()
{
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return t.QuadPart;
}

bool EnvIs(const char* name, char value)
{
  char text[8] = {};
  return GetEnvironmentVariableA(name, text, sizeof(text)) > 0 && text[0] == value;
}

}  // namespace

VirtualPorts::VirtualPorts()
{
  LARGE_INTEGER f;
  QueryPerformanceFrequency(&f);
  mTicksPerSecond = f.QuadPart;
  mLead = mTicksPerSecond / 1000;  // the 1 ms in VirtualPorts.h "Pacing"
}

VirtualPorts::~VirtualPorts() { Close(); }

bool VirtualPorts::WontOpen() const
{
  const Driver driver = mDriver.load(std::memory_order_acquire);
  return driver == Driver::Missing || driver == Driver::Disabled;
}

void VirtualPorts::TryOpen()
{
  if (mOpen.load(std::memory_order_acquire) || WontOpen()) return;
  if (EnvIs("PUNCHER_VIRTUAL_PORTS", '0'))
  {
    mDriver.store(Driver::Disabled, std::memory_order_release);
    return;
  }
  if (gClaimed.exchange(true))
  {
    mHolder.store(Holder::OtherInstance, std::memory_order_release);
    return;
  }
  mClaimed = true;
  mHolder.store(Holder::None, std::memory_order_release);

  if (!mDll)
  {
    wchar_t name[MAX_PATH] = L"teVirtualMIDI64.dll";
    wchar_t override[MAX_PATH] = {};
    if (GetEnvironmentVariableW(L"PUNCHER_VPORTS_DLL", override, MAX_PATH) > 0) wcscpy_s(name, override);
    // System32 only: never a DLL planted beside the host's exe or in its folder
    HMODULE dll = LoadLibraryExW(name, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    mCreate = dll ? reinterpret_cast<CreateFn>(GetProcAddress(dll, "virtualMIDICreatePortEx2")) : nullptr;
    mSend = dll ? reinterpret_cast<SendFn>(GetProcAddress(dll, "virtualMIDISendData")) : nullptr;
    mClose = dll ? reinterpret_cast<CloseFn>(GetProcAddress(dll, "virtualMIDIClosePort")) : nullptr;
    if (!mCreate || !mSend || !mClose)
    {
      if (dll) FreeLibrary(dll);
      mDriver.store(Driver::Missing, std::memory_order_release);
      gClaimed.store(false);
      mClaimed = false;
      return;
    }
    mDll = dll;
  }
  mDriver.store(Driver::Found, std::memory_order_release);

  int opened = 0;
  for (int p = 0; p < kPorts; p++)
  {
    SetLastError(0);
    mHandles[p] = mCreate(kPortNames[p], nullptr, 0, kMaxSysex, kFlagsTxOnly);
    mCreateError[p].store(mHandles[p] ? 0 : GetLastError(), std::memory_order_relaxed);
    mPortOpen[p].store(mHandles[p] != nullptr, std::memory_order_relaxed);
    opened += mHandles[p] ? 1 : 0;
  }
  mOpened.store(opened, std::memory_order_relaxed);
  if (opened == 0)
  {
    // e.g. another process holds the names; the caller's next TryOpen retries
    gClaimed.store(false);
    mClaimed = false;
    return;
  }

  if (!mRing) mRing = std::make_unique<Item[]>(kRingSize);
  mPaced.store(!EnvIs("PUNCHER_VPORTS_IMMEDIATE", '1'), std::memory_order_relaxed);
  mStop.store(false, std::memory_order_relaxed);
  mTail.store(mHead.load(std::memory_order_acquire), std::memory_order_release);
  mHeld = 0;
  mSender = std::thread([this] { SenderLoop(); });
  mHolder.store(Holder::ThisInstance, std::memory_order_release);
  mOpen.store(true, std::memory_order_release);
}

void VirtualPorts::Close()
{
  mOpen.store(false, std::memory_order_release);
  if (mSender.joinable())
  {
    mStop.store(true, std::memory_order_release);
    mSender.join();
    SendAllNotesOff();  // no listener keeps a note its port can no longer end
  }
  for (int p = 0; p < kPorts; p++)
  {
    if (mHandles[p]) mClose(mHandles[p]);
    mHandles[p] = nullptr;
    mPortOpen[p].store(false, std::memory_order_relaxed);
  }
  mOpened.store(0, std::memory_order_relaxed);
  if (mDll)
  {
    FreeLibrary(static_cast<HMODULE>(mDll));
    mDll = nullptr;
  }
  if (mClaimed)
  {
    gClaimed.store(false);
    mClaimed = false;
  }
  mHolder.store(Holder::None, std::memory_order_release);
}

// === Process thread ==========================================================

void VirtualPorts::BeginBlock(double sampleRate)
{
  mBlockStart = Qpc();
  mTicksPerSample = sampleRate > 0. ? static_cast<double>(mTicksPerSecond) / sampleRate : 0.;
  if (mLastBlock != 0 && mBlockStart - mLastBlock > mBlockGapWorst.load(std::memory_order_relaxed))
    mBlockGapWorst.store(mBlockStart - mLastBlock, std::memory_order_relaxed);
  mLastBlock = mBlockStart;
  mHeartbeat.store(mBlockStart, std::memory_order_relaxed);
}

void VirtualPorts::Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voicePorts)
{
  if (!mOpen.load(std::memory_order_acquire)) return;
  const uint32_t head = mHead.load(std::memory_order_relaxed);
  if (head - mTail.load(std::memory_order_acquire) >= kRingSize)
  {
    mDrops.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  const int64_t due = mBlockStart + mLead + static_cast<int64_t>(offset * mTicksPerSample);
  mRing[head & (kRingSize - 1)] = {due, status, data1, data2, voicePorts};
  mHead.store(head + 1, std::memory_order_release);
}

// === Sender thread ===========================================================

void VirtualPorts::SendItem(const Item& item)
{
  unsigned char bytes[3] = {item.status, item.data1, item.data2};
  const uint8_t kind = item.status & 0xF0;
  const unsigned long length = kind == 0xC0 || kind == 0xD0 ? 2 : 3;
  for (int p = 1; p < kPorts; p++)
  {
    if (!(item.voicePorts & (1u << (p - 1))) || !mHandles[p]) continue;
    if (mSend(mHandles[p], bytes, length)) mSent[p].fetch_add(1, std::memory_order_relaxed);
    else mSendFailures.fetch_add(1, std::memory_order_relaxed);
  }
  if (mHandles[0])
  {
    if (mSend(mHandles[0], bytes, length)) mSent[0].fetch_add(1, std::memory_order_relaxed);
    else mSendFailures.fetch_add(1, std::memory_order_relaxed);
  }
  if (kind == 0x90 && item.data2 > 0) mHeld++;
  else if ((kind == 0x80 || kind == 0x90) && mHeld > 0) mHeld--;
}

// Not counted in `sent`: these are the port's own, not the sequencer's.
void VirtualPorts::SendAllNotesOff()
{
  if (mHeld <= 0) return;
  for (int p = 0; p < kPorts; p++)
  {
    if (!mHandles[p]) continue;
    for (unsigned char channel = 0; channel < 16; channel++)
    {
      unsigned char bytes[3] = {static_cast<unsigned char>(0xB0 | channel), 123, 0};
      mSend(mHandles[p], bytes, 3);
    }
  }
  mHeld = 0;
  mPanics.fetch_add(1, std::memory_order_relaxed);
}

void VirtualPorts::SenderLoop()
{
  // Priority and MMCSS: pacing is the point of this thread, and a late wake is
  // jitter. avrt is resolved at runtime only so that the plug-in's link line
  // stays as it was for this experiment.
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
  if (HMODULE avrt = LoadLibraryExW(L"avrt.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32))
  {
    using SetMm = HANDLE(WINAPI*)(LPCWSTR, LPDWORD);
    if (auto set = reinterpret_cast<SetMm>(GetProcAddress(avrt, "AvSetMmThreadCharacteristicsW")))
    {
      DWORD index = 0;
      mMmcss.store(set(L"Pro Audio", &index) != nullptr, std::memory_order_relaxed);
    }
    // left loaded with the thread's MMCSS task: the process ends it
  }
  // A 500 us poll rather than a wake from Push: SetEvent from the process thread
  // is a system call, and the brief wants none on that thread. Costs ~2000 wakes
  // a second while the ports are open.
  HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
  const int64_t spinTicks = mTicksPerSecond / 5000;  // 200 us
  const int64_t staleTicks = mTicksPerSecond * kStaleHeartbeatMs / 1000;
  const bool paced = mPaced.load(std::memory_order_relaxed);

  while (!mStop.load(std::memory_order_acquire))
  {
    const uint32_t tail = mTail.load(std::memory_order_relaxed);
    if (tail != mHead.load(std::memory_order_acquire))
    {
      const Item item = mRing[tail & (kRingSize - 1)];
      int64_t now = Qpc();
      if (!paced || item.due - now <= spinTicks)
      {
        while (paced && now < item.due)
        {
          YieldProcessor();
          now = Qpc();
        }
        SendItem(item);
        mTail.store(tail + 1, std::memory_order_release);
        const int64_t late = Qpc() - item.due;
        mLateSum.fetch_add(late, std::memory_order_relaxed);
        mLateCount.fetch_add(1, std::memory_order_relaxed);
        if (late > mLateWorst.load(std::memory_order_relaxed)) mLateWorst.store(late, std::memory_order_relaxed);
        if (late > mTicksPerSecond / 1000) mLatePast1ms.fetch_add(1, std::memory_order_relaxed);
        continue;
      }
    }
    else if (mHeld > 0 && Qpc() - mHeartbeat.load(std::memory_order_relaxed) > staleTicks)
    {
      // The host stopped calling process() (Live's device off, a track off) with
      // notes sounding. VST3 output would be cleaned up by the host; nothing
      // does that for an OS port, so the listener would hang them.
      SendAllNotesOff();
    }
    if (timer)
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
}

// === Any thread ==============================================================

VirtualPorts::Status VirtualPorts::GetStatus() const
{
  Status s;
  s.driver = mDriver.load(std::memory_order_acquire);
  s.holder = mHolder.load(std::memory_order_acquire);
  s.paced = mPaced.load(std::memory_order_relaxed);
  s.opened = mOpened.load(std::memory_order_relaxed);
  for (int p = 0; p < kPorts; p++)
  {
    s.open[p] = mPortOpen[p].load(std::memory_order_relaxed);
    s.createError[p] = mCreateError[p].load(std::memory_order_relaxed);
    s.sent[p] = mSent[p].load(std::memory_order_relaxed);
  }
  s.drops = mDrops.load(std::memory_order_relaxed);
  s.sendFailures = mSendFailures.load(std::memory_order_relaxed);
  s.panics = mPanics.load(std::memory_order_relaxed);
  s.latePast1ms = mLatePast1ms.load(std::memory_order_relaxed);
  const double msPerTick = 1000. / static_cast<double>(mTicksPerSecond);
  const uint64_t lateCount = mLateCount.load(std::memory_order_relaxed);
  if (lateCount > 0)
    s.lateMeanMs = static_cast<double>(mLateSum.load(std::memory_order_relaxed)) / static_cast<double>(lateCount) * msPerTick;
  s.lateWorstMs = static_cast<double>(mLateWorst.load(std::memory_order_relaxed)) * msPerTick;
  s.blockGapWorstMs = static_cast<double>(mBlockGapWorst.load(std::memory_order_relaxed)) * msPerTick;
  s.ownerMmcss = mMmcss.load(std::memory_order_relaxed);
  return s;
}

std::string VirtualPorts::ReportLines() const
{
  const Status s = GetStatus();
  const char* driver = "not tried yet";
  switch (s.driver)
  {
    case Driver::Found: driver = "yes"; break;
    case Driver::Missing: driver = "no (teVirtualMIDI64.dll not in System32: this instance behaves as without ports)"; break;
    case Driver::Disabled: driver = "not looked for (PUNCHER_VIRTUAL_PORTS=0)"; break;
    case Driver::NotTried: break;
  }
  const char* holder = s.holder == Holder::ThisInstance    ? "this instance"
                       : s.holder == Holder::OtherInstance ? "another instance (this one opens none)"
                                                           : "none";
  std::string out = "virtualPortsExperiment: yes (must not be distributed)\n";
  out += std::string("virtualPortsDriverFound: ") + driver + "\n";
  out += std::string("virtualPortsHeldBy: ") + holder + "\n";
  out += "virtualPortsOpened: " + std::to_string(s.opened) + "\n";
  out += std::string("virtualPortsPacing: ") + (s.paced ? "paced (block start + offset + 1 ms)" : "immediate") + "\n";
  for (int p = 0; p < kPorts; p++)
  {
    out += std::string("virtualPort ") + kPortLabels[p] + ": " + (s.open[p] ? "open" : "closed") +
           ", events sent " + std::to_string(s.sent[p]);
    if (s.createError[p]) out += ", create failed with error " + std::to_string(s.createError[p]);
    out += "\n";
  }
  char timing[256];
  snprintf(timing, sizeof(timing),
           "virtualPortsDrops: %llu\nvirtualPortsSendFailures: %llu\nvirtualPortsPanics: %llu\n"
           "virtualPortsLateMeanMs: %.3f\nvirtualPortsLateWorstMs: %.3f\nvirtualPortsLatePast1ms: %llu\n"
           "virtualPortsBlockGapWorstMs: %.3f\nvirtualPortsSenderMmcss: %s\n",
           static_cast<unsigned long long>(s.drops), static_cast<unsigned long long>(s.sendFailures),
           static_cast<unsigned long long>(s.panics), s.lateMeanMs, s.lateWorstMs,
           static_cast<unsigned long long>(s.latePast1ms), s.blockGapWorstMs, s.ownerMmcss ? "yes" : "no");
  out += timing;
  return out;
}

}  // namespace puncher
