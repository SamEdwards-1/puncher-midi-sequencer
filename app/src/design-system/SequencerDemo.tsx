import PauseIcon from "mdi-react/PauseIcon"
import PlayIcon from "mdi-react/PlayIcon"
import RecordIcon from "mdi-react/RecordIcon"
import { useState } from "react"
import { Button, ButtonGroup, ToolbarButton } from "../components/ui/Button"
import { ComboBox } from "../components/ui/ComboBox"
import { Field, Fields } from "../components/ui/Field"
import { Panel, PanelHeader } from "../components/ui/Panel"
import { Slider } from "../components/ui/Slider"
import { Stepper } from "../components/ui/Stepper"
import { Toggle } from "../components/ui/Toggle"
import { PianoRollDemo } from "./PianoRollPreview"
import { StepPad, VoiceBadge, type VoiceIndex } from "./SequencerPrimitives"

const stepPositions = Array.from({ length: 16 }, (_, index) => index)

export function SequencerDemo() {
  const [selected, setSelected] = useState(3)
  const [playing, setPlaying] = useState(false)
  const [recording, setRecording] = useState(false)
  const [bpm, setBpm] = useState(120)
  const [velocity, setVelocity] = useState(96)
  const [modulation, setModulation] = useState(72)
  const [voice, setVoice] = useState(0)
  const [muted, setMuted] = useState(false)
  const [solo, setSolo] = useState(false)
  return (
    <div>
      <div className="ds-transport">
        <Button
          primary={playing}
          aria-pressed={playing}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? (
            <PauseIcon size={16} aria-hidden="true" />
          ) : (
            <PlayIcon size={16} aria-hidden="true" />
          )}
          {playing ? "Pause" : "Play"}
        </Button>
        <ToolbarButton
          accent="record"
          active={recording}
          aria-pressed={recording}
          onClick={() => setRecording(!recording)}
        >
          <RecordIcon size={16} aria-hidden="true" />
          Record
        </ToolbarButton>
        <div style={{ width: 115 }}>
          <Stepper
            label="Tempo"
            value={bpm}
            min={20}
            max={300}
            onChange={setBpm}
          />
        </div>
        <span className="ds-mini-label">BPM</span>
        <span className="ds-position">
          01 : {String(selected + 1).padStart(2, "0")}
        </span>
      </div>
      <div className="ds-row" style={{ marginBottom: 20 }}>
        {([0, 1, 2, 3] as const).map((v) => (
          <VoiceBadge key={v} voice={v}>
            {["Keys", "Bass", "Arp", "Drums"][v]}
          </VoiceBadge>
        ))}
      </div>
      <div className="ds-step-grid">
        {stepPositions.map((i) => (
          <StepPad
            key={i}
            step={i + 1}
            selected={i === selected}
            playing={playing && i === selected}
            durationMs={(60000 / bpm) * 4}
            state={i === 7 ? "rest" : i === 11 ? "skip" : "note"}
            voices={i % 3 === 0 ? [0, 2] : [(i % 4) as VoiceIndex]}
            onClick={() => setSelected(i)}
          />
        ))}
      </div>
      <PianoRollDemo />
      <div className="ds-grid" style={{ marginTop: 20 }}>
        <Panel>
          <PanelHeader>Voice settings</PanelHeader>
          <Fields>
            <Field label="Voice">
              <ComboBox
                value={voice}
                onChange={setVoice}
                options={["Keys", "Bass", "Arp", "Drums"].map(
                  (label, value) => ({ value, label }),
                )}
              />
            </Field>
            <Field label="Velocity">
              <Slider
                min={0}
                max={127}
                value={velocity}
                onChange={(event) => setVelocity(Number(event.target.value))}
              />
            </Field>
            <Field label="Modulation" live>
              <Slider
                min={0}
                max={127}
                value={modulation}
                onChange={(event) => setModulation(Number(event.target.value))}
              />
            </Field>
          </Fields>
        </Panel>
        <Panel>
          <PanelHeader>Performance</PanelHeader>
          <div className="ds-row" style={{ padding: 16 }}>
            <Toggle checked={muted} onChange={setMuted} label="Mute voice" />
            <span>Mute</span>
            <ButtonGroup aria-label="Voice performance">
              <Button
                size="sm"
                active={solo}
                aria-pressed={solo}
                onClick={() => setSolo(!solo)}
              >
                Solo
              </Button>
              <Button size="sm" onClick={() => setVelocity(96)}>
                Reset velocity
              </Button>
            </ButtonGroup>
          </div>
          <p className="ds-muted" style={{ padding: "0 16px", fontSize: 11 }}>
            Interactive visual specimen. Transport toggles demonstrate states;
            no audio or MIDI is sent.
          </p>
        </Panel>
      </div>
    </div>
  )
}
