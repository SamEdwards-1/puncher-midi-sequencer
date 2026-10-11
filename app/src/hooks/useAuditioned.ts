import { useEffect, useState } from "react"
import { useMobxGetter } from "./useMobxSelector"
import { useStores } from "./useStores"

/**
 * The step a click is auditioning, from when it starts sounding until it is
 * over or cut short; null the rest of the time, and while the sequence
 * plays, which shows its own step. When it ends goes by the clock rather
 * than anything observable, so it is watched each frame while it sounds.
 */
export const useAuditioned = (): number | null => {
  const { player } = useStores()
  const preview = useMobxGetter(player, "preview")
  const isPlaying = useMobxGetter(player, "isPlaying")
  const [sounding, setSounding] = useState(false)
  useEffect(() => {
    if (preview === null || isPlaying) {
      setSounding(false)
      return
    }
    let frame = 0
    const check = () => {
      setSounding(player.playhead(preview.step) !== null)
      if (player.sounding()) {
        frame = requestAnimationFrame(check)
      }
    }
    check()
    return () => cancelAnimationFrame(frame)
  }, [player, preview, isPlaying])
  return sounding && preview !== null && !isPlaying ? preview.step : null
}
