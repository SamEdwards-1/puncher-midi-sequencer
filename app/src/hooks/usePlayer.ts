import { useMobxGetter } from "./useMobxSelector"
import { useStores } from "./useStores"

export function usePlayer() {
  const { player } = useStores()

  return {
    get isPlaying() {
      return useMobxGetter(player, "isPlaying")
    },
    get isPaused() {
      return useMobxGetter(player, "isPaused")
    },
    play: player.play,
    pause: player.pause,
    stop: player.stop,
    panic: player.panic,
  }
}
