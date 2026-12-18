// Accessible names that carry state after a fixed lead, matched by the lead
// alone, so a query doesn't depend on what the step or voice holds.

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** A step pad in the grid: "Step 03", then what it holds ("Step 03, rest"). */
export const stepName = (step: number) =>
  new RegExp(`^Step ${String(step).padStart(2, "0")}(,|$)`)

/** The sequence row's copy of the step selected: "Audition step 03, …". */
export const auditionName = (step: number) =>
  new RegExp(`^Audition step ${String(step).padStart(2, "0")}(,|$)`)

/** A voice's head in the lanes: "1 Violin, select voice". */
export const voiceHead = (voice: number, instrument?: string) =>
  new RegExp(
    `^${voice} ${instrument === undefined ? ".*" : escapeRegExp(instrument)}, select voice$`,
  )
