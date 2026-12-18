import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { get } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { serveStatic } from "./serveStatic.mjs"

const read = (origin, path) =>
  new Promise((resolve, reject) => {
    get(
      { hostname: "127.0.0.1", port: new URL(origin).port, path, agent: false },
      (response) => {
        const chunks = []
        response.on("data", (chunk) => chunks.push(chunk))
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            type: response.headers["content-type"],
            body: Buffer.concat(chunks),
          }),
        )
        response.on("error", reject)
      },
    ).on("error", reject)
  })

test("serves both benchmark build layouts without exposing files outside the build", async (t) => {
  const scratch = mkdtempSync(join(tmpdir(), "midiseq-static-capture-"))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  writeFileSync(join(scratch, "secret.txt"), "outside build")
  for (const variant of ["baseline-typescript", "control-wasm"]) {
    const build = join(scratch, variant, "build")
    const edit = join(build, variant, "edit")
    mkdirSync(edit, { recursive: true })
    writeFileSync(join(edit, "index.html"), `<h1>${variant}</h1>`)
    writeFileSync(join(edit, "space name.js"), "export default 1")
    const { server, origin } = await serveStatic(build)
    try {
      assert.equal(server.address().address, "127.0.0.1")
      const page = await read(origin, `/${variant}/edit/?case=1`)
      assert.equal(page.status, 200)
      assert.equal(page.type, "text/html")
      assert.equal(page.body.toString(), `<h1>${variant}</h1>`)
      const script = await read(origin, `/${variant}/edit/space%20name.js`)
      assert.equal(script.type, "text/javascript")
      assert.equal(script.body.toString(), "export default 1")
      for (const [extension, type] of Object.entries({
        css: "text/css",
        wasm: "application/wasm",
        svg: "image/svg+xml",
        woff2: "font/woff2",
        bin: "application/octet-stream",
      })) {
        writeFileSync(
          join(edit, `asset.${extension}`),
          Buffer.from([0, 1, 255]),
        )
        const asset = await read(origin, `/${variant}/edit/asset.${extension}`)
        assert.equal(asset.status, 200)
        assert.equal(asset.type, type)
        assert.deepEqual(asset.body, Buffer.from([0, 1, 255]))
      }
      assert.equal((await read(origin, "/favicon.ico?from=page")).status, 204)
      for (const path of [
        "/missing.html",
        "/%zz",
        "/%2e%2e%2f%2e%2e%2fsecret.txt",
        "/%2e%2e%5c%2e%2e%5csecret.txt",
      ]) {
        const missing = await read(origin, path)
        assert.equal(missing.status, 404, path)
        assert.equal(missing.body.length, 0, path)
      }
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  }
})
