// Tests for plugin/TestGenerator.h, the #422 qualification pattern. Plain
// asserts, no framework: built and run by plugin/CMakeLists.txt through CTest
// (scripts/vst3/build.mjs runs it after every build). Each test is named for
// the failure it blocks.
#include "../TestGenerator.h"

#include <cstdio>
#include <cstdlib>
#include <vector>

using puncher::GenEvent;
using puncher::TestGenerator;

static int gFailures = 0;

#define CHECK(cond)                                                    \
  do {                                                                 \
    if (!(cond)) {                                                     \
      std::printf("  FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond);    \
      gFailures++;                                                     \
    }                                                                  \
  } while (0)

static std::vector<GenEvent> RunBlocks(TestGenerator& gen, int blocks, int blockSize,
                                       bool playing, int capacity = 256)
{
  std::vector<GenEvent> all;
  std::vector<GenEvent> buf(capacity);
  for (int b = 0; b < blocks; b++)
  {
    // odd, varying block sizes so steps straddle block boundaries
    const int n = blockSize + (b % 3) * 37;
    const int count = gen.Process(n, 120., playing, buf.data(), capacity);
    for (int i = 0; i < count; i++)
    {
      CHECK(buf[i].offset >= 0 && buf[i].offset < n);
      all.push_back(buf[i]);
    }
  }
  return all;
}

static void note_offs_balance_note_ons_across_block_boundaries()
{
  TestGenerator gen;
  gen.Reset(48000.);
  auto events = RunBlocks(gen, 4000, 129, true);  // ~14 s: 55+ steps
  int ons = 0, offs = 0, open = 0;
  for (auto& e : events)
  {
    if ((e.status & 0xF0) == 0x90) { ons++; open++; CHECK(open == 1); }
    if ((e.status & 0xF0) == 0x80) { offs++; open--; CHECK(open == 0); }
  }
  CHECK(ons > 16);
  CHECK(ons - offs == (gen.IsSounding() ? 1 : 0));
}

static void every_step_sends_cc_1_11_74_20_bend_and_aftertouch_on_channels_1_to_4()
{
  TestGenerator gen;
  gen.Reset(48000.);
  auto events = RunBlocks(gen, 200, 256, true);
  // spelled out, not read from the header, so a changed controller fails here
  const int kExpectedCCs[4] = {1, 11, 74, 20};
  bool seen[4][4] = {};
  bool bend[4] = {}, touch[4] = {};
  for (auto& e : events)
  {
    const int ch = e.status & 0x0F;
    CHECK(ch < 4);
    if ((e.status & 0xF0) == 0xB0)
      for (int i = 0; i < 4; i++)
        if (e.data1 == kExpectedCCs[i]) seen[ch][i] = true;
    if ((e.status & 0xF0) == 0xE0) bend[ch] = true;
    if ((e.status & 0xF0) == 0xD0) touch[ch] = true;
  }
  for (int ch = 0; ch < 4; ch++)
  {
    for (int i = 0; i < 4; i++) CHECK(seen[ch][i]);
    CHECK(bend[ch]);
    CHECK(touch[ch]);
  }
}

static void notes_sent_while_stopped_are_an_octave_lower()
{
  TestGenerator playingGen, stoppedGen;
  playingGen.Reset(48000.);
  stoppedGen.Reset(48000.);
  auto played = RunBlocks(playingGen, 50, 256, true);
  auto stopped = RunBlocks(stoppedGen, 50, 256, false);
  int checked = 0;
  for (size_t i = 0; i < played.size() && i < stopped.size(); i++)
  {
    if ((played[i].status & 0xF0) == 0x90)
    {
      CHECK(stopped[i].data1 + 12 == played[i].data1);
      checked++;
    }
  }
  CHECK(checked > 0);
}

static void release_all_ends_a_note_cut_off_by_a_reset()
{
  TestGenerator gen;
  gen.Reset(48000.);
  GenEvent buf[16];
  // 10 frames: the first step's note-on is out, its note-off is not yet due
  int count = gen.Process(10, 120., true, buf, 16);
  CHECK(count == TestGenerator::kEventsPerStep);
  CHECK(gen.IsSounding());
  gen.Reset(44100.);
  count = gen.ReleaseAll(buf, 16);
  CHECK(count == 1);
  CHECK((buf[0].status & 0xF0) == 0x80);
  CHECK(buf[0].data1 == TestGenerator::kPitches[0]);
  CHECK(!gen.IsSounding());
}

static void a_full_output_buffer_skips_a_step_instead_of_dropping_its_note_off()
{
  TestGenerator gen;
  gen.Reset(48000.);
  // room for fewer events than a step needs: nothing may start
  GenEvent buf[8];
  int count = gen.Process(4096, 120., true, buf, TestGenerator::kEventsPerStep);
  CHECK(count == 0);
  CHECK(gen.SkippedSteps() > 0);
  CHECK(!gen.IsSounding());
  // with room, a started note always gets its note-off
  gen.Reset(48000.);
  auto events = RunBlocks(gen, 300, 512, true, TestGenerator::kEventsPerStep + 1);
  int open = 0;
  for (auto& e : events)
  {
    if ((e.status & 0xF0) == 0x90) open++;
    if ((e.status & 0xF0) == 0x80) open--;
  }
  CHECK(open == (gen.IsSounding() ? 1 : 0));
}

int main()
{
  struct { const char* name; void (*fn)(); } tests[] = {
    {"note_offs_balance_note_ons_across_block_boundaries",
     note_offs_balance_note_ons_across_block_boundaries},
    {"every_step_sends_cc_1_11_74_20_bend_and_aftertouch_on_channels_1_to_4",
     every_step_sends_cc_1_11_74_20_bend_and_aftertouch_on_channels_1_to_4},
    {"notes_sent_while_stopped_are_an_octave_lower",
     notes_sent_while_stopped_are_an_octave_lower},
    {"release_all_ends_a_note_cut_off_by_a_reset",
     release_all_ends_a_note_cut_off_by_a_reset},
    {"a_full_output_buffer_skips_a_step_instead_of_dropping_its_note_off",
     a_full_output_buffer_skips_a_step_instead_of_dropping_its_note_off},
  };
  for (auto& t : tests)
  {
    const int before = gFailures;
    t.fn();
    std::printf("%s %s\n", gFailures == before ? "ok  " : "FAIL", t.name);
  }
  return gFailures == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
