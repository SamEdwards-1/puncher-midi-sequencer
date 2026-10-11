/** Opt-in, cumulative wall-clock stages; never used to drive rendering. */
export type AudioProfile = (stage: string, milliseconds: number) => void

export const profileSync = <T>(
  profile: AudioProfile | undefined,
  stage: string,
  work: () => T,
): T => {
  if (profile === undefined) return work()
  const start = performance.now()
  try {
    return work()
  } finally {
    profile(stage, performance.now() - start)
  }
}
