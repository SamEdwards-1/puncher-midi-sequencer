import { loadEnv, type Plugin } from "vite"
import {
  fixWithClaude,
  NAME_ROUTE,
  nameWithClaude,
  ROUTE,
} from "./themeClaude.ts"

declare const process: { env: Record<string, string | undefined> }

/** A separate development entry: the app entry and production build never import it. */
export function themeEditor(): Plugin {
  let root = ""
  let mode = "development"
  return {
    name: "puncher-theme-editor",
    apply: "serve",
    configResolved(config) {
      root = config.root
      mode = config.mode
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const handler =
          request.url === ROUTE
            ? fixWithClaude
            : request.url === NAME_ROUTE
              ? nameWithClaude
              : null
        if (handler) {
          // read on the server only; see themeClaude.ts for why it must not
          // be a VITE_ variable
          const key =
            process.env.ANTHROPIC_API_KEY ??
            loadEnv(mode, root, "ANTHROPIC_").ANTHROPIC_API_KEY
          return handler(request, response, key)
        }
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
