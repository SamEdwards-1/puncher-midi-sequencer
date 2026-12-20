export const SOUNDFONT_PROCESSOR = "puncher-soundfont"

export type SoundFontMessage =
  | { type: "load"; request: number; data: ArrayBuffer; id: string }
  | { type: "midi"; data: number[]; time: number }

export type SoundFontReply =
  | { type: "ready" }
  | { type: "loaded"; request: number }
  | { type: "error"; request?: number; message: string }
