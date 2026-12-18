#pragma once
// A file dragged out of the plugin editor into the host (a step's .mid onto
// a Live clip slot or a REAPER track). WebView2 can't carry a file out of
// its page (the browser app's DownloadURL drag goes nowhere), so the editor
// sends the bytes over the bridge (`dragMidi`, EditorBridge) and native
// runs the system's OLE drag with a CF_HDROP of a temp copy.
//
// Invariants:
// - Main (editor) thread only, while the mouse button is still down: the
//   page's own drag was cancelled at its start, so the button press that
//   began it carries this one (no drag when it is already up). DoDragDrop
//   is modal; it returns at the drop. Never from a WebView2 event handler,
//   where a nested message loop isn't supported: PuncherDev::OnIdle runs it.
// - Temp files outlive the drop: hosts read the file after DoDragDrop
//   returns (Live imports it later on its own thread). So folders from
//   earlier drags are removed when a new drag starts, never at drop end.

#include <cstdint>
#include <string>
#include <vector>

namespace puncher {

/**
 * Writes `bytes` to `<dragDir>\<unique>\<name>` and drags that file with
 * DROPEFFECT_COPY until it is dropped or cancelled. `dragDir` and `name` are
 * UTF-8; `name` is already checked (EditorBridge::IsDragName). Folders under
 * `dragDir` older than a minute are removed first. False when nothing was
 * dragged (a write or OLE failure); a cancelled drag is still true.
 */
bool DragFileOut(const std::string& dragDir, const std::string& name,
                 const std::vector<uint8_t>& bytes);

}  // namespace puncher
