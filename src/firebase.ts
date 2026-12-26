import { initializeApp, type FirebaseApp } from "firebase/app"
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from "firebase/auth"
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore"
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage"

// Local development against `firebase emulators:start` (ports from firebase.json).
const useEmulators = import.meta.env.VITE_USE_EMULATORS === "true"

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.storageBucket &&
      firebaseConfig.messagingSenderId &&
      firebaseConfig.appId,
  )
}

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
let storage: FirebaseStorage | null = null
let persistenceReady: Promise<void> | null = null

function getApp() {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not configured. Add the VITE_FIREBASE_ keys and rebuild.")
  }
  if (!app) app = initializeApp(firebaseConfig)
  return app
}

export function getFirebaseAuth() {
  if (!auth) {
    const app = getApp()
    try {
      auth = initializeAuth(app, {
        persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      })
      persistenceReady = Promise.resolve()
    } catch {
      const instance = getAuth(app)
      auth = instance
      persistenceReady = setPersistence(instance, indexedDBLocalPersistence)
        .catch(() => setPersistence(instance, browserLocalPersistence))
        .then(() => undefined)
    }
    if (useEmulators) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
  }
  return auth
}

export function getFirebaseDb() {
  if (!db) {
    db = getFirestore(getApp())
    if (useEmulators) connectFirestoreEmulator(db, "127.0.0.1", 8080)
  }
  return db
}

export function getFirebaseStorage() {
  if (!storage) {
    storage = getStorage(getApp())
    if (useEmulators) connectStorageEmulator(storage, "127.0.0.1", 9199)
  }
  return storage
}

export function whenAuthReady() {
  getFirebaseAuth()
  return persistenceReady ?? Promise.resolve()
}

export const NO_ACCOUNT_MESSAGE =
  "No account found with this email. Please create an account first."

export function isNoAccountMessage(message: string) {
  return message === NO_ACCOUNT_MESSAGE
}

export function firebaseErrorMessage(error: unknown, context?: "login" | "signup") {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : ""
  if (code === "auth/email-already-in-use") {
    return "An educator with that email already has an account. Sign in instead."
  }
  if (
    context === "login" &&
    (code === "auth/user-not-found" || code === "auth/invalid-credential" || code === "auth/wrong-password")
  ) {
    return NO_ACCOUNT_MESSAGE
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Email or password is incorrect."
  }
  if (code === "auth/weak-password") return "Password must be at least 8 characters."
  if (code === "auth/invalid-email") return "Enter a valid email address."
  if (code === "auth/operation-not-allowed") {
    return "Email/password sign-in is not enabled in this Firebase project yet."
  }
  if (code === "auth/requires-recent-login") {
    return "Enter your password again to confirm this account change."
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a moment and try again."
  }
  if (code === "permission-denied" || code === "storage/unauthorized") {
    return "Permission denied by storage rules. Please verify you are signed in."
  }
  if (code === "storage/canceled") {
    return "File upload was canceled."
  }
  if (code === "storage/quota-exceeded") {
    return "Storage quota exceeded. Please contact platform support."
  }
  if (code === "storage/retry-limit-exceeded") {
    return "Upload took too long or connection was interrupted. Please check your network and try again."
  }
  if (code === "storage/cannot-slice-blob") {
    return "Could not read the selected file. Please select a valid file."
  }
  if (code === "auth/network-request-failed") {
    return "Could not reach Firebase. Check your connection and try again."
  }
  if (error instanceof Error && error.message.includes("not configured")) return error.message
  return error instanceof Error ? error.message : "Something went wrong. Please try again."
}
