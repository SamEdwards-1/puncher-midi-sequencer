import { FC } from "react"
import { StepPad, StepPadProps } from "../../design-system/SequencerPrimitives"
import { useMobxSelector } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"

type Phase = StepPadProps["jumpSourcePhase"]

/**
 * A step pad that marks its own jump badges as a jump nears and lands. Each
 * pad listens for itself, so a cue draws the two pads it joins and not the
 * whole grid, just ahead of the next step's notes. `mark` must be the same
 * object from render to render, as it is until the patch changes.
 */
export const JumpCuePad: FC<
  StepPadProps & {
    index: number
    mark: { source: { to: number } | null; dests: { from: number }[] }
  }
> = ({ index, mark, ...props }) => {
  const { player } = useStores()
  // the source's phase, then each destination's, as text to compare by value
  const phases = useMobxSelector(() => {
    const { upcomingJump, landedJump } = player
    const phase = (from: number, to: number) =>
      upcomingJump?.from === from && upcomingJump.to === to
        ? "pending"
        : landedJump?.from === from && landedJump.to === to
          ? "landed"
          : ""
    return [
      mark.source === null ? "" : phase(index, mark.source.to),
      ...mark.dests.map((jump) => phase(jump.from, index)),
    ].join()
  }, [player, index, mark])
  const [source, ...dests] = phases
    .split(",")
    .map((phase) => (phase || undefined) as Phase)
  return (
    <StepPad
      {...props}
      jumpSourcePhase={source}
      jumpDestinationPhases={dests}
    />
  )
}
