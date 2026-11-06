// EXPERIMENT, NOT A FEATURE (branch vst3/virtual-ports-test). MUST NOT BE
// DISTRIBUTED. Can one Puncher give other Live tracks each voice separately
// through OS virtual MIDI ports ("Puncher All", "Puncher Voice 1".."4")?
//
// Why the driver is loaded at runtime: teVirtualMIDI64.dll belongs to Tobias
// Erichsen's virtualMIDI (installed by loopMIDI). The vendor's SDK is evaluation
// only and software using it needs clearance before distribution, so this code
// links nothing, ships nothing and downloads nothing: it uses the copy already
// in System32 and, when there is none, does nothing at all. PUNCHER_RELEASE_BUILD
// compiles every use out of the plug-in, so a release can't carry it.
//
// Threads (one sender thread per instance that holds the ports):
//   process thread: BeginBlock, Push. No driver call, lock, wait, or allocation:
//     QueryPerformanceCounter and a fixed single-producer single-consumer ring.
//     A full ring drops the event and counts it (a dropped note-off can hang
//     a note in the listener until the next all-notes-off).
//   sender thread: everything that touches the driver while the ports are open.
//   main thread: TryOpen, Close. Only TryOpen and the destructor create or close
//     ports, after the sender has stopped.
//
// Pacing: an event is due at its block's process() entry + offset / rate + 1 ms,
// so a block's events keep their spacing instead of all arriving at the block's
// start. The 1 ms lead is how long the sender may take to see an event at offset
// 0. FIFO: the ring is never reordered, so a late event delays those behind it.
// PUNCHER_VPORTS_IMMEDIATE=1 sends on arrival instead, for comparison.
//
// Switches, read in TryOpen: PUNCHER_VIRTUAL_PORTS=0 opens nothing (HostSmokeTest
// runs its other checks that way, so its instances don't churn the OS device
// list); PUNCHER_VPORTS_DLL names another DLL (the check for a missing driver).
#pragma once

#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include <string>
#include <thread>

namespace puncher {

class VirtualPorts
{
public:
  static constexpr int kPorts = 5;  // [0] All, [1..4] voices 1-4

  enum class Driver { NotTried, Found, Missing, Disabled };
  enum class Holder { None, ThisInstance, OtherInstance };

  struct Status
  {
    Driver driver = Driver::NotTried;
    Holder holder = Holder::None;
    bool paced = true;
    int opened = 0;
    std::array<bool, kPorts> open{};
    std::array<uint32_t, kPorts> createError{};
    std::array<uint64_t, kPorts> sent{};
    uint64_t drops = 0;
    uint64_t sendFailures = 0;
    uint64_t panics = 0;       // all-notes-off rounds the sender made itself
    uint64_t latePast1ms = 0;  // events sent over 1 ms after due
    double lateMeanMs = 0.;
    double lateWorstMs = 0.;
    double blockGapWorstMs = 0.;  // longest wait between process() calls while playing events
    bool ownerMmcss = false;      // the sender joined MMCSS "Pro Audio"
  };

  VirtualPorts();
  ~VirtualPorts();
  VirtualPorts(const VirtualPorts&) = delete;
  VirtualPorts& operator=(const VirtualPorts&) = delete;

  /** Claims the ports for this instance and opens them, unless another instance
   *  in this DLL holds them. Safe to call again: a no-op when open or when the
   *  driver is missing. Main thread. */
  void TryOpen();
  /** An all-notes-off on every port, then closes them and frees the claim. */
  void Close();
  /** The driver is missing, or switched off: TryOpen will never open anything. */
  bool WontOpen() const;
  bool IsOpen() const { return mOpen.load(std::memory_order_acquire); }

  /** Stamps this block's start. Process thread, once per process(). */
  void BeginBlock(double sampleRate);
  /** One event. `voicePorts`: bit v = voice port v + 1; All always gets it. */
  void Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voicePorts);

  Status GetStatus() const;
  /** "key: value" lines for the host report. */
  std::string ReportLines() const;

private:
  struct Item
  {
    int64_t due;  // QueryPerformanceCounter ticks
    uint8_t status, data1, data2, voicePorts;
  };
  // Holds several hundred ms of the busiest block (kMaxBlockEvents is 512),
  // never a reason to allocate on the process thread.
  static constexpr uint32_t kRingSize = 8192;
  static_assert((kRingSize & (kRingSize - 1)) == 0, "the ring masks its indices");

  void SenderLoop();
  void SendItem(const Item& item);
  void SendAllNotesOff();

  using CreateFn = void*(__stdcall*)(const wchar_t*, void*, uintptr_t, unsigned long, unsigned long);
  using SendFn = int(__stdcall*)(void*, unsigned char*, unsigned long);
  using CloseFn = void(__stdcall*)(void*);

  // set by TryOpen before the sender starts, cleared by Close after it stops
  void* mDll = nullptr;
  CreateFn mCreate = nullptr;
  SendFn mSend = nullptr;
  CloseFn mClose = nullptr;
  std::array<void*, kPorts> mHandles{};
  std::thread mSender;
  bool mClaimed = false;

  std::unique_ptr<Item[]> mRing;  // made in the first TryOpen, freed only by the destructor
  std::atomic<uint32_t> mHead{0};  // written by the process thread
  std::atomic<uint32_t> mTail{0};  // written by the sender thread
  std::atomic<bool> mOpen{false};
  std::atomic<bool> mStop{false};

  // process thread
  int64_t mBlockStart = 0;
  double mTicksPerSample = 0.;
  int64_t mLead = 0;
  int64_t mLastBlock = 0;
  std::atomic<int64_t> mHeartbeat{0};
  std::atomic<int64_t> mBlockGapWorst{0};

  // sender thread
  int mHeld = 0;  // note-ons sent less note-offs: the listeners' sounding notes

  int64_t mTicksPerSecond = 0;
  std::atomic<bool> mPaced{true};
  std::atomic<Driver> mDriver{Driver::NotTried};
  std::atomic<Holder> mHolder{Holder::None};
  std::atomic<int> mOpened{0};
  std::array<std::atomic<uint32_t>, kPorts> mCreateError{};
  std::array<std::atomic<bool>, kPorts> mPortOpen{};
  std::array<std::atomic<uint64_t>, kPorts> mSent{};
  std::atomic<uint64_t> mDrops{0};
  std::atomic<uint64_t> mSendFailures{0};
  std::atomic<uint64_t> mPanics{0};
  std::atomic<uint64_t> mLatePast1ms{0};
  std::atomic<int64_t> mLateSum{0};
  std::atomic<uint64_t> mLateCount{0};
  std::atomic<int64_t> mLateWorst{0};
  std::atomic<bool> mMmcss{false};
};

}  // namespace puncher
