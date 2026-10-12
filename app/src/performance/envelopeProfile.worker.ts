import {
  type EnvelopePointJSON,
  paintPoints,
  simplifyPoints,
  toBeatTimes,
  toStepTimes,
} from "@midiseq/core"

export type EnvelopeProfileOperation = "simplify" | "paint" | "times"
export interface EnvelopeProfileJob {
  operation: EnvelopeProfileOperation
  points: EnvelopePointJSON[]
}

/** Development-only transport comparison; uses the production TS kernels. */
export const transformEnvelope = ({
  operation,
  points,
}: EnvelopeProfileJob) => {
  switch (operation) {
    case "simplify":
      return simplifyPoints(points, 2)
    case "paint":
      return paintPoints(
        points,
        0.25,
        0.75,
        points.filter((p) => p.time >= 0.25 && p.time <= 0.75),
        "ramps",
      )
    case "times":
      return toBeatTimes(toStepTimes(points, 64), 64)
  }
}

// Importing the runner on the page must not install a page message listener.
if (typeof document === "undefined") {
  self.onmessage = ({ data }: MessageEvent<EnvelopeProfileJob>) => {
    const start = performance.now()
    const points = transformEnvelope(data)
    self.postMessage({ points, computeMs: performance.now() - start })
  }
  self.postMessage({ ready: true })
}
