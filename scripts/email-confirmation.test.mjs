// Checks src/email-confirmation.ts against the real rules, in the emulators. Run with: npm run test:email
import assert from "node:assert/strict"
import { initializeApp } from "firebase/app"
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification } from "firebase/auth"
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from "firebase/firestore"
import { createServer } from "vite"

const PROJECT = "demo-coursify"
const AUTH = "http://127.0.0.1:9099"
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const { confirmEmail } = await server.ssrLoadModule("/src/email-confirmation.ts")
const { normalizeSubject, optionalSubject, teacherLabel } = await server.ssrLoadModule("/src/data.ts")

const app = initializeApp({ apiKey: "demo", projectId: PROJECT })
const auth = getAuth(app)
connectAuthEmulator(auth, AUTH, { disableWarnings: true })
const db = getFirestore(app)
connectFirestoreEmulator(db, "127.0.0.1", 8080)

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

const { user } = await createUserWithEmailAndPassword(auth, `teacher-${Date.now()}@example.com`, "password123")
const send = () =>
  setDoc(doc(db, "verificationRequests", user.uid), { saceNumber: "00000", school: "Test School", name: "TEST", status: "pending", submittedAt: "now" })
const denied = { code: "permission-denied" }

await check("an unconfirmed address stays refused", async () => {
  assert.equal(await confirmEmail(user), false)
  await assert.rejects(send, denied)
})
await check("the old token is still refused right after the address is confirmed", async () => {
  await sendEmailVerification(user)
  const { oobCodes } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()
  await fetch(oobCodes.findLast((item) => item.email === user.email).oobLink)
  await user.reload()
  assert.equal(user.emailVerified, true)
  await assert.rejects(send, denied)
})
await check("confirmEmail renews the token and the request goes through, without signing in again", async () => {
  assert.equal(await confirmEmail(user), true)
  await send()
})
await check("a token that is already right is not renewed", async () => {
  const before = await user.getIdToken()
  assert.equal(await confirmEmail(user), true)
  assert.equal(await user.getIdToken(), before)
})
await check("a teacher without a subject gets a neutral label; resources keep a subject", () => {
  assert.equal(teacherLabel(optionalSubject(undefined)), "Educator")
  assert.equal(teacherLabel(optionalSubject("  ")), "Educator")
  assert.equal(teacherLabel(optionalSubject("Physics")), "Physics teacher")
  assert.equal(optionalSubject("Literature"), "Literature & Language Arts")
  assert.equal(normalizeSubject(""), "Mathematics")
})

await server.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
