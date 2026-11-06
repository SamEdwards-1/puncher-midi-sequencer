// Reads the virtual-port experiment's ports the way another app would, through
// WinMM. VirtualPorts.h says what the experiment is and why it must not ship.
// Stamps with QueryPerformanceCounter in WinMM's callback: the same clock in every
// process, so a separate reader can be compared with the plug-in's driver.
#pragma once

#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>

#include <cstdint>
#include <mutex>
#include <string>
#include <vector>

namespace winmmcapture {

constexpr const wchar_t* kPortNames[5] = {L"Puncher All", L"Puncher Voice 1", L"Puncher Voice 2",
                                          L"Puncher Voice 3", L"Puncher Voice 4"};

struct Message
{
  int64_t qpc;
  uint8_t status, data1, data2;
};

inline int FindInput(const wchar_t* name)
{
  const UINT count = midiInGetNumDevs();
  for (UINT i = 0; i < count; i++)
  {
    MIDIINCAPSW caps{};
    if (midiInGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR && wcscmp(caps.szPname, name) == 0)
      return static_cast<int>(i);
  }
  return -1;
}

/** Whether `name` is a MIDI Out, which no port here should be: a track could
 *  send into it and nothing reads it. */
inline bool IsOutput(const wchar_t* name)
{
  const UINT count = midiOutGetNumDevs();
  for (UINT i = 0; i < count; i++)
  {
    MIDIOUTCAPSW caps{};
    if (midiOutGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR && wcscmp(caps.szPname, name) == 0)
      return true;
  }
  return false;
}

/** Polls until every name is an input (`present`) or none is; the OS device list
 *  takes a few hundred ms to catch up with the driver. */
inline bool WaitForPorts(bool present, int timeoutMs)
{
  const ULONGLONG end = GetTickCount64() + timeoutMs;
  for (;;)
  {
    int found = 0;
    for (const wchar_t* name : kPortNames) found += FindInput(name) >= 0 ? 1 : 0;
    if (found == (present ? 5 : 0)) return true;
    if (GetTickCount64() >= end) return false;
    Sleep(20);
  }
}

class Port
{
public:
  ~Port() { Close(); }

  bool Open(const wchar_t* name)
  {
    const int id = FindInput(name);
    if (id < 0) return false;
    if (midiInOpen(&mIn, static_cast<UINT>(id), reinterpret_cast<DWORD_PTR>(&Port::Callback),
                   reinterpret_cast<DWORD_PTR>(this), CALLBACK_FUNCTION) != MMSYSERR_NOERROR)
    {
      mIn = nullptr;
      return false;
    }
    midiInStart(mIn);
    return true;
  }

  void Close()
  {
    if (!mIn) return;
    midiInStop(mIn);
    midiInClose(mIn);
    mIn = nullptr;
  }

  std::vector<Message> Taken() const
  {
    std::lock_guard<std::mutex> lock(mMutex);
    return mMessages;
  }

private:
  static void CALLBACK Callback(HMIDIIN, UINT message, DWORD_PTR instance, DWORD_PTR param1, DWORD_PTR)
  {
    if (message != MIM_DATA) return;
    LARGE_INTEGER now;
    QueryPerformanceCounter(&now);
    auto* self = reinterpret_cast<Port*>(instance);
    std::lock_guard<std::mutex> lock(self->mMutex);
    self->mMessages.push_back({now.QuadPart, static_cast<uint8_t>(param1 & 0xFF),
                               static_cast<uint8_t>((param1 >> 8) & 0xFF),
                               static_cast<uint8_t>((param1 >> 16) & 0xFF)});
  }

  HMIDIIN mIn = nullptr;
  mutable std::mutex mMutex;
  std::vector<Message> mMessages;
};

}  // namespace winmmcapture
