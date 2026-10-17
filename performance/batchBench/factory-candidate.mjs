import { ResidentBatchEngines } from "__batch_resident"
export const createFactory = (runtime, profile) =>
  new ResidentBatchEngines(runtime, 2, profile)
