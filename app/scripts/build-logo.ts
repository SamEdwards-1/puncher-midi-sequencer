import { mkdirSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import sharp from "sharp"

// The punch-card logo (issue #210) and every icon made from it, from the
// grids below: `npm run logo --workspace app` rewrites them all.
// Sixteen slots whose punched ones spell P, beside PUNCHER set five by seven
// in the same holes. The top-bar lockup is currentColor and drops the
// unpunched pips, which vanish at its size; the icons keep them and tint the
// mark a voice colour per row.

const MARK = ["1110", "1001", "1110", "1000"]
const FONT: Record<string, string[]> = {
  P: ["XXXX.", "X...X", "X...X", "XXXX.", "X....", "X....", "X...."],
  U: ["X...X", "X...X", "X...X", "X...X", "X...X", "X...X", ".XXX."],
  N: ["X...X", "XX..X", "X.X.X", "X..XX", "X...X", "X...X", "X...X"],
  C: [".XXX.", "X...X", "X....", "X....", "X....", "X...X", ".XXX."],
  H: ["X...X", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  E: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "XXXXX"],
  R: ["XXXX.", "X...X", "X...X", "XXXX.", "X.X..", "X..X.", "X...X"],
}
const VOICES = ["#aa68f1", "#d97d00", "#00a975", "#ec5ab0"]
const PIP = "#3f4a60"
const TILE = "#1e2230"

const n = (v: number) => +v.toFixed(2)
const dot = (cx: number, cy: number, r: number, fill = "") =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${fill && ` fill="${fill}"`}/>`

/** The lockup at the top bar's 28px: mark cells 7, letter cells 4, dots 0.78 of a cell. */
const lockup = () => {
  const q = 7
  const p = 4
  const dots: string[] = []
  MARK.forEach((row, r) => {
    ;[...row].forEach((c, col) => {
      if (c === "1") dots.push(dot(col * q + q / 2, r * q + q / 2, q * 0.39))
    })
  })
  let x = 4 * q + 10
  for (const ch of "PUNCHER") {
    FONT[ch].forEach((row, r) => {
      ;[...row].forEach((c, col) => {
        if (c === "X")
          dots.push(dot(x + col * p + p / 2, r * p + p / 2, p * 0.39))
      })
    })
    x += 5 * p + p
  }
  const width = x - p
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 28" fill="currentColor" role="img" aria-label="Puncher">
  <!-- Punch-card mark and PUNCHER in the same holes: built by app/scripts/build-logo.ts -->
  ${dots.join("\n  ")}
</svg>
`
}

/**
 * The mark on its tile, 48 units square. `inset` shrinks the mark towards
 * the centre, for a maskable icon's safe zone; `square` drops the corners.
 */
const icon = ({ inset = 0, square = false } = {}) => {
  const s = (48 - 2 * inset) / 48
  const at = (v: number) => inset + v * s
  const pips: string[] = []
  const on: string[] = []
  MARK.forEach((row, r) => {
    ;[...row].forEach((c, col) => {
      const cx = at(9 + col * 10)
      const cy = at(9 + r * 10)
      if (c === "1") on.push(dot(cx, cy, 4.4 * s, VOICES[r]))
      else pips.push(dot(cx, cy, 1.4 * s))
    })
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label="Puncher">
  <rect width="48" height="48"${square ? "" : ` rx="10"`} fill="${TILE}"/>
  <g fill="${PIP}">${pips.join("")}</g>
  ${on.join("\n  ")}
</svg>
`
}

const app = resolve(import.meta.dirname, "..")
const pub = resolve(app, "public")
mkdirSync(pub, { recursive: true })

writeFileSync(resolve(app, "src/assets/puncher-logo.svg"), lockup())
const favicon = icon()
writeFileSync(resolve(pub, "favicon.svg"), favicon)
writeFileSync(resolve(app, "src/assets/puncher-mark.svg"), favicon)

const png = (svg: string, size: number) =>
  sharp(Buffer.from(svg), { density: (72 * size) / 48 })
    .resize(size, size)
    .png()
    .toBuffer()

// Apple and the maskable icon fill the square themselves: no rounded corners.
await sharp(await png(icon({ square: true }), 180)).toFile(
  resolve(pub, "apple-touch-icon.png"),
)
await sharp(await png(favicon, 192)).toFile(resolve(pub, "icon-192.png"))
await sharp(await png(favicon, 512)).toFile(resolve(pub, "icon-512.png"))
await sharp(await png(icon({ inset: 7, square: true }), 512)).toFile(
  resolve(pub, "icon-maskable-512.png"),
)

// favicon.ico: 16, 32 and 48 as PNG entries.
const sizes = [16, 32, 48]
const images = await Promise.all(sizes.map((size) => png(favicon, size)))
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
sizes.forEach((size, i) => {
  const entry = 6 + 16 * i
  header.writeUInt8(size, entry)
  header.writeUInt8(size, entry + 1)
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(images[i].length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += images[i].length
})
writeFileSync(resolve(pub, "favicon.ico"), Buffer.concat([header, ...images]))
