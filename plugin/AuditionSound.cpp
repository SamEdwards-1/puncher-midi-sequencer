// Step auditions as sound (#466); AuditionSound.h has the contract.
#include "AuditionSound.h"

#include <cmath>

namespace puncher {

AuditionSound::~AuditionSound()
{
  // the process thread is stopped: everything it held is ours to free
  Service();
  delete mPending.exchange(nullptr);
  delete mPlaying.clip;
  for (Voice& fade : mFading) delete fade.clip;
  for (int i = 0; i < mOwedCount; i++) delete mOwed[i];
}

// === Control side ===========================================================

uint32_t AuditionSound::MaxFrames(double sampleRate)
{
  if (!(sampleRate > 0.) || sampleRate > kMaxAuditionRate) return 0;
  return static_cast<uint32_t>(std::ceil(kMaxAuditionSeconds * sampleRate));
}

void AuditionSound::SetSampleRate(double sampleRate)
{
  if (sampleRate == mSampleRate) return;
  mSampleRate = sampleRate;
  Cut();  // rendered at the old rate, it would play at another pitch
}

void AuditionSound::Begin(uint64_t id)
{
  Cut();
  mExpectId = id;
}

void AuditionSound::Cut()
{
  mCutThrough.store(mSerial, std::memory_order_release);
  mExpectId = 0;
  mWriting = nullptr;  // retired by the process thread once faded; Service frees it
}

AuditionSound::ChunkResult AuditionSound::Chunk(uint64_t id, uint32_t at, const float* pcm,
                                                uint32_t frames, uint32_t total, double sampleRate)
{
  if (id == 0 || id != mExpectId || sampleRate != mSampleRate) return ChunkResult::kStale;
  if (!pcm || frames == 0 || frames > kAuditionSlotFrames || total == 0 ||
      total > MaxFrames(sampleRate) || at > total || frames > total - at)
    return ChunkResult::kInvalid;
  Clip* clip = mWriting;
  if (at == 0)
  {
    if (clip) return ChunkResult::kInvalid;  // this audition's first chunk came already
    clip = new Clip;
    clip->id = id;
    clip->frames = total;
    clip->samples.assign(size_t{total} * 2, 0.f);  // reserved whole: the process thread never grows it
  }
  else if (!clip || clip->id != id || clip->frames != total ||
           at != clip->ready.load(std::memory_order_relaxed))
  {
    return ChunkResult::kInvalid;
  }
  float* to = clip->samples.data() + size_t{at} * 2;
  for (size_t i = 0; i < size_t{frames} * 2; i++)
  {
    const float s = pcm[i];
    // a NaN or an infinity must never reach the host's mix
    to[i] = std::isfinite(s) ? s : 0.f;
  }
  // after the samples: the process thread reads only below `ready`
  clip->ready.store(at + frames, std::memory_order_release);
  if (at == 0)
  {
    clip->serial = ++mSerial;
    mWriting = clip;
    // a clip still pending was never taken: it is ours to free
    delete mPending.exchange(clip, std::memory_order_acq_rel);
  }
  return ChunkResult::kOk;
}

void AuditionSound::Service()
{
  uint32_t tail = mRetiredTail.load(std::memory_order_relaxed);
  const uint32_t head = mRetiredHead.load(std::memory_order_acquire);
  for (; tail != head; tail++)
  {
    Clip*& slot = mRetired[tail % kRetired];
    // retired while its audition was still arriving (the host started, a
    // bypassed block): the rest of it has nowhere to go
    if (slot == mWriting)
    {
      mWriting = nullptr;
      mExpectId = 0;
    }
    delete slot;
    slot = nullptr;
  }
  mRetiredTail.store(tail, std::memory_order_release);
}

// === Process thread =========================================================

void AuditionSound::Retire(Clip* clip)
{
  if (!clip) return;
  const uint32_t head = mRetiredHead.load(std::memory_order_relaxed);
  if (head - mRetiredTail.load(std::memory_order_acquire) < static_cast<uint32_t>(kRetired))
  {
    mRetired[head % kRetired] = clip;
    mRetiredHead.store(head + 1, std::memory_order_release);
    return;
  }
  // Room for every clip this thread can hold: adoption stops while any is
  // owed (RenderInto), so at most the playing one and the fades end up here.
  mStats.retireDeferred.fetch_add(1, std::memory_order_relaxed);
  if (mOwedCount < kOwed) mOwed[mOwedCount++] = clip;
}

void AuditionSound::RetireOwed()
{
  int kept = 0;
  for (int i = 0; i < mOwedCount; i++)
  {
    const uint32_t head = mRetiredHead.load(std::memory_order_relaxed);
    if (head - mRetiredTail.load(std::memory_order_acquire) < static_cast<uint32_t>(kRetired))
    {
      mRetired[head % kRetired] = mOwed[i];
      mRetiredHead.store(head + 1, std::memory_order_release);
    }
    else
    {
      mOwed[kept++] = mOwed[i];
    }
  }
  mOwedCount = kept;
}

void AuditionSound::StartFade(Voice& voice, double sampleRate)
{
  // the oldest fade, if both are busy, is nearly silent: it ends here
  Voice* slot = &mFading[0];
  for (Voice& fade : mFading)
    if (!fade.clip) { slot = &fade; break; }
  if (slot->clip)
  {
    for (Voice& fade : mFading)
      if (fade.fadeLeft < slot->fadeLeft) slot = &fade;
    Retire(slot->clip);
  }
  int frames = static_cast<int>(std::lround(kFadeSeconds * sampleRate));
  frames = frames < kMinFadeFrames ? kMinFadeFrames : frames > kMaxFadeFrames ? kMaxFadeFrames : frames;
  *slot = voice;
  slot->fadeFrames = frames;
  slot->fadeLeft = frames;
  voice = Voice{};
  mStats.clipsCut.fetch_add(1, std::memory_order_relaxed);
}

template <typename Sample>
bool AuditionSound::Play(Voice& voice, Sample* left, Sample* right, int frames)
{
  Clip& clip = *voice.clip;
  const uint32_t ready = clip.ready.load(std::memory_order_acquire);
  int count = static_cast<int>(ready - voice.position);
  if (count > frames) count = frames;
  if (voice.fadeFrames > 0 && count > voice.fadeLeft) count = voice.fadeLeft;
  const float* from = clip.samples.data() + size_t{voice.position} * 2;
  for (int i = 0; i < count; i++)
  {
    float gain = 1.f;
    if (voice.fadeFrames > 0)
      gain = static_cast<float>(voice.fadeLeft - i) / static_cast<float>(voice.fadeFrames + 1);
    if (left) left[i] += static_cast<Sample>(from[2 * i] * gain);
    if (right) right[i] += static_cast<Sample>(from[2 * i + 1] * gain);
  }
  voice.position += static_cast<uint32_t>(count);
  const bool short_ = count < frames && voice.position < clip.frames;
  if (voice.fadeFrames > 0)
  {
    voice.fadeLeft -= count;
    // a cut takes no more chunks: a fade that runs out of samples is over
    return voice.fadeLeft <= 0 || voice.position >= clip.frames || short_;
  }
  // short of the block, and not at the end: the next chunk is late
  if (short_) mStats.underrunBlocks.fetch_add(1, std::memory_order_relaxed);
  return voice.position >= clip.frames;
}

template <typename Sample>
void AuditionSound::RenderInto(Sample* left, Sample* right, int frames, double sampleRate, bool cut)
{
  if (mOwedCount > 0) RetireOwed();
  const uint64_t cutThrough = mCutThrough.load(std::memory_order_acquire);
  if (mPlaying.clip && (cut || mPlaying.clip->serial <= cutThrough)) StartFade(mPlaying, sampleRate);
  // adopted only with room to retire it later (Retire's bound)
  if (mOwedCount == 0)
  {
    if (Clip* clip = mPending.exchange(nullptr, std::memory_order_acq_rel))
    {
      // read after the pending clip: a cut made before it was submitted is
      // seen too
      if (cut || clip->serial <= mCutThrough.load(std::memory_order_acquire))
      {
        mStats.clipsDropped.fetch_add(1, std::memory_order_relaxed);
        Retire(clip);
      }
      else
      {
        if (mPlaying.clip) StartFade(mPlaying, sampleRate);  // the new one replaces it
        mPlaying = Voice{};
        mPlaying.clip = clip;
        mStats.clipsStarted.fetch_add(1, std::memory_order_relaxed);
      }
    }
  }
  for (Voice& fade : mFading)
  {
    if (fade.clip && Play(fade, left, right, frames))
    {
      Retire(fade.clip);
      fade = Voice{};
    }
  }
  if (mPlaying.clip && Play(mPlaying, left, right, frames))
  {
    mStats.clipsEnded.fetch_add(1, std::memory_order_relaxed);
    Retire(mPlaying.clip);
    mPlaying = Voice{};
  }
  bool sounding = mPlaying.clip != nullptr;
  for (const Voice& fade : mFading) sounding = sounding || fade.clip != nullptr;
  mStats.sounding.store(sounding, std::memory_order_relaxed);
}

void AuditionSound::Render(float* left, float* right, int frames, double sampleRate, bool cut)
{
  RenderInto(left, right, frames, sampleRate, cut);
}

void AuditionSound::Render(double* left, double* right, int frames, double sampleRate, bool cut)
{
  RenderInto(left, right, frames, sampleRate, cut);
}

}  // namespace puncher
