import type { User } from "firebase/auth"

/**
 * Whether the user's email address is confirmed, for the app and for the security rules.
 *
 * The rules read `email_verified` from the ID token, which is a copy made at sign-in and kept for
 * up to an hour. Confirming the address changes the account, not that copy: until the token is
 * renewed, the rules refuse the request even though the account is confirmed.
 */
export async function confirmEmail(user: User) {
  const { claims } = await user.getIdTokenResult()
  if (claims.email_verified === true) return true
  await user.reload()
  if (!user.emailVerified) return false
  await user.getIdToken(true)
  return true
}
