// Reproducible documentation captures. Start this worktree's app first.
// node app/scripts/docs-shots.mjs --url http://127.0.0.1:3010 --out <scratch>
// Optional --only name captures one recipe (without .png).
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const args = process.argv.slice(2)
const option = (key) => args[args.indexOf(key) + 1]
if (!args.includes("--url") || !args.includes("--out")) {
  throw new Error("Pass --url <worktree preview> --out <scratch directory>")
}
const out = resolve(option("--out"))
mkdirSync(out, { recursive: true })
const select = (step) => ["--click", `[data-step-index='${step - 1}']`]
const open = (voice) => ["--open-voice", String(voice)]
const click = (label) => ["--click", `text=${label}`]
const run = (code) => ["--eval", code]
const fold = click("Collapse the step editor")
const cc = click("CC 74")
const seed = `(() => {
  const p = JSON.parse(JSON.stringify(midiseq.sequencerStore.patch));
  p.name = 'Documentation example'; p.transposeAmt = 0;
  p.steps = p.steps.map((s, i) => ({...s,
    notes: i < 16 ? [[57,60,64,67],[60,64,67,71],[53,57,60,64],[52,56,59,62]][i%4] : [],
    envelopes: [], state: i === 10 ? 'rest' : i === 14 ? 'skip' : 'normal',
    jump: {rule:{kind:'always'}, probability:100, dest:null, normal:null}
  }));
  p.steps[2].jump.dest=5; p.steps[7].jump.dest=0; p.steps[11].jump.dest=13;
  p.steps[7].jump.probability=50;
  p.steps[7].envelopes=[{id:0,cc:74,channel:1,shape:'ramps',points:[{time:0,value:25},{time:1,value:88},{time:2,value:45},{time:3,value:110}]}];
  midiseq.sequencerStore.patch = p;
})()`
const patch = (code) => run(`(() => { const p=JSON.parse(JSON.stringify(midiseq.sequencerStore.patch)); ${code}; midiseq.sequencerStore.patch=p; })()`)
const pace = patch(`p.syncVoices=false;p.steps.forEach(s=>{s.notes=[60,64,67];s.state='normal';s.envelopes=[];s.jump.dest=null}); p.voices.forEach((v,i)=>{v.enabled=true;v.pace=['16th','8th','4th','2nd'][i];v.patternLength=i===1?12:16;v.rule='nth';v.pattern.forEach(d=>{d.on=true;d.articulation='none';d.ratchet=1;d.probability=100;d.condition='always';d.accent='none'})})`)
const collision = patch(`p.pace='2nd';p.steps.forEach(s=>{s.notes=[60,64,67];s.state='normal';s.envelopes=[];s.jump.dest=null});p.voices.forEach((v,i)=>{v.enabled=i<2;v.transposeAmt=0;v.pace=i===0?'16th':'8th';v.rule=i===0?'up':'lowest';v.patternLength=16;v.gate=0.5;v.pattern.forEach(d=>{d.on=true;d.articulation='none';d.ratchet=1;d.probability=100;d.condition='always';d.accent='none'})})`)
const midi = readFileSync(join(root, "Brass Sparrow step 4.mid")).toString("base64")
const importFile = run(`(() => { const original=HTMLInputElement.prototype.click; HTMLInputElement.prototype.click=function(){ if(this.type!=='file')return original.call(this); const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${midi}'),c=>c.charCodeAt(0))],'Brass Sparrow step 4.mid',{type:'audio/midi'}));this.files=dt.files;this.dispatchEvent(new Event('change'));HTMLInputElement.prototype.click=original; }; })()`)
const coreUrl = `/@fs/${join(root, "packages/core/src/index.ts").replaceAll("\\", "/")}`
const phrases = run(`(async () => { const { withPreset } = await import('${coreUrl}'); const p=JSON.parse(JSON.stringify(midiseq.sequencerStore.patch)); p.voices=p.voices.map((v,i)=>withPreset(v,['dotted-eighths','quarters-legato','habanera','sustained'][i])); if(p.voices[0].patternLength!==16) throw new Error('Phrase preset was not applied'); midiseq.sequencerStore.patch=p; })()`)
const noWrap = run(`for (const strip of document.querySelectorAll('[data-voice-options],[data-dot-options]')) { const children=[...strip.children].filter(e=>e.getBoundingClientRect().width>0 && !e.matches('[role=dialog],[role=menu]')); if(new Set(children.map(e=>Math.round(e.getBoundingClientRect().bottom))).size>1 || strip.scrollWidth>strip.clientWidth+1) throw new Error('Pattern tools must stay in one row'); }`)
const recipes = [
  { name: "midiseq", height: 1430, actions: [...select(8), ...fold, ...open(1)], aliases: ["homepage"] },
  { name: "grid", actions: select(8), clip: "[data-grid-frame]" },
  { name: "sequencer", actions: [], clip: "[data-sequence-row]" },
  { name: "step-editor", actions: select(8), clip: "[data-step-editor]" },
  { name: "first-chord", width: 860, actions: [
    ...run(`(async () => {
      const { createDefaultPatch } = await import('${coreUrl}');
      const p = createDefaultPatch();
      p.size = 4;
      p.pace = "1bar";
      p.steps[0].notes = [48, 52, 55];
      midiseq.sequencerStore.patch = p;
    })()`),
    ...select(1),
  ], clip: "[data-step-editor]" },
  { name: "voices", actions: [...select(8), ...fold, ...phrases, ...open(4), ...click("Voice 4 Dot 4"), ...noWrap], clip: "section[aria-label='Patterns']", aliases: ["voice-tabs"] },
  { name: "pattern-dots", actions: [...select(8), ...fold], clip: "section[aria-label='Patterns']" },
  { name: "pattern-lanes", width: 960, actions: [...select(8), ...fold, ...phrases, ...open(1), ...click("Voice 1 Dot 4"), ...click("Line voice 1 up with the roll"), ...noWrap], clip: "section[aria-label='Patterns']" },
  { name: "velocity", actions: [...select(8), ...fold, ...patch("p.voices[2].enabled=false;p.voices[2].transposeAmt=0"), ...click("Velocity 1")], clip: "[data-envelope-editor]" },
  { name: "cc-envelope", actions: [...select(8), ...fold, ...cc], clip: "[data-envelope-editor]", aliases: ["envelope-editor"] },
  { name: "presets", keepScroll: true, actions: [...select(8), ...fold, ...open(1), ...click("Presets"), "--hover", "[data-preset='son-clave-3-2']", ...run("if (!document.querySelector('[data-presets-panel]')) throw new Error('Presets must be open')")] },
  { name: "pace-bands", actions: [...pace, ...select(1), ...fold], clip: "section[aria-label='Patterns']" },
  { name: "pace-bands-wrap", actions: [...pace, ...select(2), ...fold], clip: "section[aria-label='Patterns']" },
  { name: "collision-dots", actions: [...collision, ...select(1), ...fold, ...click("Voice 1 Dot 1")], clip: "section[aria-label='Patterns']" },
  { name: "collisions", actions: [...collision, ...select(1), ...fold, ...click("Velocity 2"), "--hover", "[aria-label='Voice 2 Dot 1']"], clip: "[data-envelope-editor]" },
  { name: "modulation", actions: [...patch(`p.modulations=[{target:{kind:'voice',voice:0,setting:'pace'},cc:3,from:'32nd',to:'8th'}];p.steps[7].envelopes=[{id:0,cc:3,channel:1,shape:'steps',points:[{time:0,value:127},{time:1,value:64},{time:2,value:0}]}]`), ...select(8), ...fold, ...click("Pace 1")], clip: "[data-envelope-editor]" },
  { name: "control-movement", width: 960, height: 1500, actions: [...patch(`p.modulations=[{target:{kind:'voice',voice:0,setting:'gate'},cc:3,from:0.1,to:1}];p.voices.forEach((v,i)=>{v.enabled=true;v.pace=i%2?'8th':'16th';v.transposeAmt=0});p.steps[7].envelopes=[{id:0,cc:3,channel:1,shape:'steps',points:[12,100,42,120,64,20,92,48,112,32,76,124,52,8,104,68].map((value,i)=>({time:i/4,value}))}]`), ...select(8), ...fold, ...click("Gate 1")], clip: "[data-envelope-editor]" },
  { name: "chord-progression", actions: click("Insert chord progression"), clip: "[role=dialog]" },
  { name: "export-midi", actions: [...click("File"), ...click("Export MIDI…")], clip: "[role=dialog]" },
  { name: "render-audio", actions: [...click("File"), ...click("Render Audio…")], clip: "[role=dialog]" },
  { name: "import-midi", height: 1000, actions: [...importFile, ...click("File"), ...click("Import MIDI…")], clip: "[role=dialog]" },
  { name: "settings-midi", actions: [...run("midiseq.midiDeviceStore.toggleOutput('Built-in synth', true)"), ...click("Settings"), ...click("MIDI")], clip: "[role=dialog]" },
  { name: "settings-soundfont", actions: [...click("Settings"), ...click("SoundFont")], clip: "[role=dialog]" },
  { name: "phone", width: 390, height: 844, actions: [...select(8), ...open(1)] },
]
for (const filter of ["--only", "--from"]) {
  if (args.includes(filter) && !recipes.some(recipe => recipe.name === option(filter))) {
    throw new Error(`Unknown capture recipe: ${option(filter)}`)
  }
}
for (const recipe of recipes) {
  if (args.includes("--from") && recipes.indexOf(recipe) < recipes.findIndex(r => r.name === option("--from"))) continue
  if (args.includes("--only") && option("--only") !== recipe.name) continue
  const capture = join(out, `${recipe.name}.png`)
  const command = ["--disable-warning=ExperimentalWarning", join(root,"app/scripts/verify-shot.ts"),
    "--url", option("--url"), "--out", capture, "--width", String(recipe.width ?? 1440),
    "--height", String(recipe.height ?? 1500), "--wait", "3000", ...run(seed), ...recipe.actions]
  if (recipe.clip) command.push("--clip", recipe.clip)
  // Keep captures scrolled to the top unless a focused region is requested.
  if (!recipe.keepScroll) command.push(...run("window.scrollTo(0,0);document.querySelector('[data-grid-scroller]')?.scrollTo(0,0)"))
  console.log(`Capturing ${recipe.name}`)
  const result = spawnSync(process.execPath, command, { cwd: root, stdio: "inherit", windowsHide: true })
  if (result.status !== 0) process.exit(result.status ?? 1)
  for (const alias of recipe.aliases ?? []) copyFileSync(capture, join(out, `${alias}.png`))
}
