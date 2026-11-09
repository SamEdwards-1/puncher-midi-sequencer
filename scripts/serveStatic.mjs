// Shared only by the batch and cold-encoder capture entry points.
// Keep browser lifetime, capture flags and scenario measurements in each caller.
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { resolve, sep } from "node:path"

export async function serveStatic(directory) {
  const build = resolve(directory)
  const server = createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      )
      if (pathname === "/favicon.ico") {
        res.writeHead(204)
        res.end()
        return
      }
      const path = resolve(
        build,
        "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname),
      )
      if (!path.startsWith(build + sep)) throw Error("path")
      res.setHeader(
        "Content-Type",
        {
          html: "text/html",
          js: "text/javascript",
          css: "text/css",
          wasm: "application/wasm",
          svg: "image/svg+xml",
          woff2: "font/woff2",
        }[path.split(".").at(-1)] ?? "application/octet-stream",
      )
      res.end(readFileSync(path))
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  const origin = `http://127.0.0.1:${server.address().port}`
  return { server, origin }
}
