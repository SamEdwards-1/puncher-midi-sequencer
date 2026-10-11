// The UI font (app/scripts/uiFont.ts) only for the editor's own pages. A
// browser fetching it for a page elsewhere says so in Sec-Fetch-Site, or
// failing that in its Referer, and gets a 403; so does opening it straight
// in a tab. A request with neither header, as from curl, still gets it:
// anything that downloads the file can keep it, so this stops hotlinking,
// not copying.

export default (
  request: Request,
  context: { next: () => Promise<Response> },
) => {
  const site = request.headers.get("sec-fetch-site")
  const dest = request.headers.get("sec-fetch-dest")
  const referer = request.headers.get("referer")
  const ours = new URL(request.url).host
  const foreign =
    (site !== null && site !== "same-origin") ||
    (dest !== null && dest !== "font") ||
    (site === null && referer !== null && new URL(referer).host !== ours)
  return foreign
    ? new Response("Not available", { status: 403 })
    : context.next()
}

export const config = { path: "/edit/assets/*.woff2" }
