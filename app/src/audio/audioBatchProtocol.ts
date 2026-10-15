import type { AudioRenderRequest, AudioWorkerReply } from "./audioExport"

// Only small render/codec settings accompany the transferable binary sequencing packet.
export type AudioBatchMessage =
  | {
      type: "render"
      job: number
      packet: ArrayBuffer
      request: Omit<AudioRenderRequest, "patch">
    }
  | { type: "written"; job: number }
export type AudioBatchReply = AudioWorkerReply & { job: number }
