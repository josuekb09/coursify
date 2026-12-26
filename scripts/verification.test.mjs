// Checks src/verification.ts against the real rules, in the emulators. Run with: npm run test:email
import assert from "node:assert/strict"
import { deleteApp, initializeApp } from "firebase/app"
import {
  collection, connectFirestoreEmulator, deleteDoc, disableNetwork, doc, enableNetwork, getDocFromServer, getFirestore,
  onSnapshot, setDoc, writeBatch,
} from "firebase/firestore"
import { createServer } from "vite"

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const { PROFILE_MISSING, ensureProfile, reviewRequest } = await server.ssrLoadModule("/src/verification.ts")

const apps = []
function as(sub, email) {
  const app = initializeApp({ apiKey: "demo", projectId: "demo-coursify" }, `${sub}-${apps.length}`)
  apps.push(app)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, "127.0.0.1", 8080, { mockUserToken: { sub, email, email_verified: true } })
  return db
}
const founder = as("founder", "kabuyatambwe03@gmail.com")
const run = Date.now()

let passed = 0
let failed = 0
async function check(name, body) {
  try {
    await body()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n${error.stack}`)
  }
}
async function member(name, withProfile = true) {
  const uid = `${name}-${run}`
  const db = as(uid, `${name}@example.com`)
  if (withProfile) await setDoc(doc(db, "educators", uid), { name, verified: false, badgeClaimed: false })
  await setDoc(doc(db, "verificationRequests", uid), { saceNumber: "00000", school: "Test School", name, status: "pending", submittedAt: "now" })
  return { uid, db }
}
const read = async (path, uid) => (await getDocFromServer(doc(founder, path, uid))).data()
const until = async (test) => {
  for (let i = 0; i < 100 && !test(); i++) await new Promise((resolve) => setTimeout(resolve, 30))
  assert.ok(test(), "timed out")
}

await check("the first approval gives the badge", async () => {
  const { uid } = await member("first")
  await reviewRequest(founder, uid, "approved", "")
  assert.equal((await read("educators", uid)).badgeClaimed, true)
  assert.equal((await read("verificationRequests", uid)).status, "approved")
})
/** Every status the approval screen shows for this request. */
async function watch(uid) {
  const seen = []
  const stop = onSnapshot(collection(founder, "verificationRequests"), (snap) => {
    const status = snap.docs.find((item) => item.id === uid)?.data().status
    if (status && status !== seen.at(-1)) seen.push(status)
  })
  await until(() => seen.at(-1) === "pending")
  return { seen, stop }
}
function oldApproval(uid) {
  const batch = writeBatch(founder)
  batch.update(doc(founder, "verificationRequests", uid), { status: "approved", reviewedAt: "now", note: "" })
  batch.update(doc(founder, "educators", uid), { verified: true, badgeClaimed: true })
  return batch.commit()
}

await check("the cause: the old approval showed as approved before the server had saved it", async () => {
  const { uid } = await member("offline")
  const { seen, stop } = await watch(uid)
  await disableNetwork(founder)
  oldApproval(uid).catch(() => undefined)
  await until(() => seen.at(-1) === "approved")
  const elsewhere = as("founder", "kabuyatambwe03@gmail.com")
  assert.equal((await getDocFromServer(doc(elsewhere, "verificationRequests", uid))).data().status, "pending")
  assert.equal((await getDocFromServer(doc(elsewhere, "educators", uid))).data().verified, false)
  stop()
  await enableNetwork(founder)
})
await check("approving a request whose profile is gone fails clearly and never shows as approved", async () => {
  const { uid, db } = await member("deleted")
  await deleteDoc(doc(db, "educators", uid))
  const { seen, stop } = await watch(uid)
  await assert.rejects(reviewRequest(founder, uid, "approved", ""), { message: PROFILE_MISSING })
  assert.deepEqual(seen, ["pending"])
  await assert.rejects(oldApproval(uid), { code: "not-found" })
  await until(() => seen.length === 3)
  assert.deepEqual(seen, ["pending", "approved", "pending"])
  await reviewRequest(founder, uid, "rejected", "Account deleted")
  assert.equal((await read("verificationRequests", uid)).status, "rejected")
  stop()
})
await check("a missing profile is saved before the request, never with a badge, so approval works", async () => {
  const { uid, db } = await member("noprofile", false)
  await ensureProfile(db, uid, { name: "noprofile", verified: true, badgeClaimed: true })
  assert.equal((await read("educators", uid)).verified, false)
  await reviewRequest(founder, uid, "approved", "")
  assert.equal((await read("educators", uid)).verified, true)
  await ensureProfile(db, uid, { name: "changed" })
  assert.equal((await read("educators", uid)).name, "noprofile")
})
await check("a member cannot approve their own request", async () => {
  const { uid, db } = await member("self")
  await assert.rejects(reviewRequest(db, uid, "approved", ""), { code: "permission-denied" })
  assert.equal((await read("educators", uid)).verified, false)
})

await server.close()
await Promise.all(apps.map(deleteApp))
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
