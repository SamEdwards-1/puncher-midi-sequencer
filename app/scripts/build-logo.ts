import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Font } from "fontkit"
import * as fontkit from "fontkit"
import sharp from "sharp"
import { decompress } from "wawoff2"

// The punch-card logo (issue #210) and every icon made from it, for the app
// and the docs site: `npm run logo --workspace app` rewrites them all.
// Sixteen slots whose punched ones spell P, beside PUNCHER set in booksss,
// the UI's font. The top bar sets the word as text (TopBar.tsx, to the
// numbers below); the SVG lockup outlines it, so it needs no font. The
// lockup is currentColor and drops the unpunched pips, which vanish at its
// size; the icons keep them and tint the mark a voice colour per row.

const MARK = ["1110", "1001", "1110", "1000"]
const VOICES = ["#aa68f1", "#d97d00", "#00a975", "#ec5ab0"]
const PIP = "#3f4a60"
const TILE = "#1e2230"

/** The wordmark, in px at the top bar's 28px lockup: TopBar.tsx matches. */
const WORD = {
  text: "PUNCHER",
  weight: 700,
  capHeight: 19,
  tracking: 0.04, // em
  gap: 10, // from the mark
}

const n = (v: number) => +v.toFixed(2)
const dot = (cx: number, cy: number, r: number, fill = "") =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${fill && ` fill="${fill}"`}/>`

const app = resolve(import.meta.dirname, "..")
const site = resolve(app, "../site")

/** PUNCHER as outlines from `x`, its caps centred on the 28px mark. */
const wordmark = async (x: number) => {
  const woff2 = readFileSync(resolve(app, "src/assets/fonts/booksss-VF.woff2"))
  // fontkit can't vary a .woff2's glyphs itself, so it gets the bare font
  const sfnt = fontkit.create(Buffer.from(await decompress(woff2))) as Font
  const font = sfnt.getVariation({ wght: WORD.weight })
  const em = font.unitsPerEm
  const scale = WORD.capHeight / font.capHeight
  const run = font.layout(WORD.text)
  const baseline = 14 + WORD.capHeight / 2
  const paths: string[] = []
  let pen = 0
  run.glyphs.forEach((glyph, i) => {
    const d = glyph.path.toSVG()
    if (d)
      paths.push(
        `<path transform="matrix(${n(scale)} 0 0 ${-n(scale)} ${n(x + pen * scale)} ${n(baseline)})" d="${d}"/>`,
      )
    pen += run.positions[i].xAdvance + WORD.tracking * em
  })
  return { paths, width: x + (pen - WORD.tracking * em) * scale }
}

/** The mark at the top bar's 28px: cells 7, dots 0.78 of a cell. */
const Q = 7
const markDots: string[] = []
MARK.forEach((row, r) => {
  ;[...row].forEach((c, col) => {
    if (c === "1") markDots.push(dot(col * Q + Q / 2, r * Q + Q / 2, Q * 0.39))
  })
})

/** The lockup: the mark and the outlined word. */
const lockup = async () => {
  const word = await wordmark(4 * Q + WORD.gap)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(word.width)} 28" fill="currentColor" role="img" aria-label="Puncher">
  <!-- Punch-card mark and PUNCHER in booksss, outlined: built by app/scripts/build-logo.ts -->
  ${markDots.join("\n  ")}
  ${word.paths.join("\n  ")}
</svg>
`
}

/** The mark alone in one colour: the top bar's, which sets the word as text. */
const monoMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">
  <!-- built by app/scripts/build-logo.ts -->
  ${markDots.join("\n  ")}
</svg>
`

/**
 * The mark in colour, without its tile or pips: the top bar's beside the
 * word. Each row a voice's colour, as the icons have them, through the
 * theme's own voice colours where it sets them.
 */
const colourDots: string[] = []
MARK.forEach((row, r) => {
  ;[...row].forEach((c, col) => {
    if (c === "1")
      colourDots.push(
        `<circle cx="${n(col * Q + Q / 2)}" cy="${n(r * Q + Q / 2)}" r="${n(Q * 0.39)}" style="fill:var(--midiseq-voice-${r},${VOICES[r]})"/>`,
      )
  })
})
const colourMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" aria-hidden="true">
  <!-- built by app/scripts/build-logo.ts -->
  ${colourDots.join("\n  ")}
</svg>
`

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

const pub = resolve(app, "public")
mkdirSync(pub, { recursive: true })

const logo = await lockup()
writeFileSync(resolve(app, "src/assets/puncher-logo.svg"), logo)
writeFileSync(resolve(site, "public/puncher-logo.svg"), logo)
writeFileSync(resolve(app, "src/assets/puncher-mark-mono.svg"), monoMark)
writeFileSync(resolve(app, "src/assets/puncher-mark-colour.svg"), colourMark)
const favicon = icon()
writeFileSync(resolve(pub, "favicon.svg"), favicon)
writeFileSync(resolve(app, "src/assets/puncher-mark.svg"), favicon)
// the docs site's: Next serves app/icon.svg, apple-icon.png and favicon.ico
writeFileSync(resolve(site, "app/icon.svg"), favicon)

const png = (svg: string, size: number) =>
  sharp(Buffer.from(svg), { density: (72 * size) / 48 })
    .resize(size, size)
    .png()
    .toBuffer()

// Apple and the maskable icon fill the square themselves: no rounded corners.
const apple = await png(icon({ square: true }), 180)
writeFileSync(resolve(pub, "apple-touch-icon.png"), apple)
writeFileSync(resolve(site, "app/apple-icon.png"), apple)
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
const ico = Buffer.concat([header, ...images])
writeFileSync(resolve(pub, "favicon.ico"), ico)
writeFileSync(resolve(site, "app/favicon.ico"), ico)
