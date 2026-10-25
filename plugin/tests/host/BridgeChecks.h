// The editor-bridge part of HostSmokeTest (#426); see BridgeChecks.cpp.
#pragma once

#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"

/** HostSmokeTest's check: prints ok/FAIL and counts failures. */
void Check(bool ok, const char* what);

/**
 * Runs the bridge checks against two fresh instances from `module`.
 * `fixture` is packages/core/src/wasm/fixtures/native-events-v1.json (real
 * engine messages); `editorCycles` real WebView2 editor open/close cycles,
 * 0 to skip them (no WebView2 runtime).
 */
void RunBridgeChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                     const char* fixture, int editorCycles, const char* documents = nullptr);

/**
 * The saved-state checks (#429) against fresh instances: `documents` is
 * packages/core/src/wasm/fixtures/native-engine-patches-v1.json (patches with
 * the editor's engine messages), `files` packages/core/src/file/fixtures/
 * native-files-v1.json (the browser's older files).
 */
void RunStateChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                    const char* documents, const char* files);
