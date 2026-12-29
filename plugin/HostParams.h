// The plug-in's host parameters (#430): the small, frozen set of performance
// controls a DAW lists (Live's Configure list), automates and saves. The
// table below is the contract; plugin/README.md ("Host parameters") owns the
// reasoning and the precedence rules, and tests/fixtures/parameters-v1.txt
// is the frozen copy every build is checked against.
//
// Invariants:
// - A parameter ID is its index here AND its VST3 ParamID (iPlug2 numbers
//   parameters from 0 and uses the index as the ParamID). Once released, an
//   ID is never renumbered, reused or given another meaning: Live keys
//   automation lanes and Configure slots by it, and the state chunk's PARM
//   section stores values by it. New parameters only ever append.
// - Every parameter is stepped: a toggle (2 states), a list or an integer.
//   Normalized <-> plain follows iPlug2/VST3 for stepped parameters:
//   plain = min + round(normalized * (max - min)) (IPlugVST3_Parameter.h,
//   ToPlain/ToNormalized with stepCount = max - min). EngineRunner decodes
//   the host's parameter queue with the same rule on the process thread, so
//   it must stay header-only, allocation-free and lock-free.
// - IDs below kLiveParamCount (0-9) each mirror one BridgeControls field
//   (EditorBridge.h), which is what the editor shows and what CTRL saves.
//   Parameter ID i is bit i of EngineRunner's field mask (LiveControls), so a
//   host change and an editor change of the same control are the same field.
// - IDs from kLiveParamCount (#570) are patch settings: the sequencer's Pace,
//   Notes per step and Sync voices (the core's ModulationTarget "sequencer"
//   settings). The patch owns them, not the controls: a host change edits
//   native's patch on the main thread (EditorBridge::AdoptHostSettings), and
//   an editor patch edit that changes one is a gesture. They never reach
//   EngineRunner's field mask or the process thread's controls.
#pragma once

#include <cmath>
#include <cstdint>

namespace puncher {

enum HostParamId : uint32_t
{
  kParamHold = 0,
  kParamSync = 1,
  kParamFlip = 2,
  kParamTranspose = 3,
  kParamMute1 = 4,  // ..kParamMute1 + 3: Mute 1-4 (voice v = id - kParamMute1)
  kParamSolo = 8,   // 0 off, 1-4 voice 1-4
  kParamAccent = 9, // 1-64, the accent amount (velocity steps)
  kLiveParamCount = 10,  // 0..9 are the controls (LiveControls); from here, patch settings
  kParamPace = 10,       // #570: the sequencer's pace, kPaceStates order
  kParamNotes = 11,      // #570: notes per step, 1-4 (the patch's maxNotesPerStep)
  kParamSyncVoices = 12, // #570: Sync voices (the patch's syncVoices)
  kHostParamCount = 13,
};

enum class HostParamKind : uint8_t
{
  Toggle,   // Off / On
  List,     // named states
  Integer,  // a number of `label`s
};

struct HostParamInfo
{
  uint32_t id;
  const char* name;   // what Live shows; never longer than 16 characters
  HostParamKind kind;
  int minValue;
  int maxValue;
  int defaultValue;   // BridgeControls' default (the browser's)
  const char* label;  // units
};

// FROZEN for release candidates (#430). Append only; see the invariants.
inline constexpr HostParamInfo kHostParams[kHostParamCount] = {
  {kParamHold, "Hold", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamSync, "Sync", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamFlip, "Flip", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamTranspose, "Transpose", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamMute1 + 0, "Mute 1", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamMute1 + 1, "Mute 2", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamMute1 + 2, "Mute 3", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamMute1 + 3, "Mute 4", HostParamKind::Toggle, 0, 1, 0, ""},
  {kParamSolo, "Solo", HostParamKind::List, 0, 4, 0, ""},
  // 1-64: the browser's MIN/MAX_ACCENT_AMOUNT (core velocity.ts). A floor
  // of 0 would let the host automate a value the editor's settings clamp
  // to 1, so the editor would show one accent while the engine plays another.
  {kParamAccent, "Accent", HostParamKind::Integer, 1, 64, 20, "vel"},
  // #570, patch settings. Pace: kPaceStates, default 8th (createDefaultPatch)
  {kParamPace, "Pace", HostParamKind::List, 0, 23, 7, ""},
  // 1 to NOTES_PER_STEP (core types.ts), default 4 (createDefaultPatch)
  {kParamNotes, "Notes per step", HostParamKind::Integer, 1, 4, 4, ""},
  {kParamSyncVoices, "Sync voices", HostParamKind::Toggle, 0, 1, 0, ""},
};

// The Solo list's state names, plain value order.
inline constexpr const char* kSoloStates[5] = {"Off", "Voice 1", "Voice 2", "Voice 3", "Voice 4"};

/** A pace: the patch's PaceId and the name Live shows (core PACE_LABELS). */
struct PaceState
{
  const char* id;
  const char* name;
};
// The Pace list (#570), shortest first: the core's PACES_RISING
// (modulation.ts, the reverse of paces.ts PACES), so a lane goes up as a
// modulation's envelope does. Frozen with the table: hosts save plain values.
// app/src/plugin/bridgeProtocol.test.ts checks it against the core's list.
inline constexpr PaceState kPaceStates[24] = {
  {"32ndT", "32nd T"},  {"32nd", "32nd"},       {"16thT", "16th T"},    {"32ndD", "32nd D"},
  {"16th", "16th"},     {"8thT", "8th T"},      {"16thD", "16th D"},    {"8th", "8th"},
  {"4thT", "4th T"},    {"8thD", "8th D"},      {"4th", "4th"},         {"2ndT", "Half T"},
  {"4thD", "4th D"},    {"2nd", "Half"},        {"2ndD", "Half D"},     {"1bar", "1 Bar"},
  {"2bar", "2 Bars"},   {"4bar", "4 Bars"},     {"6bar", "6 Bars"},     {"8bar", "8 Bars"},
  {"10bar", "10 Bars"}, {"12bar", "12 Bars"},   {"14bar", "14 Bars"},   {"16bar", "16 Bars"},
};

/** A list parameter's state name for `plain` (Solo, Pace); "" for others. */
inline const char* ParamStateName(uint32_t id, int plain)
{
  if (id == kParamSolo && plain >= 0 && plain < 5) return kSoloStates[plain];
  if (id == kParamPace && plain >= 0 && plain < 24) return kPaceStates[plain].name;
  return "";
}

/** The plain (stepped) value for a host's normalized value; clamped, NaN -> min. */
inline int ParamPlain(uint32_t id, double normalized)
{
  const HostParamInfo& p = kHostParams[id < kHostParamCount ? id : 0];
  if (!(normalized > 0.)) return p.minValue;  // also NaN
  if (normalized >= 1.) return p.maxValue;
  return p.minValue + static_cast<int>(std::lround(normalized * (p.maxValue - p.minValue)));
}

/** The normalized value the host sees for `plain` (clamped). */
inline double ParamNormalized(uint32_t id, int plain)
{
  const HostParamInfo& p = kHostParams[id < kHostParamCount ? id : 0];
  if (plain <= p.minValue) return 0.;
  if (plain >= p.maxValue) return 1.;
  return static_cast<double>(plain - p.minValue) / (p.maxValue - p.minValue);
}

}  // namespace puncher
