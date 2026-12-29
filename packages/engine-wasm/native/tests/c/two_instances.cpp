// C++ link test of the native engine ABI (#423): links midiseq_native.lib
// through include/midiseq_engine.h, the way the VST3 shell will, and checks
// the header layout, two independent instances (interleaved and on two
// threads), ownership hand-back, and refusals. Built and run by
// scripts/test-engine-native.mjs, which passes the path of a runtimePatch
// message (from packages/core/src/wasm/fixtures/native-events-v1.json).
//
// Exit code 0 and a final "ok" line mean every check passed.
#include "midiseq_engine.h"

#include <cstddef>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <thread>
#include <vector>

// The layout the Rust side asserts too (instance.rs, native/src/lib.rs).
static_assert(sizeof(MidiseqEvent) == 40 && alignof(MidiseqEvent) == 8, "MidiseqEvent");
static_assert(offsetof(MidiseqEvent, kind) == 24, "MidiseqEvent.kind");
static_assert(offsetof(MidiseqEvent, detail) == 28, "MidiseqEvent.detail");
static_assert(offsetof(MidiseqEvent, voice_dots) == 32, "MidiseqEvent.voice_dots");
static_assert(sizeof(MidiseqEngineConfig) == 24, "MidiseqEngineConfig");
static_assert(offsetof(MidiseqEngineConfig, accent_amount) == 16, "config accent");
static_assert(sizeof(MidiseqControls) == 16, "MidiseqControls");
static_assert(offsetof(MidiseqControls, accent_amount) == 8, "controls accent");
static_assert(sizeof(MidiseqRender) == 24 && offsetof(MidiseqRender, done) == 16, "MidiseqRender");
static_assert(sizeof(MidiseqEngineStatus) == 16, "MidiseqEngineStatus");
static_assert(sizeof(MidiseqCapacity) == 16, "MidiseqCapacity");
static_assert(sizeof(MidiseqError) == 256, "MidiseqError");

static int failures = 0;
#define CHECK(cond)                                                    \
  do {                                                                 \
    if (!(cond)) {                                                     \
      std::fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); \
      ++failures;                                                      \
    }                                                                  \
  } while (0)

static std::vector<uint8_t> patch_message;

static bool same(const std::vector<MidiseqEvent>& a, const std::vector<MidiseqEvent>& b) {
  return a.size() == b.size() &&
         (a.empty() || std::memcmp(a.data(), b.data(), a.size() * sizeof(MidiseqEvent)) == 0);
}

static MidiseqEngine* create(uint32_t seed, uint32_t capacity) {
  MidiseqPatch* patch = nullptr;
  MidiseqError error{};
  CHECK(midiseq_patch_prepare(patch_message.data(), patch_message.size(), &patch, &error) ==
        MIDISEQ_OK);
  MidiseqEngineConfig config{sizeof(MidiseqEngineConfig), MIDISEQ_ABI_VERSION, seed, capacity,
                             20.0};
  MidiseqEngine* engine = nullptr;
  CHECK(midiseq_engine_create(&config, &patch, &engine) == MIDISEQ_OK);
  CHECK(patch == nullptr);  // the engine owns it now
  CHECK(midiseq_engine_start(engine, 0.0, MIDISEQ_NONE) == MIDISEQ_OK);
  return engine;
}

// Renders to `to` in calls of `budget` units into a `capacity`-slot array.
static void render(MidiseqEngine* engine, double to, uint32_t budget, uint32_t capacity,
                   std::vector<MidiseqEvent>& out, bool* done) {
  std::vector<MidiseqEvent> buffer(capacity);
  MidiseqRender r{};
  MidiseqResult result = midiseq_engine_render(engine, to, budget, buffer.data(), capacity, &r);
  CHECK(result == MIDISEQ_OK || result == MIDISEQ_PARTIAL);
  out.insert(out.end(), buffer.begin(), buffer.begin() + r.written);
  *done = result == MIDISEQ_OK;
}

static std::vector<MidiseqEvent> alone(uint32_t seed) {
  MidiseqEngine* engine = create(seed, 256);
  std::vector<MidiseqEvent> events;
  bool done = false;
  while (!done) render(engine, 4.0, 4096, 256, events, &done);
  midiseq_engine_destroy(engine);
  return events;
}

int main(int argc, char** argv) {
  CHECK(midiseq_abi_version() == MIDISEQ_ABI_VERSION);
  if (argc < 2) {
    std::fprintf(stderr, "usage: two_instances <runtimePatch message file>\n");
    return 2;
  }
  std::ifstream file(argv[1], std::ios::binary);
  patch_message.assign(std::istreambuf_iterator<char>(file), {});
  CHECK(!patch_message.empty());

  // Two instances, interleaved a few work units at a time, each render what
  // it renders alone.
  const std::vector<MidiseqEvent> ref_a = alone(1), ref_b = alone(2);
  CHECK(!ref_a.empty());
  CHECK(!same(ref_a, ref_b));
  MidiseqEngine* a = create(1, 64);
  MidiseqEngine* b = create(2, 64);
  std::vector<MidiseqEvent> ea, eb;
  bool done_a = false, done_b = false;
  while (!done_a || !done_b) {
    if (!done_a) render(a, 4.0, 2, 64, ea, &done_a);
    if (!done_b) render(b, 4.0, 3, 64, eb, &done_b);
  }
  CHECK(same(ea, ref_a));
  CHECK(same(eb, ref_b));
  std::printf("interleaved instances: %zu and %zu events\n", ea.size(), eb.size());

  // And on two threads at once.
  std::vector<MidiseqEvent> ta, tb;
  std::thread first([&] { ta = alone(1); });
  std::thread second([&] { tb = alone(2); });
  first.join();
  second.join();
  CHECK(same(ta, ref_a));
  CHECK(same(tb, ref_b));
  std::printf("threaded instances: ok\n");

  // Stop releases into the caller's array; a too-small array changes nothing.
  MidiseqCapacity cap{};
  CHECK(midiseq_engine_capacity(a, &cap) == MIDISEQ_OK);
  MidiseqEvent offs[4];
  uint32_t written = 99;
  if (cap.held_notes > 0) {
    CHECK(midiseq_engine_stop(a, 4.0, offs, cap.held_notes - 1, &written) == MIDISEQ_ERR_CAPACITY);
    CHECK(written == 0);
  }
  CHECK(midiseq_engine_stop(a, 4.0, offs, 4, &written) == MIDISEQ_OK);
  CHECK(written == cap.held_notes);
  for (uint32_t i = 0; i < written; ++i) CHECK(offs[i].kind == MIDISEQ_EVENT_NOTE_OFF);
  MidiseqEngineStatus status{};
  CHECK(midiseq_engine_status(a, &status) == MIDISEQ_OK && status.is_started == 0);

  // A restart over held notes is refused (it would leave them stuck); a
  // panic releases them first.
  CHECK(midiseq_engine_capacity(b, &cap) == MIDISEQ_OK);
  if (cap.held_notes > 0) {
    CHECK(midiseq_engine_start(b, 0.0, MIDISEQ_NONE) == MIDISEQ_ERR_STATE);
  }
  CHECK(midiseq_engine_panic(b, 4.0, offs, 4, &written) == MIDISEQ_OK);
  CHECK(written == cap.held_notes);

  // A render that cannot fit one work unit is refused.
  CHECK(midiseq_engine_start(b, 0.0, MIDISEQ_NONE) == MIDISEQ_OK);
  MidiseqRender r{};
  CHECK(midiseq_engine_render(b, 1.0, 16, offs, 1, &r) == MIDISEQ_ERR_CAPACITY);
  CHECK(r.written == 0);

  // swap_patch hands the previous patch back in the same handle.
  MidiseqPatch* patch = nullptr;
  CHECK(midiseq_patch_prepare(patch_message.data(), patch_message.size(), &patch, nullptr) ==
        MIDISEQ_OK);
  CHECK(midiseq_engine_swap_patch(a, &patch) == MIDISEQ_OK && patch != nullptr);
  midiseq_patch_destroy(patch);

  // Malformed input: an error code, no handle, a message.
  const uint8_t junk[] = "definitely not MSQB";
  MidiseqError error{};
  patch = reinterpret_cast<MidiseqPatch*>(1);
  CHECK(midiseq_patch_prepare(junk, sizeof junk, &patch, &error) == MIDISEQ_ERR_MALFORMED);
  CHECK(patch == nullptr);
  CHECK(error.message_len > 0 && error.message[error.message_len] == '\0');
  std::printf("malformed input: %s\n", error.message);
  CHECK(midiseq_engine_render(nullptr, 1.0, 1, offs, 4, &r) == MIDISEQ_ERR_NULL);

  midiseq_engine_destroy(a);
  midiseq_engine_destroy(b);
  midiseq_engine_destroy(nullptr);
  midiseq_patch_destroy(nullptr);
  midiseq_snapshot_destroy(nullptr);

  if (failures != 0) {
    std::fprintf(stderr, "%d check(s) failed\n", failures);
    return 1;
  }
  std::printf("ok\n");
  return 0;
}
