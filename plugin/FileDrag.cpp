#include "FileDrag.h"

#include <windows.h>
#include <ole2.h>
#include <shellapi.h>
#include <shlobj.h>

#include <atomic>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <system_error>

namespace puncher {

namespace {

namespace fs = std::filesystem;

std::wstring Wide(const std::string& utf8)
{
  const int size = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
  std::wstring out(size > 0 ? size : 0, L'\0');
  if (size > 0)
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), out.data(), size);
  return out;
}

// Earlier drags' folders: kept a minute, which is far longer than any host
// takes to read a dropped file, then removed the next time a drag starts.
void RemoveOldDrags(const fs::path& dir)
{
  std::error_code ec;
  const auto cutoff = fs::file_time_type::clock::now() - std::chrono::minutes(1);
  for (fs::directory_iterator it(dir, ec), end; !ec && it != end; it.increment(ec))
  {
    std::error_code e;
    if (it->is_directory(e) && it->last_write_time(e) < cutoff) fs::remove_all(it->path(), e);
  }
}

// A CF_HDROP of one file: a DROPFILES header, then the wide path, then the
// list's terminating empty string (two NULs in all).
HGLOBAL HDrop(const std::wstring& path)
{
  const size_t bytes = sizeof(DROPFILES) + (path.size() + 2) * sizeof(wchar_t);
  HGLOBAL global = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, bytes);
  if (!global) return nullptr;
  auto* drop = static_cast<DROPFILES*>(GlobalLock(global));
  drop->pFiles = sizeof(DROPFILES);
  drop->fWide = TRUE;
  memcpy(reinterpret_cast<char*>(drop) + sizeof(DROPFILES), path.c_str(), path.size() * sizeof(wchar_t));
  GlobalUnlock(global);
  return global;
}

// The data object: CF_HDROP only, which is what Live, REAPER and Explorer
// read for dropped files. Everything else is refused.
class DropData final : public IDataObject
{
public:
  explicit DropData(HGLOBAL hdrop) : mHDrop(hdrop) {}
  ~DropData() { GlobalFree(mHDrop); }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** out) override
  {
    if (!out) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_IDataObject)
    {
      *out = static_cast<IDataObject*>(this);
      AddRef();
      return S_OK;
    }
    *out = nullptr;
    return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return ++mRefs; }
  ULONG STDMETHODCALLTYPE Release() override
  {
    const ULONG refs = --mRefs;
    if (refs == 0) delete this;
    return refs;
  }

  HRESULT STDMETHODCALLTYPE GetData(FORMATETC* format, STGMEDIUM* medium) override
  {
    if (!format || !medium) return E_INVALIDARG;
    const HRESULT ok = QueryGetData(format);
    if (ok != S_OK) return ok;
    // a copy each time: the receiver owns and frees what it is given
    const SIZE_T size = GlobalSize(mHDrop);
    HGLOBAL copy = GlobalAlloc(GMEM_MOVEABLE, size);
    if (!copy) return E_OUTOFMEMORY;
    memcpy(GlobalLock(copy), GlobalLock(mHDrop), size);
    GlobalUnlock(mHDrop);
    GlobalUnlock(copy);
    medium->tymed = TYMED_HGLOBAL;
    medium->hGlobal = copy;
    medium->pUnkForRelease = nullptr;
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE GetDataHere(FORMATETC*, STGMEDIUM*) override { return E_NOTIMPL; }
  HRESULT STDMETHODCALLTYPE QueryGetData(FORMATETC* format) override
  {
    if (!format) return E_INVALIDARG;
    if (format->cfFormat != CF_HDROP) return DV_E_FORMATETC;
    if (!(format->tymed & TYMED_HGLOBAL)) return DV_E_TYMED;
    if (format->dwAspect != DVASPECT_CONTENT) return DV_E_DVASPECT;
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE GetCanonicalFormatEtc(FORMATETC*, FORMATETC* out) override
  {
    if (out) out->ptd = nullptr;
    return DATA_S_SAMEFORMATETC;
  }
  HRESULT STDMETHODCALLTYPE SetData(FORMATETC*, STGMEDIUM*, BOOL) override { return E_NOTIMPL; }
  HRESULT STDMETHODCALLTYPE EnumFormatEtc(DWORD direction, IEnumFORMATETC** out) override
  {
    if (direction != DATADIR_GET) return E_NOTIMPL;
    FORMATETC format = {CF_HDROP, nullptr, DVASPECT_CONTENT, -1, TYMED_HGLOBAL};
    return SHCreateStdEnumFmtEtc(1, &format, out);
  }
  HRESULT STDMETHODCALLTYPE DAdvise(FORMATETC*, DWORD, IAdviseSink*, DWORD*) override
  {
    return OLE_E_ADVISENOTSUPPORTED;
  }
  HRESULT STDMETHODCALLTYPE DUnadvise(DWORD) override { return OLE_E_ADVISENOTSUPPORTED; }
  HRESULT STDMETHODCALLTYPE EnumDAdvise(IEnumSTATDATA**) override { return OLE_E_ADVISENOTSUPPORTED; }

private:
  std::atomic<ULONG> mRefs{1};
  HGLOBAL mHDrop;
};

// Drops on the left button's release, cancels on Escape.
class DropSource final : public IDropSource
{
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** out) override
  {
    if (!out) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_IDropSource)
    {
      *out = static_cast<IDropSource*>(this);
      AddRef();
      return S_OK;
    }
    *out = nullptr;
    return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return ++mRefs; }
  ULONG STDMETHODCALLTYPE Release() override
  {
    const ULONG refs = --mRefs;
    if (refs == 0) delete this;
    return refs;
  }
  HRESULT STDMETHODCALLTYPE QueryContinueDrag(BOOL escape, DWORD keys) override
  {
    if (escape) return DRAGDROP_S_CANCEL;
    if (!(keys & MK_LBUTTON)) return DRAGDROP_S_DROP;
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE GiveFeedback(DWORD) override { return DRAGDROP_S_USEDEFAULTCURSORS; }

private:
  std::atomic<ULONG> mRefs{1};
};

}  // namespace

bool DragFileOut(const std::string& dragDir, const std::string& name,
                 const std::vector<uint8_t>& bytes)
{
  // The button that began the page's drag must still be down. Released
  // already (a quick flick), DoDragDrop would drop at once on whatever is
  // under the cursor, say an Explorer window that then copies the file.
  const int button = GetSystemMetrics(SM_SWAPBUTTON) ? VK_RBUTTON : VK_LBUTTON;
  if (!(GetAsyncKeyState(button) & 0x8000)) return false;
  const fs::path dir(Wide(dragDir));
  RemoveOldDrags(dir);
  // a folder per drag, so the file keeps the step's own name ("Bassline
  // step 2.mid" becomes the clip's name) and a second drag of it doesn't
  // overwrite a file a host may still be reading
  std::error_code ec;
  const fs::path folder = dir / std::to_wstring(GetTickCount64());
  fs::create_directories(folder, ec);
  if (ec) return false;
  const fs::path file = folder / Wide(name);
  {
    std::ofstream out(file, std::ios::binary | std::ios::trunc);
    out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
    if (!out) return false;
  }
  HGLOBAL hdrop = HDrop(file.wstring());
  if (!hdrop) return false;

  // the host's UI thread is normally initialised for OLE already (S_FALSE);
  // a thread in the multithreaded apartment can't drag at all
  const HRESULT init = OleInitialize(nullptr);
  if (FAILED(init))
  {
    GlobalFree(hdrop);
    return false;
  }
  auto* data = new DropData(hdrop);
  auto* source = new DropSource();
  DWORD effect = DROPEFFECT_NONE;
  const HRESULT result = DoDragDrop(data, source, DROPEFFECT_COPY, &effect);
  source->Release();
  data->Release();
  OleUninitialize();
  return result == DRAGDROP_S_DROP || result == DRAGDROP_S_CANCEL;
}

}  // namespace puncher
