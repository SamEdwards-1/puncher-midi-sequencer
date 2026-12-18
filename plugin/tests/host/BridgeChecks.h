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
/** What the plug-in's OnIdle would send the editor now (#428): its `input`
 *  messages (host MIDI input, stamped), then a transport snapshot. */
std::vector<std::string> ProbeDrain(Steinberg::Vst::HostApplication& host,
                                    Steinberg::Vst::IConnectionPoint& connection);
/** Writes interleaved stereo `frames` at the start of audition slot `slot`
 *  of the probe's stand-in for the shared buffer (#466); false on refusal. */
bool ProbeAuditionPcm(Steinberg::Vst::HostApplication& host, Steinberg::Vst::IConnectionPoint& connection,
                      int slot, const float* frames, size_t count);
/** The probe's status attributes (bridge, webview, EngineRunner counters); -1 if absent. */
std::map<std::string, Steinberg::int64> ProbeStatus(Steinberg::Vst::HostApplication& host,
                                                    Steinberg::Vst::IConnectionPoint& connection);

/** HostSmokeTest's host-transport checks (#427); see TransportChecks.cpp.
 *  `documents`: native-engine-patches-v1.json (the demo patch document). */
void RunTransportChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                        const char* fixture, const char* documents);
/** HostSmokeTest's own play checks (#473): Play with the host stopped, Stop,
 *  the host taking over, armed; in TransportChecks.cpp. */
void RunOwnPlayChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                      const char* fixture, const char* documents);
/** HostSmokeTest's host MIDI checks (#428): input, audition, ownership,
 *  panic; in TransportChecks.cpp, which owns the simulated host. */
void RunHostMidiChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                       const char* fixture, const char* documents);

/** HostSmokeTest's host parameter checks (#430): enumeration, automation at
 *  its sample, isolation, gestures without echo, state; ParameterChecks.cpp. */
void RunParameterChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                        const char* fixture, const char* documents);

/** HostSmokeTest's audition sound checks (#466): an audition's PCM on the
 *  stereo output sample for sample, silence around it, and every cut a
 *  fade to silence; AuditionChecks.cpp. */
void RunAuditionChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                       const char* fixture, const char* documents);

/** HostSmokeTest's voice-output checks (#464): a main and two linked voice
 *  outputs in both process orders; VoiceOutputChecks.cpp. */
void RunVoiceOutputChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                          const char* fixture, const char* documents);

/** The per-voice VST3 event outputs (VoiceBuses.h), VoiceBusChecks.cpp. */
void RunVoiceBusChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                       const char* fixture, const char* documents);

/** Voices to existing MIDI ports (#516), VoicePortChecks.cpp. */
void RunVoicePortChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                        const char* fixture, const char* documents);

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

/**
 * The stress checks (#431, BridgeChecks.cpp "Stress"): a stalled editor
 * (its WebView2 suspended, `withEditor` only) and a host bypass, against an
 * instance nothing happens to. Returns the stress instance's saved chunk for
 * RunReloadChecks; empty on failure. `documents`: native-engine-patches-v1.json.
 */
std::vector<uint8_t> RunStressChecks(VST3::Hosting::Module& module, Steinberg::Vst::HostApplication& host,
                                     const char* documents, bool withEditor);

/** Unload and reload (#431): the bundle at `bundlePath` loaded, restored
 *  from `saved`, played and released 5 times. Run after every other module
 *  handle is released, so each release really unloads the DLL. */
void RunReloadChecks(Steinberg::Vst::HostApplication& host, const char* bundlePath,
                     const std::vector<uint8_t>& saved);
