import type { Plugin } from "vite"

/** A separate development entry: the app entry and production build never import it. */
export function themeEditor(): Plugin {
  return {
    name: "puncher-theme-editor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (!/^\/theme\/?(?:\?|$)/.test(request.url ?? "")) return next()
        try {
          const html = await server.transformIndexHtml(
            "/theme",
            `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Puncher · Theme studio</title><link rel="icon" href="/favicon.svg"></head>
<body><div id="root"></div><script type="module" src="/src/theme-editor/entry.tsx"></script></body></html>`,
          )
          response.statusCode = 200
          response.setHeader("Content-Type", "text/html")
          response.end(html)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
