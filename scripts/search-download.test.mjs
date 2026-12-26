// Checks the resource search and the download count. Run with: npm run test:search
import assert from "node:assert/strict"
import { createServer } from "vite"

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const { filterResources, searchResources } = await server.ssrLoadModule("/src/utils.ts")
const { FileUnavailableError, deliverAndCount, unavailableMessage } = await server.ssrLoadModule("/src/resource-download.ts")

let passed = 0
let failed = 0
async function check(name, run) {
  try {
    await run()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n${error.stack}`)
  }
}

const base = { grade: "Grade 10", type: "Lesson", format: "document", hasFile: true }
const pool = [
  { ...base, id: "1", title: "Cell division", subject: "Biology", fileName: "quadratic.docx" },
  { ...base, id: "2", title: "Quadratic equations", subject: "Mathematics" },
  { ...base, id: "3", title: "Poésie du Cap", subject: "Foreign Languages" },
]
const ids = (list) => list.map((item) => item.id)

await check("finds a resource by title, whatever the case, and puts title matches first", () =>
  assert.deepEqual(ids(searchResources(pool, "QUADRATIC")), ["2", "1"]))
await check("finds a resource by subject", () => assert.deepEqual(ids(searchResources(pool, "mathem")), ["2"]))
await check("finds words in any order, across title and subject", () =>
  assert.deepEqual(ids(searchResources(pool, "biology cell")), ["1"]))
await check("ignores accents", () => assert.deepEqual(ids(searchResources(pool, "poesie")), ["3"]))
await check("every word must match", () => assert.deepEqual(ids(searchResources(pool, "quadratic poetry")), []))
await check("the subject filter still applies, and an empty search keeps everything", () => {
  assert.deepEqual(ids(filterResources(pool, "quadratic", "Biology")), ["1"])
  assert.equal(filterResources(pool, "  ", "All").length, 3)
})

async function attempt(resource, deliver = async () => "download") {
  let counted = 0
  let delivered = 0
  let error = null
  try {
    await deliverAndCount(resource, "message", (item) => ((delivered += 1), deliver(item)), () => (counted += 1))
  } catch (caught) {
    error = caught
  }
  return { counted, delivered, error }
}

await check("a file left on the author's device is refused with the message and not counted", async () => {
  const result = await attempt({ ...pool[1], localOnly: true })
  assert.ok(result.error instanceof FileUnavailableError)
  assert.equal(result.error.message, "message")
  assert.deepEqual([result.delivered, result.counted], [0, 0])
})
await check("a file that can be handed over is counted once, afterwards", async () => {
  for (const extra of [{ fileData: "data:text/plain,hi" }, { fileUrl: "https://x.za/f" }, { sourceUrl: "https://x.za" }]) {
    assert.deepEqual(await attempt({ ...pool[1], ...extra }), { counted: 1, delivered: 1, error: null })
  }
  // The author can still download it in the browser that holds it.
  assert.equal((await attempt({ ...pool[1], localOnly: true, fileData: "data:text/plain,hi" })).counted, 1)
})
await check("a delivery that fails is not counted", async () => {
  const result = await attempt({ ...pool[1], fileData: "data:x" }, async () => { throw new Error("broken") })
  assert.equal(result.error.message, "broken")
  assert.equal(result.counted, 0)
})
await check("the message names the author, or tells the owner what to do", () => {
  assert.match(unavailableMessage({ localOnly: true }, false, "Thandi"), /only saved on the author's device.*Ask Thandi/)
  assert.match(unavailableMessage({ localOnly: true }, true, "Thandi"), /upload the file again/)
  assert.match(unavailableMessage({}, false, "Thandi"), /couldn't reach this file/)
})

await server.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
