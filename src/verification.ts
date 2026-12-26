import { deleteField, doc, getDoc, runTransaction, setDoc, type Firestore } from "firebase/firestore"

export const PROFILE_MISSING =
  "This member has no profile, so no badge was given. The account was probably deleted. You can decline this request to clear it."

/**
 * Approves or declines a request, together with the badge on the member's profile.
 *
 * A transaction, not a batch: a batch shows "approved" on screen before the server has accepted
 * it, and the decision is lost if the page closes or the write is refused. A transaction changes
 * nothing on screen until the server has saved both documents.
 */
export async function reviewRequest(
  db: Firestore,
  uid: string,
  decision: "approved" | "rejected",
  note: string,
) {
  const approved = decision === "approved"
  const profile = doc(db, "educators", uid)
  const now = new Date().toISOString()
  await runTransaction(db, async (transaction) => {
    const hasProfile = (await transaction.get(profile)).exists()
    if (approved && !hasProfile) throw new Error(PROFILE_MISSING)
    transaction.update(doc(db, "verificationRequests", uid), { status: decision, reviewedAt: now, note })
    if (hasProfile) {
      transaction.update(profile, {
        verified: approved,
        badgeClaimed: approved,
        badgeClaimedAt: approved ? now : deleteField(),
      })
    }
  })
}

/** The badge is stored on the profile, so a request needs one. Sign-up can fail before saving it. */
export async function ensureProfile(db: Firestore, uid: string, profile: Record<string, unknown>) {
  const ref = doc(db, "educators", uid)
  if ((await getDoc(ref)).exists()) return
  await setDoc(ref, { ...profile, verified: false, badgeClaimed: false })
}
