// Runs on the audio thread, loaded just before spessasynth's processor. It
// wraps every processor registered after it so each one reports how much audio
// it has missed, as `{ type: MISSED_BLOCKS, seconds }` on its port.
//
// Why: spessasynth reads the audio clock once, when it is made, and from then
// on counts only the blocks it renders. When a render takes too long the
// browser skips blocks and its clock moves on, so the synth falls behind for
// good and plays every note that late. Its first block alone takes about
// 100 ms, which happens whenever the audio is already running as the synth is
// made. SoundFontSynth takes the missed time off the times it sends.
//
// Plain JS, with no imports: addModule gets this file as it is, untranspiled.
// The type is repeated in SoundFontSynth.ts; spessasynth ignores types it
// doesn't know. The count is in whole frames, so it never drifts.
const register = globalThis.registerProcessor

globalThis.registerProcessor = (name, Processor) =>
  register(
    name,
    class extends Processor {
      constructor(options) {
        // before super, as that is when spessasynth reads the clock
        const start = globalThis.currentFrame
        super(options)
        this.nextFrame = start
        this.missedFrames = 0
      }

      process(inputs, outputs, parameters) {
        const frame = globalThis.currentFrame
        if (frame > this.nextFrame) {
          this.missedFrames += frame - this.nextFrame
          this.port.postMessage({
            type: "missedBlocks",
            seconds: this.missedFrames / globalThis.sampleRate,
          })
        }
        this.nextFrame = frame + outputs[0][0].length
        return super.process(inputs, outputs, parameters)
      }
    },
  )
