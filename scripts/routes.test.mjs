// Checks which page an address opens. Run with: npm run test:routes
import assert from "node:assert/strict"
import { createServer } from "vite"

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const { pathForView, viewFromPath } = await server.ssrLoadModule("/src/routes.ts")

for (const path of ["/discover", "/discover/", "/Discover"]) assert.equal(viewFromPath(path), "discover", path)
for (const path of ["/", "/discovery", "/x/discover", "/meetups"]) assert.equal(viewFromPath(path), "dashboard", path)
assert.equal(pathForView("discover", "/"), "/discover")
assert.equal(pathForView("discover", "/discover/"), null)
assert.equal(pathForView("dashboard", "/discover"), "/")
assert.equal(pathForView("profile", "/discover"), "/")
assert.equal(pathForView("dashboard", "/"), null)

await server.close()
console.log("Route checks passed")
process.exit(0)
