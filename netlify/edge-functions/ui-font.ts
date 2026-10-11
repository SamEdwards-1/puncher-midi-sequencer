// The UI font (app/scripts/uiFont.ts) only for the editor's own font loads:
// a request has to say it is for a font (Sec-Fetch-Dest) from a page of this
// origin (Sec-Fetch-Site, or Origin or Referer from a browser without
// those). Opening the URL in a tab, "Open in new tab" from devtools or curl
// gets a 403. It stops casual downloads, not every one: the font is in the
// browser's memory and cache once drawn, and a script can fake the headers.

const sameOrigin = (value: string | null, host: string) => {
  try {
    return value !== null && new URL(value).host === host
  } catch {
    return false
  }
}

export default async (
  request: Request,
  context: { next: () => Promise<Response> },
) => {
  const headers = request.headers
  const host = new URL(request.url).host
  const dest = headers.get("sec-fetch-dest")
  const site = headers.get("sec-fetch-site")
  const forFont =
    dest === null
      ? sameOrigin(headers.get("origin"), host) ||
        sameOrigin(headers.get("referer"), host)
      : dest === "font" &&
        (site === null
          ? sameOrigin(headers.get("origin"), host) ||
            sameOrigin(headers.get("referer"), host)
          : site === "same-origin")
  if (!forFont) {
    return new Response("Forbidden", { status: 403 })
  }
  const response = await context.next()
  response.headers.set("Cache-Control", "private, max-age=31536000, immutable")
  response.headers.delete("Content-Disposition")
  return response
}

export const config = { path: "/edit/assets/*.woff2" }
