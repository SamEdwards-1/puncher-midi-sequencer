// Fetches the built-in synth's SoundFont into app/public/soundfonts, where the
// dev server and the build both serve it from the app's own origin. It is too
// big to keep in git, and its host sends no CORS headers, so the browser can't
// fetch it from there. Run by the app's predev and prebuild; a copy already
// there with the right checksum is left alone.
//
//   node scripts/fetch-soundfont.mjs
//
// MuseScore_General 0.2.0, MIT: the licence text is in scripts/licenses and
// goes out in THIRD-PARTY-NOTICES.txt.
import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE =
  "https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3"
const SHA256 = "5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3"
// the version is in the name, so a new one is fetched, not served from a cache
const NAME = "MuseScore_General-0.2.0.sf3"
const ATTEMPTS = 3

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const directory = join(root, "app", "public", "soundfonts")
const target = join(directory, NAME)

const checksum = (data) => createHash("sha256").update(data).digest("hex")

if (existsSync(target) && checksum(readFileSync(target)) === SHA256) {
  console.log(`${NAME} is already in place`)
  process.exit(0)
}

mkdirSync(directory, { recursive: true })

for (let attempt = 1; ; attempt++) {
  try {
    const response = await fetch(SOURCE)
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`)
    }
    const data = Buffer.from(await response.arrayBuffer())
    if (checksum(data) !== SHA256) {
      throw new Error(`checksum ${checksum(data)} is not the pinned one`)
    }
    // written beside the target and renamed, so a stopped run leaves no
    // half-file that looks like the font
    writeFileSync(`${target}.part`, data)
    renameSync(`${target}.part`, target)
    console.log(`${NAME}: ${data.length} bytes from ${SOURCE}`)
    break
  } catch (error) {
    if (attempt === ATTEMPTS) {
      console.error(`Could not fetch ${SOURCE}: ${error.message}`)
      process.exit(1)
    }
    console.warn(`Attempt ${attempt} failed (${error.message}); retrying`)
  }
}
