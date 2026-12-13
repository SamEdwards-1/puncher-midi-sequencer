// IdlePump: see IdlePump.h for the contract and why it exists.
#include "IdlePump.h"

#include <windows.h>

#include <mutex>

namespace puncher {

namespace {
const wchar_t* const kClassName = L"PuncherIdlePump";
constexpr UINT_PTR kTimerId = 1;

HMODULE ThisModule()
{
  HMODULE module = nullptr;
  GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                     reinterpret_cast<LPCWSTR>(&ThisModule), &module);
  return module;
}
}  // namespace

struct IdlePump::State
{
  std::mutex mutex;            // held for a whole tick, and by Stop()
  std::function<void()> tick;  // empty once stopped
  HWND window = nullptr;
  DWORD thread = 0;

  // The window keeps its own shared_ptr to the state (GWLP_USERDATA), so the
  // state outlives the IdlePump when the window closes later, on its thread.
  static LRESULT CALLBACK Proc(HWND window, UINT message, WPARAM wParam, LPARAM lParam)
  {
    auto* held = reinterpret_cast<std::shared_ptr<State>*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    switch (message)
    {
      case WM_TIMER:
        if (held && wParam == kTimerId)
        {
          std::lock_guard<std::mutex> lock((*held)->mutex);
          if ((*held)->tick) (*held)->tick();
        }
        return 0;
      case WM_CLOSE:
        DestroyWindow(window);
        return 0;
      case WM_NCDESTROY:
        KillTimer(window, kTimerId);
        SetWindowLongPtrW(window, GWLP_USERDATA, 0);
        delete held;
        break;
      default:
        break;
    }
    return DefWindowProcW(window, message, wParam, lParam);
  }
};

bool IdlePump::Start(std::function<void()> tick, unsigned intervalMs)
{
  Stop();
  const HMODULE module = ThisModule();
  WNDCLASSEXW cls = {};
  cls.cbSize = sizeof(cls);
  cls.lpfnWndProc = State::Proc;
  cls.hInstance = module;
  cls.lpszClassName = kClassName;
  // registered once per process and never unregistered: a second instance's
  // RegisterClassExW fails with ERROR_CLASS_ALREADY_EXISTS, which is fine
  RegisterClassExW(&cls);
  const HWND window =
    CreateWindowExW(0, kClassName, L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, module, nullptr);
  if (!window) return false;
  auto state = std::make_shared<State>();
  state->tick = std::move(tick);
  state->window = window;
  state->thread = GetCurrentThreadId();
  SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(new std::shared_ptr<State>(state)));
  if (!SetTimer(window, kTimerId, intervalMs, nullptr))
  {
    DestroyWindow(window);  // frees the window's shared_ptr
    return false;
  }
  mState = std::move(state);
  return true;
}

void IdlePump::Stop()
{
  if (!mState) return;
  std::shared_ptr<State> state = std::move(mState);
  mState.reset();
  {
    // waits for a tick in flight on the window's thread, then no more run
    std::lock_guard<std::mutex> lock(state->mutex);
    state->tick = nullptr;
  }
  if (GetCurrentThreadId() == state->thread)
  {
    DestroyWindow(state->window);
    return;
  }
  // Another thread: only the window's own thread may destroy it. Its
  // procedure is in this DLL, so the DLL stays loaded for good; the window
  // goes when its thread next pumps (or with the thread).
  HMODULE pinned = nullptr;
  GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN,
                     reinterpret_cast<LPCWSTR>(&ThisModule), &pinned);
  PostMessageW(state->window, WM_CLOSE, 0, 0);
}

bool IdlePump::OnOwnThread() const
{
  return mState && mState->thread == GetCurrentThreadId();
}

}  // namespace puncher
