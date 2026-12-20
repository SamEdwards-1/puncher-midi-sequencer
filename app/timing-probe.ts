import { SoundFontSynth } from "./src/services/SoundFontSynth"
import { SoundFontStore } from "./src/stores/SoundFontStore"
import { WorkletSynthesizer } from "spessasynth_lib"

const results = document.querySelector("#results")!
const log = (value: unknown) => { results.textContent += `\n${JSON.stringify(value)}` }
let context: AudioContext
let sound: SoundFontSynth
let probe: AudioWorkletNode
let start = 0
let underlying: WorkletSynthesizer
const source = `class Probe extends AudioWorkletProcessor {
  armed = false;
  constructor() { super(); this.port.onmessage = () => { this.armed = true; }; }
  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    if (this.armed && input) {
      const i = input.findIndex(x => Math.abs(x) > 0.001);
      if (i >= 0) { this.armed = false; this.port.postMessage({ onset: currentTime + i/sampleRate }); }
    }
    return true;
  }
}; registerProcessor('timing-probe', Probe);`
async function setup(running: boolean, connectionDelay = 0) {
  if (context) await context.close()
  results.textContent = `Loading (${running ? 'running' : 'suspended'})`
  context = new AudioContext()
  if (running) await context.resume()
  sound = new SoundFontSynth(context, { createSynth: async context => {
    await context.audioWorklet.addModule(new URL("spessasynth_lib/dist/spessasynth_processor.min.js", import.meta.url))
    underlying = new WorkletSynthesizer(context)
    underlying.worklet.port.addEventListener('message', event => {
      if (event.data.type === 'voiceCountChange') log({ event: event.data.type, synthTime: event.data.currentTime, contextTime: context.currentTime, differenceMs: (context.currentTime - event.data.currentTime) * 1000 })
    })
    if (connectionDelay) await new Promise(resolve => setTimeout(resolve, connectionDelay))
    return underlying
  } })
  const font = new SoundFontStore()
  await sound.loadSoundFont(await font.bytes(-1))
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  await context.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  probe = new AudioWorkletNode(context, 'timing-probe')
  underlying.connect(probe)
  probe.connect(context.destination)
  probe.port.onmessage = event => {
    const stamp = context.getOutputTimestamp()
    const heard = stamp.performanceTime + (event.data.onset - stamp.contextTime) * 1000
    log({ onset: event.data.onset, predictedHeard: heard, scheduled: start, lateMs: heard - start, baseLatency: context.baseLatency, outputLatency: context.outputLatency })
  }
  sound.setProgram(3, 10)
  log({ ready: true, state: context.state, currentTime: context.currentTime })
  ;(document.querySelector('#play') as HTMLButtonElement).disabled = false
}
document.querySelector('#running')!.addEventListener('click', () => setup(true).catch(e => log(String(e))))
document.querySelector('#suspended')!.addEventListener('click', () => setup(false).catch(e => log(String(e))))
document.querySelector('#delayed')!.addEventListener('click', () => setup(true, 500).catch(e => log(String(e))))
document.querySelector('#play')!.addEventListener('click', async () => {
  await context.resume()
  const now = performance.now()
  start = now + Math.max(200, sound.minimumLeadMs(now))
  probe.port.postMessage('arm')
  log({ scheduled: start, now, audioNow: context.currentTime, stamp: context.getOutputTimestamp(), lead: sound.minimumLeadMs(now) })
  sound.send([0x92, 76, 70], start)
  sound.send([0x82, 76, 0], start + 200)
})
