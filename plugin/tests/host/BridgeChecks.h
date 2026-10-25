// The editor-bridge part of HostSmokeTest (#426); see BridgeChecks.cpp.
#pragma once

#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"

#include "pluginterfaces/vst/ivstmessage.h"

#include <map>
#include <string>
#include <vector>

/** HostSmokeTest's check: prints ok/FAIL and counts failures. */
void Check(bool ok, const char* what);

/** One envelope through the dev-build bridge probe (PuncherDev.cpp "Bridge
 *  probe"); returns the replies, one JSON text each. */
std::vector<std::string> ProbePost(Steinberg::Vst::HostApplication& host,
                                   Steinberg::Vst::IConnectionPoint& connection,
                                   const std::string& envelope);
/** The probe's status attributes (bridge, webview, EngineRunner counters); -1 if absent. */
std::map<std::string, Steinberg::int64> ProbeStatus(Steinberg::Vst::HostApplication& host,
                                                    Steinberg::Vst::IConnectionPoint& connection);

/** HostSmokeTest's host-transport checks (#427); see TransportChecks.cpp. */
void RunTransportChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                        const char* fixture);

/**
 * Runs the bridge checks against two fresh instances from `module`.
 * `fixture` is packages/core/src/wasm/fixtures/native-events-v1.json (real
 * engine messages); `editorCycles` real WebView2 editor open/close cycles,
 * 0 to skip them (no WebView2 runtime).
 */
void RunBridgeChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                     const char* fixture, int editorCycles);
