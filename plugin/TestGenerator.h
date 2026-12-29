// Built-in MIDI test generator for the #422 host-qualification pass.
//
// One Live or REAPER pass measures L3 (notes), L4 (which CCs and channel
// messages survive), L5 (per-channel routing) and L6 (process calls while the
// transport is stopped) at once; plugin/qualification/ says what to look for.
//
// Pattern: steps of one eighth note at the host tempo (120 BPM when the host
// sends none), cycling over 8 steps. Step k plays on MIDI channel (k % 4) + 1
// and, at the step start, sends in this order:
//   CC 1, CC 11, CC 74 (defined controllers), CC 20 (undefined controller),
//   pitch bend, channel aftertouch, then a note-on.
// The note-off lands half a step later. While the transport is stopped the
// note is an octave lower, so a recording on the receiving track shows which
// notes were sent while stopped. CC and aftertouch values are k * 16 (0..112);
// pitch bend alternates between 8192 + 2048 and 8192 - 2048.
//
// Invariants (each has a test in plugin/tests/TestGeneratorTest.cpp):
// - Real-time safe: no allocation, locks or I/O; output goes to a caller-owned
//   fixed array. Header-only and free of iPlug2 so it builds in a plain test.
// - A note-off is never dropped. A step is only started when there is room
//   for all of its events plus its own note-off; otherwise it is skipped (and
//   counted), never truncated.
// - Event offsets are inside the block: 0 <= offset < nFrames.
#pragma once

#include <cstdint>

namespace puncher {

struct GenEvent
{
  int offset;      // sample offset in the current block
  uint8_t status;  // MIDI status byte, channel in the low nibble
  uint8_t data1;
  uint8_t data2;
};

class TestGenerator
{
public:
  static constexpr int kStepsPerCycle = 8;
  static constexpr int kChannels = 4;
  static constexpr int kEventsPerStep = 7;  // 4 CC + bend + aftertouch + note-on
  static constexpr uint8_t kCCs[4] = {1, 11, 74, 20};
  static constexpr uint8_t kPitches[kChannels] = {60, 64, 67, 72};
  static constexpr double kDefaultTempo = 120.;

  void Reset(double sampleRate)
  {
    mSampleRate = sampleRate > 0. ? sampleRate : 44100.;
    mSampleInStep = 0;
    mStep = 0;
  }

  /** Steps the generator through one block. Returns the number of events
   *  written to out (at most capacity). tempo <= 0 means "host sent none". */
  int Process(int nFrames, double tempo, bool playing, GenEvent* out, int capacity)
  {
    const double bpm = tempo > 0. ? tempo : kDefaultTempo;
    int64_t stepLength = static_cast<int64_t>(mSampleRate * 60. / bpm / 2.);
    if (stepLength < 2) stepLength = 2;
    const int64_t offAt = stepLength / 2;
    if (mSampleInStep >= stepLength) mSampleInStep = 0;  // tempo jumped up

    int count = 0;
    for (int s = 0; s < nFrames; s++)
    {
      if (mSounding && mSampleInStep == offAt && count < capacity)
        count = NoteOff(s, out, count);

      if (mSampleInStep == 0)
      {
        if (mSounding && count < capacity)  // tempo change skipped offAt
          count = NoteOff(s, out, count);
        if (!mSounding && capacity - count >= kEventsPerStep + 1)
          count = StartStep(s, playing, out, count);
        else
          mSkippedSteps++;
      }

      if (++mSampleInStep >= stepLength)
      {
        mSampleInStep = 0;
        mStep = (mStep + 1) % kStepsPerCycle;
      }
    }
    return count;
  }

  /** Note-off for a sounding note at offset 0, e.g. on reset or deactivate. */
  int ReleaseAll(GenEvent* out, int capacity)
  {
    if (mSounding && capacity > 0) return NoteOff(0, out, 0);
    return 0;
  }

  bool IsSounding() const { return mSounding; }
  uint64_t SkippedSteps() const { return mSkippedSteps; }

private:
  int StartStep(int offset, bool playing, GenEvent* out, int count)
  {
    const uint8_t channel = static_cast<uint8_t>(mStep % kChannels);
    const uint8_t value = static_cast<uint8_t>(mStep * 16);
    for (uint8_t cc : kCCs)
      out[count++] = {offset, static_cast<uint8_t>(0xB0 | channel), cc, value};

    const int bend = (mStep % 2 == 0) ? 8192 + 2048 : 8192 - 2048;
    out[count++] = {offset, static_cast<uint8_t>(0xE0 | channel),
                    static_cast<uint8_t>(bend & 0x7F),
                    static_cast<uint8_t>((bend >> 7) & 0x7F)};
    out[count++] = {offset, static_cast<uint8_t>(0xD0 | channel), value, 0};

    mPitch = static_cast<uint8_t>(kPitches[channel] - (playing ? 0 : 12));
    mChannel = channel;
    out[count++] = {offset, static_cast<uint8_t>(0x90 | channel), mPitch, 100};
    mSounding = true;
    return count;
  }

  int NoteOff(int offset, GenEvent* out, int count)
  {
    out[count++] = {offset, static_cast<uint8_t>(0x80 | mChannel), mPitch, 0};
    mSounding = false;
    return count;
  }

  double mSampleRate = 44100.;
  int64_t mSampleInStep = 0;
  int mStep = 0;
  bool mSounding = false;
  uint8_t mPitch = 0;
  uint8_t mChannel = 0;
  uint64_t mSkippedSteps = 0;
};

}  // namespace puncher
