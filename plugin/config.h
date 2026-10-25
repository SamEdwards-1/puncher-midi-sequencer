// iPlug2 configuration for the "Puncher (dev)" VST3 host shell (#422).
//
// Identity and bus layout are frozen decisions; plugin/README.md
// ("Identity" and "Bus layout and category") owns the reasoning. Changing an
// ID here makes Live and REAPER treat the build as a different plug-in, and
// every saved set that used the old one loses it.
#pragma once

// === Identity ===============================================================
// Display name. Spaces are fine for VST3 (iPlug2's "no spaces" note is for
// AU/AAX). The bundle file is PuncherDev.vst3 (the iplug_add_plugin name in
// CMakeLists.txt). PUNCHER_EXPERIMENT_SILENT_STEREO_OUT overrides the name
// and class ID below.
#define PLUG_NAME "Puncher (dev)"
#define PLUG_MFR "Puncher"
#define PLUG_VERSION_HEX 0x00000100
#define PLUG_VERSION_STR "0.0.1"
// Four-char codes iPlug2 needs for every format; VST3 uses the UIDs below.
#define PLUG_UNIQUE_ID 'PnDv'
#define PLUG_MFR_ID 'Pnch'
#define PLUG_URL_STR "https://github.com/SamEdwards-1/puncher-midi-sequencer"
#define PLUG_EMAIL_STR ""  // no personal address inside a distributed binary
#define PLUG_COPYRIGHT_STR "Copyright 2026 Sam Edwards"
#define PLUG_CLASS_NAME PuncherDev

#define BUNDLE_NAME "PuncherDev"
#define BUNDLE_MFR "Puncher"
#define BUNDLE_DOMAIN "net"

// VST3 class IDs: random 128-bit values allocated for #422, never derived from
// the four-char codes (iPlug2's default), so no other iPlug2 plug-in can
// collide. Dev builds use their own processor class ID; the release class ID
// is reserved in plugin/README.md and is NOT used here.
#ifndef PUNCHER_EXPERIMENT_SILENT_STEREO_OUT
  #define VST3_PROCESSOR_UID 0xCB49EE76, 0x3F1E2C60, 0x4297651F, 0x3D6ECC70
#else
  // The L1 experiment is a separate plug-in (own class ID, name and bundle,
  // PuncherDevSilentOut.vst3) so both can sit in one Live set side by side.
  #undef PLUG_NAME
  #define PLUG_NAME "Puncher (dev) EXPERIMENT silent out"
  #define VST3_PROCESSOR_UID 0x1A191CC9, 0xE827EF3A, 0x919F7611, 0xD1D03929
#endif
// Unused while iPlug2 builds a single-component VST3 (VST3_API); allocated so
// a split processor/controller build never reuses a processor ID.
#define VST3_CONTROLLER_UID 0x680A95C2, 0xB114D2F2, 0xCA2AD691, 0x9C3A86FD

// === Bus layout and category =================================================
// L1: zero audio buses by default. With PLUG_TYPE 2 (MIDI effect) the pinned
// iPlug2 silently adds a zero-channel "Dummy Output" audio bus
// (IPlugVST3_ProcessorBase.h), which #422 forbids, so the shell is declared
// an instrument (PLUG_TYPE 1) with "0-0" I/O: no audio buses at all.
// PUNCHER_EXPERIMENT_SILENT_STEREO_OUT (CMake option, OFF by default) swaps in
// one silent stereo output only so the user can compare against L1 in Live.
#ifdef PUNCHER_EXPERIMENT_SILENT_STEREO_OUT
  #define PLUG_CHANNEL_IO "0-2"
#else
  #define PLUG_CHANNEL_IO "0-0"
#endif
#define PLUG_TYPE 1
#define PLUG_LATENCY 0
#define PLUG_DOES_MIDI_IN 1
#define PLUG_DOES_MIDI_OUT 1
#define PLUG_DOES_MPE 0
#define PLUG_DOES_STATE_CHUNKS 1

// L2: Live has no VST MIDI-effect slot; "Instrument" makes it load the
// plug-in on a MIDI track as an instrument and feed it clip MIDI. Not
// "Instrument|Synth": the shell synthesises nothing. Overrides iPlug2's
// default for PLUG_TYPE 1 ("Instrument|Synth" via EFFECT_TYPE_VST3).
#define VST3_SUBCATEGORY "Instrument"

// === Editor ==================================================================
// The React editor (#426) needs room for the step grid and voice lanes; its
// phone layout takes over below ~640 px wide. Host-resizable within the
// limits below; checked at 150 % DPI in the L9 user pass.
#define PLUG_HAS_UI 1
#define PLUG_WIDTH 1024
#define PLUG_HEIGHT 720
#define PLUG_MIN_WIDTH 400
#define PLUG_MIN_HEIGHT 480
#define PLUG_MAX_WIDTH 3840
#define PLUG_MAX_HEIGHT 2160
#define PLUG_FPS 30
#define PLUG_SHARED_RESOURCES 0
#define PLUG_HOST_RESIZE 1
#define SHARED_RESOURCES_SUBPATH "PuncherDev"

// Unused by VST3; iPlug2's headers require them for every target.
#define AUV2_ENTRY PuncherDev_Entry
#define AUV2_ENTRY_STR "PuncherDev_Entry"
#define AUV2_FACTORY PuncherDev_Factory
#define AUV2_VIEW_CLASS PuncherDev_View
#define AUV2_VIEW_CLASS_STR "PuncherDev_View"
#define AAX_TYPE_IDS 'PnDv'
#define AAX_TYPE_IDS_AUDIOSUITE 'PnDA'
#define AAX_PLUG_MFR_STR "Puncher"
#define AAX_PLUG_NAME_STR "Puncher (dev)\nPNDV"
#define AAX_PLUG_CATEGORY_STR "None"
#define AAX_DOES_AUDIOSUITE 0
#define APP_NUM_CHANNELS 2
#define APP_N_VECTOR_WAIT 0
#define APP_MULT 1
#define APP_COPY_AUV3 0
#define APP_SIGNAL_VECTOR_SIZE 64
