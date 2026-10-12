// The theme studio's Claude endpoints, on the dev server: "Fix with Claude",
// which returns a reworked palette and roles and a name to suit them, and
// naming a theme pasted from VS Code that came without one.
//
// The API key never reaches the browser or git. It is read here, on the dev
// server, from ANTHROPIC_API_KEY in the environment or in app/.env.local
// (gitignored, as every .env.local is). Don't rename it with a VITE_ prefix:
// Vite hands VITE_ variables to the page's code, and so to anyone who opens
// the page. The endpoints only exist under `vite serve` (themeEditor.ts), so
// a build has neither them nor the key.

import type { IncomingMessage, ServerResponse } from "node:http"

// the same as FIX_ROUTE and NAME_ROUTE in src/theme-editor/claudeFix.ts,
// which the page posts to; kept apart so loading the Vite config doesn't pull
// in the studio
export const ROUTE = "/theme/api/fix-with-claude"
export const NAME_ROUTE = "/theme/api/name-theme"
// the rework is the hard part and takes a minute or two; a name, a second
const FIX_MODEL = "claude-opus-5-5"
const NAME_MODEL = "claude-haiku-5-5"
// the request body's ceiling: a project is tens of kB
const MAX_BODY = 1_000_000

const NAMING = `Name it as a theme gallery would: one to three words in Title Case, evocative of its colours and mood (like "Deep Harbor", "Overcast", "Ember Room", "Sea Glass"), no punctuation, and not "Theme", "Dark", "Light" or "Puncher".`

const FIX_SYSTEM = `You are a colour designer with deep knowledge of colour theory, OKLCH, and UI theming for dense music software.

You are improving a theme for Puncher, a MIDI step sequencer. A theme is a palette of named OKLCH colours (l 0–1, c 0–0.37, h 0–360) and roles: each role maps one of the app's design tokens to a palette colour, with a lightness offset (added to the colour's l, -0.5–0.5) and an alpha (0–1). Colours in the same group move together in the studio, so keep each group's colours related.

Make the theme genuinely beautiful and coherent. Unless the designer's direction says otherwise, keep its character: its kind (dark or light), its general hue family and its accent stay recognisable. The designer's direction, when given, comes first: follow its sliders, mood and brief, and never change what it says to keep. Whatever the direction, aim for:
- a clear surface hierarchy (background, raised panels, fields, the grid and its steps) with even, deliberate lightness steps
- a harmonious hue scheme: a restrained neutral base tinted toward the theme's hue, one confident accent, and four voice colours that are distinct from each other, equally vivid, and readable as a set (voices are the main data colours, shown as dots, lanes and notes on a piano roll)
- each voice's text (voice-on-0 … voice-on-3, drawn on voice-0 … voice-3: ratchet counts, note marks, voice numbers) at least 3:1 against its voice; point a bright voice's text role at a dark colour rather than dulling the voice
- status colours (record, warnings, errors) that are clearly recognisable and don't clash with the voices
- every contrast check passing its minimum, ideally with margin; text at least 4.5:1, indicators at least 3:1
- colours inside the sRGB gamut

Also give the reworked theme a name. Keep its current name if that already suits it and isn't a placeholder like "Untitled …"; otherwise ${NAMING}

Return the whole result through the apply_theme tool: the name, every palette colour you change (unchanged ones may be left out) and every role you change, and type only if the direction let you switch it and you did. Only use palette ids and tokens that already exist.`

const FIX_TOOL = {
  name: "apply_theme",
  description: "Apply the improved palette, roles and name to the theme draft.",
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "The theme's name." },
      type: {
        type: "string",
        enum: ["dark", "light"],
        description: "Only if the direction lets you switch it, and you did.",
      },
      summary: {
        type: "string",
        description:
          "Two or three sentences for the designer: what you changed and why.",
      },
      palette: {
        type: "array",
        description: "Palette colours to change, by id.",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            l: { type: "number", minimum: 0, maximum: 1 },
            c: { type: "number", minimum: 0, maximum: 0.37 },
            h: { type: "number", minimum: 0, maximum: 360 },
          },
          required: ["id", "l", "c", "h"],
        },
      },
      roles: {
        type: "array",
        description: "Roles to change, by token.",
        items: {
          type: "object",
          properties: {
            token: { type: "string" },
            source: { type: "string", description: "A palette colour's id." },
            lightness: { type: "number", minimum: -0.5, maximum: 0.5 },
            alpha: { type: "number", minimum: 0, maximum: 1 },
          },
          required: ["token", "source", "lightness", "alpha"],
        },
      },
    },
    required: ["name", "summary", "palette", "roles"],
  },
}

const NAME_SYSTEM = `You name colour themes for Puncher, a MIDI step sequencer. You are given a theme's kind (dark or light) and its colours as hex, by the part of the app each colours. ${NAMING} Answer through the name_theme tool.`

const NAME_TOOL = {
  name: "name_theme",
  description: "Give the theme its name.",
  input_schema: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
  },
}

type Tool = { name: string; description: string; input_schema: object }

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let body = ""
    request.setEncoding("utf8")
    request.on("data", (chunk: string) => {
      body += chunk
      if (body.length > MAX_BODY) {
        reject(new Error("The draft is too large to send."))
        request.destroy()
      }
    })
    request.on("end", () => resolve(body))
    request.on("error", reject)
  })

const reply = (response: ServerResponse, status: number, body: unknown) => {
  response.statusCode = status
  response.setHeader("Content-Type", "application/json")
  response.end(JSON.stringify(body))
}

/**
 * POSTs the page's JSON to Claude with one tool and replies with the tool's
 * input, or { error } with a status. `key` is read per request, so adding it
 * to .env.local needs no restart.
 */
async function askClaude(
  request: IncomingMessage,
  response: ServerResponse,
  key: string | undefined,
  ask: {
    model: string
    system: string
    tool: Tool
    maxTokens: number
    timeout: number
    // text, or text and an image as content blocks
    prompt: (draft: unknown) => string | object[]
  },
) {
  if (request.method !== "POST")
    return reply(response, 405, { error: "Use POST." })
  if (!key)
    return reply(response, 503, {
      error:
        "Set ANTHROPIC_API_KEY in app/.env.local (gitignored) or the environment.",
    })
  let draft: unknown
  try {
    draft = JSON.parse(await readBody(request))
  } catch (error) {
    return reply(response, 400, { error: (error as Error).message })
  }
  try {
    const answer = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: ask.model,
        max_tokens: ask.maxTokens,
        system: ask.system,
        tools: [ask.tool],
        // "auto": current models refuse a forced tool_choice; the system
        // prompt tells it to answer through the tool, checked below
        tool_choice: { type: "auto" },
        messages: [{ role: "user", content: ask.prompt(draft) }],
      }),
      signal: AbortSignal.timeout(ask.timeout),
    })
    const result = (await answer.json()) as {
      content?: { type: string; input?: unknown }[]
      error?: { message?: string }
    }
    if (!answer.ok)
      return reply(response, 502, {
        error: `Claude: ${result.error?.message ?? answer.statusText}`,
      })
    const call = result.content?.find(({ type }) => type === "tool_use")
    if (!call?.input)
      return reply(response, 502, { error: "Claude returned no answer." })
    reply(response, 200, call.input)
  } catch (error) {
    reply(response, 502, {
      error:
        (error as Error).name === "TimeoutError"
          ? "Claude took too long; try again."
          : `Couldn't reach Claude: ${(error as Error).message}`,
    })
  }
}

type FixDraft = {
  direction?: string
  image?: { media_type?: unknown; data?: unknown }
  [rest: string]: unknown
}
// the reference image's types Claude reads; anything else is left out
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

// The direction leads, as the instructions it is; the image, when there is
// one, goes as an image block rather than inside the JSON.
const fixPrompt = ({ direction, image, ...draft }: FixDraft) => {
  const text = `${
    direction ? `The designer's direction:\n${direction}\n\n` : ""
  }Here is the theme draft, its resolved token values and its contrast checks. Improve it.\n\n${JSON.stringify(draft)}`
  return image &&
    typeof image.data === "string" &&
    IMAGE_TYPES.includes(String(image.media_type))
    ? [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: image.media_type,
            data: image.data,
          },
        },
        { type: "text", text },
      ]
    : text
}

/**
 * POST { direction?, image?, project, tokens, contrast } →
 * { name, type?, summary, palette, roles }.
 */
export const fixWithClaude = (
  request: IncomingMessage,
  response: ServerResponse,
  key: string | undefined,
) =>
  askClaude(request, response, key, {
    model: FIX_MODEL,
    system: FIX_SYSTEM,
    tool: FIX_TOOL,
    maxTokens: 16_000,
    // Opus can take a minute or two over a whole palette
    timeout: 240_000,
    prompt: (draft) => fixPrompt(draft as FixDraft),
  })

/** POST { type, tokens } → { name }. */
export const nameWithClaude = (
  request: IncomingMessage,
  response: ServerResponse,
  key: string | undefined,
) =>
  askClaude(request, response, key, {
    model: NAME_MODEL,
    system: NAME_SYSTEM,
    tool: NAME_TOOL,
    maxTokens: 200,
    timeout: 30_000,
    prompt: (draft) => `Name this theme.\n\n${JSON.stringify(draft)}`,
  })
