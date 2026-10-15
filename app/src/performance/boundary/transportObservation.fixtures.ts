/** Structural transport fixtures; opaque snapshot/event bytes intentionally are
 * not domain-valid. The observation helper must never decode those graphs. */
export function liveSnapshotReply(mode = 0, version = 1, rounds = 1) {
  const middle = mode === 0 ? 16 : mode === 1 ? 8 : 13,
    frame = new Uint8Array(24 + rounds * (36 + middle)),
    f = new DataView(frame.buffer)
  f.setUint32(0, 0x5251534d, true)
  f.setUint16(4, version, true)
  f.setUint32(8, rounds, true)
  f.setFloat64(16, mode === 0 ? 0 : 1, true)
  let offset = 24
  for (let i = 0; i < rounds; i++) {
    f.setFloat64(offset, i, true)
    f.setUint8(offset + 8, i % 64)
    f.setUint8(offset + 9, mode)
    f.setFloat64(offset + 12, i + 1 + (mode === 0 ? 0 : 1), true)
    f.setUint32(offset + 20, mode === 1 ? 8 : 0, true)
    f.setUint32(offset + 28, middle, true)
    f.setUint32(offset + 32, 16, true)
    offset += 36
    if (mode === 0) {
      f.setUint16(offset, 42, true)
      f.setUint32(offset + 4, 8, true)
      frame.fill(255, offset + 8, offset + 16)
    } else if (mode === 2) {
      f.setUint32(offset, 1, true)
      f.setUint32(offset + 4, 8, true)
      f.setUint32(offset + 8, 1, true)
      f.setUint8(offset + 12, 255)
    }
    offset += middle
  }
  const bytesRecord = 8 + 4 + frame.length,
    padded = bytesRecord + ((8 - (bytesRecord % 8)) % 8),
    buffer = new ArrayBuffer(64 + 48 + padded),
    v = new DataView(buffer)
  v.setUint32(0, 0x4251534d, true)
  v.setUint16(4, 1, true)
  v.setUint16(6, 2, true)
  v.setUint32(8, buffer.byteLength, true)
  v.setUint32(12, 4, true)
  v.setFloat64(16, 1, true)
  v.setFloat64(24, 1, true)
  v.setFloat64(40, -1, true)
  for (const [i, tag] of [32, 40, 41].entries()) {
    v.setUint16(64 + i * 16, tag, true)
    v.setUint32(68 + i * 16, 8, true)
  }
  v.setUint16(112, 48, true)
  v.setUint32(116, 4 + frame.length, true)
  v.setUint32(120, frame.length, true)
  new Uint8Array(buffer).set(frame, 124)
  return buffer
}
export const snapshotFrameView = (packet: ArrayBuffer) =>
  new DataView(packet, 124, new DataView(packet).getUint32(120, true))
