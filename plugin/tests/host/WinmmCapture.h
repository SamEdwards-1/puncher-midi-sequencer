// Reads a MIDI port the way another app would, through WinMM, for the voice
// port checks (#516, VoicePortChecks.cpp). Test code only.
#pragma once

#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>

#include <cstdint>
#include <mutex>
#include <string>
#include <vector>

namespace winmmcapture {

struct Message
{
  uint8_t status, data1, data2;
};

inline std::wstring Wide(const std::string& utf8)
{
  const int size = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, nullptr, 0);
  std::wstring out(size > 0 ? size - 1 : 0, L'\0');
  if (size > 1) MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), -1, out.data(), size);
  return out;
}

inline int FindInput(const std::wstring& name)
{
  const UINT count = midiInGetNumDevs();
  for (UINT i = 0; i < count; i++)
  {
    MIDIINCAPSW caps{};
    if (midiInGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR && name == caps.szPname)
      return static_cast<int>(i);
  }
  return -1;
}

inline bool IsOutput(const std::wstring& name)
{
  const UINT count = midiOutGetNumDevs();
  for (UINT i = 0; i < count; i++)
  {
    MIDIOUTCAPSW caps{};
    if (midiOutGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR && name == caps.szPname)
      return true;
  }
  return false;
}

class Port
{
public:
  ~Port() { Close(); }

  bool Open(const std::wstring& name)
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

  void Clear()
  {
    std::lock_guard<std::mutex> lock(mMutex);
    mMessages.clear();
  }

private:
  static void CALLBACK Callback(HMIDIIN, UINT message, DWORD_PTR instance, DWORD_PTR param1, DWORD_PTR)
  {
    if (message != MIM_DATA) return;
    auto* self = reinterpret_cast<Port*>(instance);
    std::lock_guard<std::mutex> lock(self->mMutex);
    self->mMessages.push_back({static_cast<uint8_t>(param1 & 0xFF), static_cast<uint8_t>((param1 >> 8) & 0xFF),
                               static_cast<uint8_t>((param1 >> 16) & 0xFF)});
  }

  HMIDIIN mIn = nullptr;
  mutable std::mutex mMutex;
  std::vector<Message> mMessages;
};

}  // namespace winmmcapture
