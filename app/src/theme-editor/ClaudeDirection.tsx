// The direction panel that "Fix with Claude" opens: sliders for how far to go
// and the theme's drama, temperature and colour, mood chips, a brief, a
// reference image, what to keep, and how many takes to ask for. What each
// control tells Claude is in claudeFix.ts (SLIDERS, directionText).

import { useState } from "react"
import { type Direction, MOODS, SLIDERS, sliderStep } from "./claudeFix"

export type Reference = { media_type: string; data: string; url: string }

// the longest side a reference image is sent at: enough for Claude to read
// its colours and mood, and small enough (~100–300 kB) for the dev server's
// 1 MB request ceiling (scripts/themeClaude.ts)
const IMAGE_SIDE = 1024

/** An image file, scaled down and re-encoded as JPEG for sending. */
export async function referenceFrom(file: File): Promise<Reference> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const url = canvas.toDataURL("image/jpeg", 0.85)
  return { media_type: "image/jpeg", data: url.split(",")[1], url }
}

const KEEPS: [keyof Direction["keep"], string][] = [
  ["accent", "Accent"],
  ["voices", "Voices"],
  ["name", "Name"],
]

export function ClaudeDirection({
  direction,
  type,
  onChange,
  reference,
  onReference,
  onRun,
  lastTakes,
}: {
  direction: Direction
  // the draft's kind, which the Dark | Light toggle starts on
  type: "dark" | "light"
  // an update from the current direction, so two changes in one event
  // (a chip, then the brief) can't undo each other
  onChange: (update: (current: Direction) => Direction) => void
  reference: Reference | null
  onReference: (next: Reference | null) => void
  onRun: () => void
  // the last run's takes, closed but kept until the next run
  lastTakes?: { count: number; show: () => void }
}) {
  const [dropping, setDropping] = useState(false)
  const [imageError, setImageError] = useState("")
  const take = async (file: File | undefined) => {
    if (!file?.type.startsWith("image/")) return
    try {
      onReference(await referenceFrom(file))
      setImageError("")
    } catch {
      setImageError("That image couldn't be read.")
    }
  }

  return (
    <form
      className="te-direction"
      onSubmit={(event) => {
        event.preventDefault()
        onRun()
      }}
    >
      <div className="te-direction-head">
        <h2 id="te-direction-title">✦ Direction for Claude</h2>
        {lastTakes && (
          <button type="button" onClick={lastTakes.show}>
            Show the last{" "}
            {lastTakes.count > 1 ? `${lastTakes.count} takes` : "take"}
          </button>
        )}
      </div>
      <div className="te-direction-sliders">
        {SLIDERS.map(({ key, label, ends, steps }) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={direction[key]}
              aria-valuetext={steps[sliderStep(direction[key])][0]}
              title={`${ends[0]} ↔ ${ends[1]}`}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  [key]: Number(event.target.value),
                }))
              }
            />
            <output>{steps[sliderStep(direction[key])][0]}</output>
          </label>
        ))}
      </div>

      <fieldset className="te-direction-moods">
        <legend>Mood</legend>
        {MOODS.map((mood) => {
          const on = direction.moods.includes(mood)
          return (
            <button
              key={mood}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange((current) => ({
                  ...current,
                  moods: current.moods.includes(mood)
                    ? current.moods.filter((each) => each !== mood)
                    : [...current.moods, mood],
                }))
              }
            >
              {mood}
            </button>
          )
        })}
      </fieldset>

      <label className="te-direction-brief">
        Brief
        <input
          value={direction.brief}
          maxLength={300}
          placeholder="Like a 1970s Moog panel at night"
          onChange={(event) =>
            onChange((current) => ({ ...current, brief: event.target.value }))
          }
        />
      </label>

      <div
        className="te-direction-image"
        data-dropping={dropping || undefined}
        onDragOver={(event) => {
          event.preventDefault()
          setDropping(true)
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDropping(false)
          take(event.dataTransfer.files[0])
        }}
      >
        {reference ? (
          <>
            <img src={reference.url} alt="Reference" />
            <span>Claude takes its colours and mood from this image.</span>
            <button
              type="button"
              aria-label="Remove the reference image"
              onClick={() => onReference(null)}
            >
              ×
            </button>
          </>
        ) : (
          <label>
            <span>
              Reference image <em>(optional)</em>: drop one here or{" "}
              <u>choose a file</u>
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                take(event.target.files?.[0])
                event.target.value = ""
              }}
            />
          </label>
        )}
        {imageError && <span role="alert">{imageError}</span>}
      </div>

      <fieldset className="te-direction-kind">
        <legend>Theme</legend>
        {(["dark", "light"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={(direction.kind ?? type) === kind}
            title={
              kind === type
                ? `Keep it a ${kind} theme`
                : `Turn it into a ${kind} theme`
            }
            onClick={() => onChange((current) => ({ ...current, kind }))}
          >
            {kind === "dark" ? "Dark" : "Light"}
          </button>
        ))}
      </fieldset>

      <fieldset className="te-direction-keep">
        <legend>Keep</legend>
        {KEEPS.map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={direction.keep[key]}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  keep: { ...current.keep, [key]: event.target.checked },
                }))
              }
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="te-direction-run">
        <fieldset>
          <legend>Takes</legend>
          {([1, 3] as const).map((count) => (
            <button
              key={count}
              type="button"
              aria-pressed={direction.variations === count}
              title={
                count === 1
                  ? "One take, applied as it arrives"
                  : "Three takes side by side to choose from"
              }
              onClick={() =>
                onChange((current) => ({ ...current, variations: count }))
              }
            >
              {count}
            </button>
          ))}
        </fieldset>
        <button type="submit" className="te-primary">
          Fix with Claude
        </button>
      </div>
    </form>
  )
}
