import { reaction } from "mobx"
import { useEffect } from "react"
import { useSetFollowedStep, useSetSelectedStep } from "./useSequencerView"
import { useStores } from "./useStores"

/**
 * While the sequence plays, the step editor follows it: each step that
 * sounds is shown as it lands, so its notes and envelopes are shown with
 * the playhead crossing them. The lane open in the envelope editor is left
 * as it is, as it is when a step is clicked. Following leaves the step
 * selected alone while playing; Stop selects step 01 and a pause holds the
 * step it paused on.
 */
export function useFollowPlayback() {
  const { player } = useStores()
  const setFollowed = useSetFollowedStep()
  const selectStep = useSetSelectedStep()
  useEffect(() => {
    const dispose = reaction(
      () => player.step,
      (step) => setFollowed(step),
      // mounted mid-sequence, it goes straight to the step sounding
      { fireImmediately: true },
    )
    const stopFollowing = reaction(
      () => player.isPlaying,
      (playing) => {
        if (!playing) selectStep(0)
      },
    )
    return () => {
      dispose()
      stopFollowing()
      setFollowed(null)
    }
  }, [player, setFollowed, selectStep])
}
