# Host-side tools for the #422 shell, built against the pinned VST 3 SDK:
# Steinberg's `validator` and HostSmokeTest. Separate from plugin/CMakeLists.txt
# because iPlug2 compiles its own copy of the SDK sources into the plug-in;
# this project builds the SDK's hosting libraries instead.
# Configured by scripts/vst3/validate.mjs with -DVST3_SDK_DIR=<fetched SDK>.
cmake_minimum_required(VERSION 3.25)
project(PuncherHostTools LANGUAGES C CXX)

if(NOT DEFINED VST3_SDK_DIR)
  message(FATAL_ERROR "VST3_SDK_DIR not set; run node scripts/vst3/validate.mjs")
endif()

# Only the validator and the hosting libraries: no example plug-ins (their
# post-build step links them into the system VST3 folder) and no VSTGUI.
set(SMTG_ENABLE_VST3_PLUGIN_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VSTGUI_SUPPORT OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VST3_HOSTING_EXAMPLES ON CACHE BOOL "" FORCE)
add_subdirectory("${VST3_SDK_DIR}" vst3sdk)

add_executable(HostSmokeTest
  HostSmokeTest.cpp
  "${VST3_SDK_DIR}/public.sdk/source/common/memorystream.cpp"
  # sdk_hosting leaves the platform module loader to each host (as validator does)
  "${VST3_SDK_DIR}/public.sdk/source/vst/hosting/module_win32.cpp"
)
target_link_libraries(HostSmokeTest PRIVATE sdk_hosting)
target_include_directories(HostSmokeTest PRIVATE "${VST3_SDK_DIR}")
target_compile_features(HostSmokeTest PRIVATE cxx_std_17)
