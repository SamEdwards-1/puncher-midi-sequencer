// Host transport follower (#427); the contract is in HostTransport.h.
#include "HostTransport.h"

#include <cmath>

namespace puncher {

namespace {

// Moves a segment's start past the pre-roll (beats < 0). Returns false when
// the whole segment is pre-roll.
bool TrimPreroll(TransportSegment& segment, double beatsPerSample)
{
  if (segment.beat >= 0.) return true;
  // the first sample at or after beat 0; the 1e-9 keeps an exact multiple
  // from rounding up a whole sample
  const double first = std::ceil(-segment.beat / beatsPerSample - 1e-9);
  if (first >= static_cast<double>(segment.to - segment.from)) return false;
  const int32_t skip = static_cast<int32_t>(first);
  segment.from += skip;
  segment.beat += skip * beatsPerSample;
  if (segment.beat < 0.) segment.beat = 0.;
  // the engine starts on beat 0 itself, not on this sample's overshoot past it
  segment.lead = segment.beat;
  return true;
}

// A segment's lead (TransportSegment::lead) from how far its first sample
// lies past the musical start: only a sliver under one sample is a start
// between two samples. A negative one is rounding; one a sample or more
// means the host really started later, so the engine starts where it says.
double SampleLead(double overshoot, double beatsPerSample)
{
  return overshoot > 0. && overshoot < beatsPerSample ? overshoot : 0.;
}

}  // namespace

TransportPlan HostTransport::Plan(const HostTime& time, int frames)
{
  TransportPlan plan;
  if (frames <= 0) return plan;

  const double rate =
    time.sampleRate > 0. && std::isfinite(time.sampleRate) ? time.sampleRate : mSetupRate;
  if (!time.hasContext) plan.events |= kTransportNoContext;
  const bool playing = time.hasContext && (time.state & HostTime::kPlaying) != 0;
  const bool tempoValid = time.hasContext && (time.state & HostTime::kTempoValid) != 0 &&
                          std::isfinite(time.tempo) && time.tempo > 0.;
  if (tempoValid) mTempo = time.tempo;
  else if (playing) plan.events |= kTransportTempoMissing;
  const double tempo = mTempo;
  const double bps = tempo / 60. / rate;
  const double seconds = frames / rate;
  plan.beatsPerSample = bps;
  plan.tempo = tempo;

  if (!playing)
  {
    if (mPlaying)
    {
      plan.release = true;
      plan.events |= kTransportStopped;
    }
    mPlaying = false;
    mHaveExpected = false;
    mPreviousTempo = tempo;
    mPreviousSeconds = seconds;
    return plan;
  }

  double beat;
  if ((time.state & HostTime::kProjectTimeMusicValid) != 0 && std::isfinite(time.ppq))
  {
    beat = time.ppq;
  }
  else
  {
    plan.events |= kTransportPositionDerived;
    beat = mPlaying && mHaveExpected && time.projectTimeSamples == mExpectedSamples
             ? mExpectedBeat
             : static_cast<double>(time.projectTimeSamples) * bps;
  }

  const bool cycle = (time.state & HostTime::kCycleValid) != 0 &&
                     (time.state & HostTime::kCycleActive) != 0 &&
                     std::isfinite(time.cycleStart) && std::isfinite(time.cycleEnd) &&
                     time.cycleEnd > time.cycleStart;

  bool restart = false;
  double lead = 0.;
  if (!mPlaying)
  {
    plan.events |= kTransportStarted;
    restart = true;
  }
  else if (mHaveExpected)
  {
    // A tempo change between blocks moves the host's integrated position by
    // up to |change| x the previous block's length from our constant-tempo
    // prediction; that is not a jump.
    const double tolerance = kJumpToleranceSamples * bps +
                             std::fabs(tempo - mPreviousTempo) / 60. * mPreviousSeconds;
    if (std::fabs(beat - mExpectedBeat) > tolerance)
    {
      restart = true;
      const bool toCycleStart = cycle && std::fabs(beat - time.cycleStart) <= tolerance &&
                                mExpectedBeat >= time.cycleEnd - tolerance;
      plan.events |= toCycleStart ? kTransportLoopJump : kTransportSeek;
      // a wrap on the block boundary: this block's first sample is the
      // cycle start's overshoot, as a wrap inside a block (TransportSegment::lead)
      if (toCycleStart) lead = SampleLead(beat - time.cycleStart, bps);
    }
    else if (mAllPreroll)
    {
      // a count-in crossing beat 0 on the block boundary, likewise
      lead = SampleLead(beat, bps);
    }
  }

  TransportSegment segments[2];
  int count = 1;
  segments[0] = {0, frames, beat, restart, lead};
  double endBeat = beat + frames * bps;
  if (cycle && beat < time.cycleEnd && endBeat > time.cycleEnd)
  {
    // The host wraps at the cycle end inside this block (it reports the next
    // block from the cycle start). Split at the first sample at or past the
    // end; that sample plays the cycle start plus its fractional overshoot,
    // so the next block's position continues it exactly.
    double at = std::ceil((time.cycleEnd - beat) / bps - 1e-9);
    if (at < 1.) at = 1.;
    if (at < frames)
    {
      const int32_t split = static_cast<int32_t>(at);
      segments[0].to = split;
      const double wrapped = time.cycleStart + (beat + split * bps - time.cycleEnd);
      // the engine starts on the cycle start itself (TransportSegment::lead)
      segments[1] = {split, frames, wrapped, true, SampleLead(wrapped - time.cycleStart, bps)};
      count = 2;
      plan.events |= kTransportLoopWrap;
      endBeat = wrapped + (frames - split) * bps;
    }
  }

  // Nothing before beat 0 is sequenced. A dropped segment's restart still
  // has to release notes: it moves to the next segment, or to the block.
  bool pendingRestart = false;
  for (int i = 0; i < count; i++)
  {
    TransportSegment segment = segments[i];
    segment.restart = segment.restart || pendingRestart;
    pendingRestart = false;
    if (segment.beat < 0.) plan.events |= kTransportPreroll;
    if (!TrimPreroll(segment, bps))
    {
      pendingRestart = segment.restart;
      continue;
    }
    plan.segments[plan.segmentCount++] = segment;
  }
  if (pendingRestart) plan.release = true;

  plan.startBeat = beat;
  plan.endBeat = endBeat;
  mAllPreroll = plan.segmentCount == 0;
  mPlaying = true;
  mHaveExpected = true;
  mExpectedBeat = endBeat;
  mExpectedSamples = time.projectTimeSamples + frames;
  mPreviousTempo = tempo;
  mPreviousSeconds = seconds;
  return plan;
}

MeterPlan HostMeterFollower::Follow(const HostTime& time, const TransportPlan& plan)
{
  const uint32_t num = static_cast<uint32_t>(time.timeSigNumerator);
  const uint32_t den = static_cast<uint32_t>(time.timeSigDenominator);
  const bool valid = time.hasContext && (time.state & HostTime::kTimeSigValid) != 0 &&
                     time.timeSigNumerator >= 1 && time.timeSigNumerator <= 99 &&
                     (den == 1 || den == 2 || den == 4 || den == 8 || den == 16 || den == 32);
  if (!valid)
  {
    mHave = false;
    return MeterPlan{};
  }
  double anchor = mHave ? mMeter.anchor : 0.;
  double bar = mHave ? mMeter.bar : 1.;
  if ((time.state & HostTime::kBarPositionValid) && std::isfinite(time.barPosition))
  {
    // The host gives where a bar starts, never which one it is. Playing on,
    // the bars since the last anchor are counted in the signature they were
    // in, so a change doesn't renumber the song as though it had always
    // been in the new one (16 beats of 4/4 are 4 bars, not 5.33 of 3/4).
    // After a start, seek or loop there is nothing to count from: the bar's
    // number then is as though the whole song were in this signature.
    if (mHave && plan.segmentCount > 0 && (plan.events & kEpochEvents) == 0)
      bar += std::round((time.barPosition - anchor) / (mMeter.numerator * 4. / mMeter.denominator));
    else
      bar = 1. + std::floor(time.barPosition / (num * 4. / den) + 1e-6);
    anchor = time.barPosition;
  }
  else if (mHave && (num != mMeter.numerator || den != mMeter.denominator) &&
           plan.segmentCount > 0 && (plan.events & kEpochEvents) == 0)
  {
    // the old signature's bar line at or before the block's start; the
    // 1e-6 keeps a start exactly on a bar line in that bar
    const double length = mMeter.numerator * 4. / mMeter.denominator;
    const double start = plan.segments[0].beat;
    const double bars = std::floor((start - anchor) / length + 1e-6);
    anchor += bars * length;
    bar += bars;
  }
  mHave = true;
  mMeter = MeterPlan{num, den, anchor, bar};
  return mMeter;
}

}  // namespace puncher
